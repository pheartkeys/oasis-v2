import http from 'node:http';
import * as Y from 'yjs';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  advisorBackstageDocId,
  canArchetypeAccessDocScope,
  evaluateProactivePortfolioWatchers,
  pairwiseDmDocId,
  publicRoomDocId,
  type CrdtDocScope,
  type ProactiveWatcherAlert,
  type ProactiveWatcherInput,
} from '@oasis/shared';
import { RelayHttpRouter } from './authRoutes';
import { E2eeKeyMailbox, isOpaqueE2eeEnvelope, type E2eeOpaqueEnvelope } from './e2eeKeyExchange';
import { PushNotificationService, type PushServiceOptions, type PushTriggerType } from './pushNotificationService';
import {
  decryptRoomSnapshot,
  encryptRoomSnapshot,
  verifySignedRoomToken,
  type EncryptedSnapshotEnvelope,
  type SignedRoomTokenPayload,
} from './relayAuthAndCrypto';

export interface LidClosedWatcherTask {
  id: string; tripId: string; kind: 'banking_cliff' | 'price_drop' | 'churn_match'; thresholdSummary: string; createdAt: number;
}
export interface LidClosedWatcherAlert {
  id: string; watcherId: string; tripId: string; kind: LidClosedWatcherTask['kind']; message: string; triggeredAt: number;
}
export interface CompanionRelayServerOptions {
  pushOptions?: PushServiceOptions; requireIceAuth?: boolean;
}
interface AuthenticatedPeer { socket: WebSocket; token: SignedRoomTokenPayload; }

interface RelayInboundFrame {
  type:
    | 'join' | 'crdt_update' | 'sync_doc' | 'e2ee_crdt_update' | 'e2ee_sync_doc'
    | 'presence' | 'register_watcher' | 'trigger_watcher_sweep' | 'run_portfolio_watchers';
  token?: string;
  docScope?: Exclude<CrdtDocScope, 'local_enclave'>;
  docId?: string;
  pairPeers?: [string, string];
  updateBase64?: string;
  envelope?: E2eeOpaqueEnvelope;
  presence?: Record<string, unknown>;
  watcher?: Omit<LidClosedWatcherTask, 'createdAt'>;
  portfolioWatcherInput?: ProactiveWatcherInput;
}

const MAX_E2EE_ENVELOPES_PER_DOC = 500;

/**
 * Self-Hostable Headless Node/TypeScript WebSocket & CRDT Companion Relay.
 * Enforces signed peer tokens, server-side multi-doc scope isolation,
 * zero-knowledge E2EE envelope forwarding, auth/invite/ICE HTTP routes,
 * and lid-closed background watcher + Web Push execution.
 */
export class CompanionRelayServer {
  private readonly secret: string;
  private readonly pushService: PushNotificationService;
  private readonly e2eeMailbox: E2eeKeyMailbox;
  private readonly httpRouter: RelayHttpRouter;
  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private peers = new Map<WebSocket, AuthenticatedPeer>();
  private encryptedSnapshots = new Map<string, EncryptedSnapshotEnvelope>();
  private opaqueE2eeEnvelopes = new Map<string, E2eeOpaqueEnvelope[]>();
  private watchers = new Map<string, LidClosedWatcherTask>();
  private pendingAlertsByTrip = new Map<string, LidClosedWatcherAlert[]>();

  constructor(secret = 'oasis-v2-dev-relay-secret', options: CompanionRelayServerOptions = {}) {
    this.secret = secret;
    this.pushService = new PushNotificationService(options.pushOptions);
    this.e2eeMailbox = new E2eeKeyMailbox();
    this.httpRouter = new RelayHttpRouter({
      secret: this.secret,
      pushService: this.pushService,
      e2eeMailbox: this.e2eeMailbox,
      requireIceAuth: options.requireIceAuth,
      getHealthStats: () => ({
        connectedPeers: this.peers.size, persistedDocs: this.encryptedSnapshots.size,
        lidClosedWatchers: this.watchers.size, e2eeDocs: this.opaqueE2eeEnvelopes.size,
        pushSubscriptions: this.pushService.listSubscriptions().length,
      }),
    });
  }

