import {
  publicRoomDocId,
  type CrdtActor,
  type CrdtDocScope,
  type MultiDocTripRoom,
  type PeerPresenceState,
} from '@oasis/shared';
import type { OfflineMobileVault } from './offlineVault';

export interface PairingUriPayload {
  relayUrl: string;
  tripId: string;
  userId: string;
  token: string;
}

export function encodeUint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function decodeBase64ToUint8(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function buildBrowserPairingUri(payload: PairingUriPayload): string {
  const qs = new URLSearchParams({
    relay: payload.relayUrl,
    trip: payload.tripId,
    user: payload.userId,
    token: payload.token,
  });
  return `oasis://pair?${qs.toString()}`;
}

export function parseBrowserPairingUri(uri: string): PairingUriPayload | null {
  try {
    const normalized = uri.startsWith('oasis://') ? uri.replace('oasis://', 'https://oasis.local/') : uri;
    const url = new URL(normalized);
    const relayUrl = url.searchParams.get('relay');
    const tripId = url.searchParams.get('trip');
    const userId = url.searchParams.get('user');
    const token = url.searchParams.get('token');
    if (!relayUrl || !tripId || !userId || !token) return null;
    return { relayUrl, tripId, userId, token };
  } catch {
    return null;
  }
}

/**
 * Generates a deterministic 21×21 QR-style boolean matrix for pairing URI display.
 */
export function generateDeterministicQrMatrix(data: string, size = 21): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = border || center;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) {
    hash ^= data.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
      if (inFinder) continue;
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      grid[r][c] = ((hash >>> 3) & 1) === 1;
    }
  }
  return grid;
}

interface WsLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: string, listener: (ev: { data?: unknown }) => void): void;
}

export interface CrdtTransportOptions {
  room: MultiDocTripRoom;
  actor: CrdtActor;
  vault: OfflineMobileVault;
  relayUrl?: string | null;
  roomToken?: string | null;
  wsFactory?: (url: string) => WsLike;
  onWatcherAlert?: (alert: { id: string; message: string; kind: string; tripId: string }) => void;
  onPresence?: (peer: PeerPresenceState) => void;
}

/**
 * Dual-mode CRDT Sync Transport:
 * - Connects via WebSocket to `CompanionRelayServer` (WAN or embedded LAN) when `relayUrl` + `roomToken` are set.
 * - Falls back seamlessly to zero-config `BroadcastChannel` for local multi-tab sync.
 * - Queues updates into `OfflineMobileVault` while offline and reconciles cleanly upon reconnect.
 */
export class CrdtClientTransport {
  private readonly room: MultiDocTripRoom;
  private readonly actor: CrdtActor;
  private readonly vault: OfflineMobileVault;
  private readonly relayUrl: string | null;
  private readonly roomToken: string | null;
  private readonly wsFactory?: (url: string) => WsLike;
  private readonly onWatcherAlert?: CrdtTransportOptions['onWatcherAlert'];
  private readonly onPresence?: CrdtTransportOptions['onPresence'];
  private ws: WsLike | null = null;
  private bc: BroadcastChannel | null = null;
  private offline = false;
  private joined = false;
  private unsubDoc: (() => void) | null = null;

  constructor(opts: CrdtTransportOptions) {
    this.room = opts.room;
    this.actor = opts.actor;
    this.vault = opts.vault;
    this.relayUrl = opts.relayUrl ?? null;
    this.roomToken = opts.roomToken ?? null;
    this.wsFactory = opts.wsFactory;
    this.onWatcherAlert = opts.onWatcherAlert;
    this.onPresence = opts.onPresence;

    this.unsubDoc = this.room.onDocUpdate((scope, docId, update, origin, pairPeers) => {
      if (origin === 'remote' || origin === 'init' || origin === 'compaction') return;
      const updateBase64 = encodeUint8ToBase64(update);
      void this.sendOrQueueUpdate(scope, docId, updateBase64, pairPeers ? [pairPeers[0], pairPeers[1]] : undefined);
    });
  }

