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
import {
  decryptRoomSnapshot,
  encryptRoomSnapshot,
  verifySignedRoomToken,
  type EncryptedSnapshotEnvelope,
  type SignedRoomTokenPayload,
} from './relayAuthAndCrypto';

export interface LidClosedWatcherTask {
  id: string;
  tripId: string;
  kind: 'banking_cliff' | 'price_drop' | 'churn_match';
  thresholdSummary: string;
  createdAt: number;
}

export interface LidClosedWatcherAlert {
  id: string;
  watcherId: string;
  tripId: string;
  kind: LidClosedWatcherTask['kind'];
  message: string;
  triggeredAt: number;
}

interface AuthenticatedPeer {
  socket: WebSocket;
  token: SignedRoomTokenPayload;
}

interface RelayInboundFrame {
  type:
    | 'join'
    | 'crdt_update'
    | 'sync_doc'
    | 'presence'
    | 'register_watcher'
    | 'trigger_watcher_sweep'
    | 'run_portfolio_watchers';
  token?: string;
  docScope?: Exclude<CrdtDocScope, 'local_enclave'>;
  docId?: string;
  pairPeers?: [string, string];
  updateBase64?: string;
  presence?: Record<string, unknown>;
  watcher?: Omit<LidClosedWatcherTask, 'createdAt'>;
  portfolioWatcherInput?: ProactiveWatcherInput;
}

/**
 * Self-Hostable Headless Node/TypeScript WebSocket & CRDT Companion Relay.
 * Enforces signed peer tokens, server-side multi-doc scope isolation,
 * E2E-encrypted room snapshot persistence, and lid-closed background watcher execution.
 */
export class CompanionRelayServer {
  private readonly secret: string;
  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private peers = new Map<WebSocket, AuthenticatedPeer>();
  private encryptedSnapshots = new Map<string, EncryptedSnapshotEnvelope>();
  private watchers = new Map<string, LidClosedWatcherTask>();
  private pendingAlertsByTrip = new Map<string, LidClosedWatcherAlert[]>();

  constructor(secret = 'oasis-v2-dev-relay-secret') {
    this.secret = secret;
  }