  public async start(port = 0, host = '127.0.0.1'): Promise<{ port: number; wsUrl: string; httpUrl: string }> {
    this.httpServer = http.createServer((req, res) => { void this.httpRouter.handle(req, res); });
    this.wss = new WebSocketServer({ server: this.httpServer });
    this.wss.on('connection', (socket) => this.handleConnection(socket));

    await new Promise<void>((resolve, reject) => {
      this.httpServer!.once('error', reject);
      this.httpServer!.listen(port, host, () => resolve());
    });

    const addr = this.httpServer.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    return { port: boundPort, wsUrl: `ws://${host}:${boundPort}`, httpUrl: `http://${host}:${boundPort}` };
  }

  public async stop(): Promise<void> {
    for (const sock of this.peers.keys()) {
      try { sock.close(); } catch { /* noop */ }
    }
    this.peers.clear();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss!.close(() => resolve()));
      this.wss = null;
    }
    if (this.httpServer) {
      await new Promise<void>((resolve) => this.httpServer!.close(() => resolve()));
      this.httpServer = null;
    }
  }

  public getEncryptedSnapshot(docId: string): EncryptedSnapshotEnvelope | null { return this.encryptedSnapshots.get(docId) ?? null; }
  public getOpaqueE2eeEnvelopes(docId: string): E2eeOpaqueEnvelope[] { return [...(this.opaqueE2eeEnvelopes.get(docId) ?? [])]; }
  public getPushService(): PushNotificationService { return this.pushService; }
  public getE2eeMailbox(): E2eeKeyMailbox { return this.e2eeMailbox; }
  public getHttpRouter(): RelayHttpRouter { return this.httpRouter; }
  public getConnectedPeerCount(): number { return this.peers.size; }

  public registerWatcher(task: Omit<LidClosedWatcherTask, 'createdAt'>): LidClosedWatcherTask {
    const full: LidClosedWatcherTask = { ...task, createdAt: Date.now() };
    this.watchers.set(full.id, full);
    return full;
  }

  private bufferOfflineAlertAndPush(alert: LidClosedWatcherAlert, trigger: PushTriggerType, title: string, body: string): void {
    const list = this.pendingAlertsByTrip.get(alert.tripId) ?? [];
    list.push(alert);
    this.pendingAlertsByTrip.set(alert.tripId, list);
    this.pushService.dispatchNotification({
      id: alert.id, tripId: alert.tripId, trigger, title, body,
      deepLink: `oasis://trip/${encodeURIComponent(alert.tripId)}`,
    });
  }

  public runWatcherSweep(tripId?: string): LidClosedWatcherAlert[] {
    const emitted: LidClosedWatcherAlert[] = [];
    for (const watcher of this.watchers.values()) {
      if (tripId && watcher.tripId !== tripId) continue;
      const alert: LidClosedWatcherAlert = {
        id: `alert-${watcher.id}-${Date.now()}`, watcherId: watcher.id, tripId: watcher.tripId,
        kind: watcher.kind, message: `Lid-Closed Watcher (${watcher.kind}): ${watcher.thresholdSummary}`,
        triggeredAt: Date.now(),
      };
      emitted.push(alert);
      if (this.broadcastToTrip(watcher.tripId, { type: 'watcher_alert', alert }) === 0) {
        const trigger: PushTriggerType =
          watcher.kind === 'churn_match' ? 'mvc_61d_churn_drop' : watcher.kind === 'price_drop' ? 'cash_price_drop' : 'watcher_alert';
        this.bufferOfflineAlertAndPush(alert, trigger, `Oasis Watcher (${watcher.kind})`, alert.message);
      }
    }
    return emitted;
  }

  public runPortfolioWatcherSweep(input: ProactiveWatcherInput): ProactiveWatcherAlert[] {
    const alerts = evaluateProactivePortfolioWatchers(input);
    const triggeredAt = Date.now();
    for (const alert of alerts) {
      const kind: LidClosedWatcherTask['kind'] =
        alert.category === 'banking_cliff'
          ? 'banking_cliff'
          : alert.category === 'cash_price_drop' || alert.category === 'last_minute_reprice'
            ? 'price_drop'
            : 'churn_match';
      const lidAlert: LidClosedWatcherAlert = {
        id: alert.id, watcherId: `portfolio-${alert.category}`, tripId: alert.tripId, kind,
        message: `[${alert.severity.toUpperCase()}][${alert.category}] ${alert.title}: ${alert.detail}`, triggeredAt,
      };
      if (this.broadcastToTrip(alert.tripId, { type: 'portfolio_watcher_alert', alert }) === 0) {
        const trigger: PushTriggerType =
          alert.category === 'cancellation_churn_61d'
            ? 'mvc_61d_churn_drop'
            : alert.category === 'cash_price_drop' || alert.category === 'last_minute_reprice'
              ? 'cash_price_drop'
              : 'watcher_alert';
        this.bufferOfflineAlertAndPush(lidAlert, trigger, alert.title, alert.detail);
      }
    }
    return alerts;
  }

  private handleConnection(socket: WebSocket): void {
    socket.on('close', () => { this.peers.delete(socket); });
    socket.on('message', (raw) => {
      let frame: RelayInboundFrame;
      try {
        frame = JSON.parse(String(raw)) as RelayInboundFrame;
      } catch {
        this.sendJson(socket, { type: 'error', reason: 'Malformed JSON frame' });
        return;
      }
      try {
        this.handleFrame(socket, frame);
      } catch (err) {
        this.sendJson(socket, { type: 'error', reason: err instanceof Error ? err.message : 'Internal relay error' });
      }
    });
  }

  private canPeerAccessDoc(
    token: SignedRoomTokenPayload,
    scope: Exclude<CrdtDocScope, 'local_enclave'>,
    docId: string,
    pairPeers?: [string, string],
  ): boolean {
    if (scope === 'public_room') return docId === publicRoomDocId(token.tripId);
    if (scope === 'advisor_backstage') {
      try { return docId === advisorBackstageDocId(token.tripId) && canArchetypeAccessDocScope(token.archetype, token.role, 'advisor_backstage'); }
      catch { return false; }
    }
    if (!pairPeers) return false;
    const expectedId = pairwiseDmDocId(token.tripId, pairPeers[0], pairPeers[1]);
    return docId === expectedId && (token.peerId === pairPeers[0] || token.peerId === pairPeers[1]);
  }

  private handleFrame(socket: WebSocket, frame: RelayInboundFrame): void {
    if (frame.type === 'join') {
      const verified = frame.token ? verifySignedRoomToken(frame.token, this.secret) : null;
      if (!verified) {
        this.sendJson(socket, { type: 'error', reason: 'Invalid or expired room token' });
        socket.close(4001, 'Unauthorized');
        return;
      }
      this.peers.set(socket, { socket, token: verified });
      this.sendJson(socket, { type: 'joined', tripId: verified.tripId, peerId: verified.peerId, role: verified.role });
      const buffered = this.pendingAlertsByTrip.get(verified.tripId);
      if (buffered && buffered.length > 0) {
        for (const alert of buffered) this.sendJson(socket, { type: 'watcher_alert', alert });
        this.pendingAlertsByTrip.delete(verified.tripId);
      }
      return;
    }

    const peer = this.peers.get(socket);
    if (!peer) {
      this.sendJson(socket, { type: 'error', reason: 'Not authenticated' });
      return;
    }

    if (frame.type === 'sync_doc' && frame.docScope && frame.docId) {
      if (!this.canPeerAccessDoc(peer.token, frame.docScope, frame.docId, frame.pairPeers)) {
        this.sendJson(socket, { type: 'error', reason: `Forbidden doc scope: ${frame.docScope}` });
        return;
      }
      const env = this.encryptedSnapshots.get(frame.docId);
      const updateBase64 = env ? Buffer.from(decryptRoomSnapshot(env, this.secret)).toString('base64') : null;
      this.sendJson(socket, { type: 'doc_snapshot', docScope: frame.docScope, docId: frame.docId, pairPeers: frame.pairPeers, updateBase64 });
      return;
    }

    if (frame.type === 'e2ee_sync_doc' && frame.docScope && frame.docId) {
      if (!this.canPeerAccessDoc(peer.token, frame.docScope, frame.docId, frame.pairPeers)) {
        this.sendJson(socket, { type: 'error', reason: `Forbidden doc scope: ${frame.docScope}` });
        return;
      }
      const envelopes = this.getOpaqueE2eeEnvelopes(frame.docId);
      this.sendJson(socket, {
        type: 'e2ee_doc_snapshot', docScope: frame.docScope, docId: frame.docId, pairPeers: frame.pairPeers,
        envelopes, latestEnvelope: envelopes.length > 0 ? envelopes[envelopes.length - 1] : null,
      });
      return;
    }

    if (frame.type === 'e2ee_crdt_update' && frame.docScope && frame.docId && frame.envelope) {
      if (peer.token.role === 'Viewer') {
        this.sendJson(socket, { type: 'error', reason: 'Viewer role is read-only' });
        return;
      }
      if (!this.canPeerAccessDoc(peer.token, frame.docScope, frame.docId, frame.pairPeers)) {
        this.sendJson(socket, { type: 'error', reason: `Forbidden write scope: ${frame.docScope}` });
        return;
      }
      if (!isOpaqueE2eeEnvelope(frame.envelope) || frame.envelope.docId !== frame.docId) {
        this.sendJson(socket, { type: 'error', reason: 'Invalid opaque E2EE envelope' });
        return;
      }
      const stored: E2eeOpaqueEnvelope = { ...frame.envelope, senderPeerId: frame.envelope.senderPeerId ?? peer.token.peerId };
      const list = this.opaqueE2eeEnvelopes.get(frame.docId) ?? [];
      list.push(stored);
      if (list.length > MAX_E2EE_ENVELOPES_PER_DOC) list.splice(0, list.length - MAX_E2EE_ENVELOPES_PER_DOC);
      this.opaqueE2eeEnvelopes.set(frame.docId, list);
      this.relayScopedFrame(socket, peer, frame.docScope, frame.docId, frame.pairPeers, {
        type: 'e2ee_crdt_update', docScope: frame.docScope, docId: frame.docId,
        pairPeers: frame.pairPeers, fromPeerId: peer.token.peerId, envelope: stored,
      });
      return;
    }

    if (frame.type === 'crdt_update' && frame.docScope && frame.docId && frame.updateBase64) {
      if (peer.token.role === 'Viewer') {
        this.sendJson(socket, { type: 'error', reason: 'Viewer role is read-only' });
        return;
      }
      if (!this.canPeerAccessDoc(peer.token, frame.docScope, frame.docId, frame.pairPeers)) {
        this.sendJson(socket, { type: 'error', reason: `Forbidden write scope: ${frame.docScope}` });
        return;
      }
      const incoming = new Uint8Array(Buffer.from(frame.updateBase64, 'base64'));
      const existingEnv = this.encryptedSnapshots.get(frame.docId);
      const merged = existingEnv ? Y.mergeUpdates([decryptRoomSnapshot(existingEnv, this.secret), incoming]) : incoming;
      this.encryptedSnapshots.set(frame.docId, encryptRoomSnapshot(merged, this.secret, frame.docId));
      this.relayScopedFrame(socket, peer, frame.docScope, frame.docId, frame.pairPeers, {
        type: 'crdt_update', docScope: frame.docScope, docId: frame.docId,
        pairPeers: frame.pairPeers, fromPeerId: peer.token.peerId, updateBase64: frame.updateBase64,
      });
      return;
    }

    if (frame.type === 'presence' && frame.presence) {
      this.broadcastToTrip(peer.token.tripId, { type: 'presence', presence: frame.presence }, socket);
    } else if (frame.type === 'register_watcher' && frame.watcher) {
      this.registerWatcher(frame.watcher);
      this.sendJson(socket, { type: 'watcher_registered', id: frame.watcher.id });
    } else if (frame.type === 'trigger_watcher_sweep') {
      const alerts = this.runWatcherSweep(peer.token.tripId);
      this.sendJson(socket, { type: 'watcher_sweep_done', count: alerts.length });
    } else if (frame.type === 'run_portfolio_watchers') {
      if (!frame.portfolioWatcherInput) {
        this.sendJson(socket, { type: 'error', reason: 'Missing portfolioWatcherInput' });
        return;
      }
      const alerts = this.runPortfolioWatcherSweep({ ...frame.portfolioWatcherInput, tripId: peer.token.tripId });
      this.sendJson(socket, { type: 'portfolio_watcher_sweep_done', count: alerts.length, alerts });
    }
  }

  private relayScopedFrame(
    sender: WebSocket, peer: AuthenticatedPeer, scope: Exclude<CrdtDocScope, 'local_enclave'>,
    docId: string, pairPeers: [string, string] | undefined, payload: unknown,
  ): void {
    for (const other of this.peers.values()) {
      if (other.socket === sender || other.token.tripId !== peer.token.tripId) continue;
      if (!this.canPeerAccessDoc(other.token, scope, docId, pairPeers)) continue;
      this.sendJson(other.socket, payload);
    }
  }

  private broadcastToTrip(tripId: string, payload: unknown, exclude?: WebSocket): number {
    let count = 0;
    for (const peer of this.peers.values()) {
      if (peer.socket === exclude || peer.token.tripId !== tripId) continue;
      if (this.sendJson(peer.socket, payload)) count += 1;
    }
    return count;
  }

  private sendJson(socket: WebSocket, payload: unknown): boolean {
    if (socket.readyState !== 1) return false;
    socket.send(JSON.stringify(payload));
    return true;
  }
}