  public async connect(): Promise<void> {
    this.offline = false;
    if (this.relayUrl && this.roomToken) {
      await this.connectWebSocket(this.relayUrl, this.roomToken);
      const initialBytes = this.room.exportScopedUpdate('public_room', this.actor);
      this.transmitRawUpdate('public_room', publicRoomDocId(this.room.tripId), encodeUint8ToBase64(initialBytes));
      await this.flushOfflineQueue();
      this.requestPublicSync();
      return;
    }

    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(`oasis-v2-room-${this.room.tripId}`);
      this.bc.onmessage = (ev) => {
        const msg = ev.data as { docScope?: Exclude<CrdtDocScope, 'local_enclave'>; updateBase64?: string; fromPeerId?: string };
        if (msg?.docScope === 'public_room' && msg.updateBase64 && msg.fromPeerId !== this.actor.peerId) {
          this.room.applyScopedUpdate('public_room', decodeBase64ToUint8(msg.updateBase64), this.actor, undefined, 'remote');
        }
      };
    }
  }

  public async setOffline(offline: boolean): Promise<void> {
    this.offline = offline;
    if (offline) {
      this.joined = false;
      const activeWs = this.ws;
      this.ws = null;
      if (activeWs) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 150);
          try {
            activeWs.addEventListener('close', () => {
              clearTimeout(timer);
              resolve();
            });
            activeWs.close();
          } catch {
            clearTimeout(timer);
            resolve();
          }
        });
      }
      return;
    }
    await this.connect();
  }

  public isOffline(): boolean {
    return this.offline;
  }

  public requestPublicSync(): void {
    if (!this.ws || !this.joined) return;
    this.ws.send(
      JSON.stringify({
        type: 'sync_doc',
        docScope: 'public_room',
        docId: publicRoomDocId(this.room.tripId),
      }),
    );
  }

  public async flushOfflineQueue(): Promise<number> {
    if (this.offline) return 0;
    const queued = await this.vault.listQueuedMutations(this.room.tripId);
    if (queued.length === 0) return 0;
    const flushedIds: string[] = [];
    for (const item of queued) {
      if (this.transmitRawUpdate(item.docScope, item.docId, item.updateBase64, item.pairPeers)) {
        flushedIds.push(item.id);
      }
    }
    if (flushedIds.length > 0) {
      await this.vault.clearQueuedMutations(flushedIds);
    }
    return flushedIds.length;
  }

  public dispose(): void {
    this.unsubDoc?.();
    this.unsubDoc = null;
    if (this.ws) {
      try { this.ws.close(); } catch { /* noop */ }
      this.ws = null;
    }
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
  }

  private async sendOrQueueUpdate(
    docScope: Exclude<CrdtDocScope, 'local_enclave'>,
    docId: string,
    updateBase64: string,
    pairPeers?: [string, string],
  ): Promise<void> {
    if (this.offline || !this.transmitRawUpdate(docScope, docId, updateBase64, pairPeers)) {
      await this.vault.enqueueMutation({
        tripId: this.room.tripId,
        docScope,
        docId,
        pairPeers,
        updateBase64,
      });
    }
  }

  private transmitRawUpdate(
    docScope: Exclude<CrdtDocScope, 'local_enclave'>,
    docId: string,
    updateBase64: string,
    pairPeers?: [string, string],
  ): boolean {
    if (this.ws && this.joined && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({ type: 'crdt_update', docScope, docId, pairPeers, updateBase64 }));
      return true;
    }
    if (this.bc && docScope === 'public_room') {
      this.bc.postMessage({ docScope, docId, fromPeerId: this.actor.peerId, updateBase64 });
      return true;
    }
    return false;
  }

  private connectWebSocket(url: string, token: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const factory =
        this.wsFactory ??
        ((u: string) => new WebSocket(u) as unknown as WsLike);
      const ws = factory(url);
      this.ws = ws;

      const timer = setTimeout(() => reject(new Error('Relay connect timeout')), 4000);
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ type: 'join', token }));
      });
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === 'joined') {
            clearTimeout(timer);
            this.joined = true;
            resolve();
          } else if (
            (msg.type === 'crdt_update' || msg.type === 'doc_snapshot') &&
            typeof msg.updateBase64 === 'string' &&
            msg.docScope
          ) {
            const bytes = decodeBase64ToUint8(msg.updateBase64);
            this.room.applyScopedUpdate(
              msg.docScope as Exclude<CrdtDocScope, 'local_enclave'>,
              bytes,
              { ...this.actor, role: 'Organizer' },
              msg.pairPeers as [string, string] | undefined,
              'remote',
            );
          } else if (msg.type === 'watcher_alert' && msg.alert && this.onWatcherAlert) {
            this.onWatcherAlert(msg.alert as { id: string; message: string; kind: string; tripId: string });
          } else if (msg.type === 'presence' && msg.presence && this.onPresence) {
            this.onPresence(msg.presence as PeerPresenceState);
          } else if (msg.type === 'error') {
            console.warn('[CrdtClientTransport] relay error:', msg.reason);
          }
        } catch (err) {
          console.warn('[CrdtClientTransport] frame handling error:', err);
        }
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Relay WebSocket error'));
      });
    });
  }
}