  public async start(port = 0, host = '127.0.0.1'): Promise<{ port: number; wsUrl: string; httpUrl: string }> {
    this.httpServer = http.createServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            protocolVersion: '2.0.0',
            connectedPeers: this.peers.size,
            persistedDocs: this.encryptedSnapshots.size,
            lidClosedWatchers: this.watchers.size,
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
    });

    this.wss = new WebSocketServer({ server: this.httpServer });
    this.wss.on('connection', (socket) => this.handleConnection(socket));

    await new Promise<void>((resolve, reject) => {
      this.httpServer!.once('error', reject);
      this.httpServer!.listen(port, host, () => resolve());
    });

    const addr = this.httpServer.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    return {
      port: boundPort,
      wsUrl: `ws://${host}:${boundPort}`,
      httpUrl: `http://${host}:${boundPort}`,
    };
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

  public getEncryptedSnapshot(docId: string): EncryptedSnapshotEnvelope | null {
    return this.encryptedSnapshots.get(docId) ?? null;
  }

  public getConnectedPeerCount(): number {
    return this.peers.size;
  }

  public registerWatcher(task: Omit<LidClosedWatcherTask, 'createdAt'>): LidClosedWatcherTask {
    const full: LidClosedWatcherTask = { ...task, createdAt: Date.now() };
    this.watchers.set(full.id, full);
    return full;
  }

  /**
   * Executes background lid-closed watchers and delivers alerts to connected peers
   * (or buffers them for offline mobile/desktop peers until reconnect).
   */
  public runWatcherSweep(tripId?: string): LidClosedWatcherAlert[] {
    const emitted: LidClosedWatcherAlert[] = [];
    for (const watcher of this.watchers.values()) {
      if (tripId && watcher.tripId !== tripId) continue;
      const alert: LidClosedWatcherAlert = {
        id: `alert-${watcher.id}-${Date.now()}`,
        watcherId: watcher.id,
        tripId: watcher.tripId,
        kind: watcher.kind,
        message: `Lid-Closed Watcher (${watcher.kind}): ${watcher.thresholdSummary}`,
        triggeredAt: Date.now(),
      };
      emitted.push(alert);

      const delivered = this.broadcastToTrip(watcher.tripId, { type: 'watcher_alert', alert });
      if (delivered === 0) {
        const list = this.pendingAlertsByTrip.get(watcher.tripId) ?? [];
        list.push(alert);
        this.pendingAlertsByTrip.set(watcher.tripId, list);
      }
    }
    return emitted;
  }

  /** Evaluates isomorphic MVC cartridge watchers and broadcasts or buffers alerts per trip. */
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
        id: alert.id,
        watcherId: `portfolio-${alert.category}`,
        tripId: alert.tripId,
        kind,
        message: `[${alert.severity.toUpperCase()}][${alert.category}] ${alert.title}: ${alert.detail}`,
        triggeredAt,
      };
      const delivered = this.broadcastToTrip(alert.tripId, {
        type: 'portfolio_watcher_alert',
        alert,
      });
      if (delivered === 0) {
        const list = this.pendingAlertsByTrip.get(alert.tripId) ?? [];
        list.push(lidAlert);
        this.pendingAlertsByTrip.set(alert.tripId, list);
      }
    }
    return alerts;
  }

  private handleConnection(socket: WebSocket): void {
    socket.on('close', () => {
      this.peers.delete(socket);
    });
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
        this.sendJson(socket, {
          type: 'error',
          reason: err instanceof Error ? err.message : 'Internal relay error',
        });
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
      return (
        docId === advisorBackstageDocId(token.tripId) &&
        canArchetypeAccessDocScope(token.archetype, token.role, 'advisor_backstage')
      );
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

      // Flush any buffered lid-closed watcher alerts for this trip
      const buffered = this.pendingAlertsByTrip.get(verified.tripId);
      if (buffered && buffered.length > 0) {
        for (const alert of buffered) {
          this.sendJson(socket, { type: 'watcher_alert', alert });
        }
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
      const updateBase64 = env
        ? Buffer.from(decryptRoomSnapshot(env, this.secret)).toString('base64')
        : null;
      this.sendJson(socket, {
        type: 'doc_snapshot',
        docScope: frame.docScope,
        docId: frame.docId,
        pairPeers: frame.pairPeers,
        updateBase64,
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
      const merged = existingEnv
        ? Y.mergeUpdates([decryptRoomSnapshot(existingEnv, this.secret), incoming])
        : incoming;
      this.encryptedSnapshots.set(
        frame.docId,
        encryptRoomSnapshot(merged, this.secret, frame.docId),
      );

      for (const other of this.peers.values()) {
        if (other.socket === socket || other.token.tripId !== peer.token.tripId) continue;
        if (!this.canPeerAccessDoc(other.token, frame.docScope, frame.docId, frame.pairPeers)) continue;
        this.sendJson(other.socket, {
          type: 'crdt_update',
          docScope: frame.docScope,
          docId: frame.docId,
          pairPeers: frame.pairPeers,
          fromPeerId: peer.token.peerId,
          updateBase64: frame.updateBase64,
        });
      }
      return;
    }

    if (frame.type === 'presence' && frame.presence) {
      this.broadcastToTrip(peer.token.tripId, { type: 'presence', presence: frame.presence }, socket);
      return;
    }

    if (frame.type === 'register_watcher' && frame.watcher) {
      this.registerWatcher(frame.watcher);
      this.sendJson(socket, { type: 'watcher_registered', id: frame.watcher.id });
      return;
    }

    if (frame.type === 'trigger_watcher_sweep') {
      const alerts = this.runWatcherSweep(peer.token.tripId);
      this.sendJson(socket, { type: 'watcher_sweep_done', count: alerts.length });
      return;
    }

    if (frame.type === 'run_portfolio_watchers') {
      if (!frame.portfolioWatcherInput) {
        this.sendJson(socket, { type: 'error', reason: 'Missing portfolioWatcherInput' });
        return;
      }
      const alerts = this.runPortfolioWatcherSweep({
        ...frame.portfolioWatcherInput,
        tripId: peer.token.tripId,
      });
      this.sendJson(socket, { type: 'portfolio_watcher_sweep_done', count: alerts.length, alerts });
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
