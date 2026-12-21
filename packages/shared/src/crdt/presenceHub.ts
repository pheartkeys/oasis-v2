import type { PeerPresenceState } from './crdtTypes';

type PresenceChangeListener = (peers: PeerPresenceState[]) => void;

/**
 * Ephemeral Awareness Hub with 30–60Hz (`25ms` default) throttled broadcasting
 * and built-in "Simulate 2 Co-Planners" (*Sarah* and *Marcus*) generator.
 */
export class EphemeralPresenceHub {
  private readonly peers = new Map<string, PeerPresenceState>();
  private readonly listeners = new Set<PresenceChangeListener>();
  private readonly throttleMs: number;
  private lastLocalBroadcastAt = 0;
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private simTick = 0;
  private simActive = false;

  constructor(throttleMs = 25) {
    this.throttleMs = Math.max(16, Math.min(34, throttleMs));
  }

  public subscribe(listener: PresenceChangeListener): () => void {
    this.listeners.add(listener);
    listener(this.listPeers());
    return () => this.listeners.delete(listener);
  }

  public listPeers(): PeerPresenceState[] {
    return Array.from(this.peers.values());
  }

  public getPeer(peerId: string): PeerPresenceState | null {
    return this.peers.get(peerId) ?? null;
  }

  public isSimulatingCoPlanners(): boolean {
    return this.simActive;
  }

  /**
   * Throttled local presence publisher (30–60Hz). Returns `true` if broadcast emitted.
   */
  public publishLocalPresence(state: PeerPresenceState, now = Date.now()): boolean {
    if (now - this.lastLocalBroadcastAt < this.throttleMs) {
      return false;
    }
    this.lastLocalBroadcastAt = now;
    this.peers.set(state.peerId, { ...state, updatedAt: now });
    this.emit();
    return true;
  }

  public upsertRemotePeer(state: PeerPresenceState): void {
    this.peers.set(state.peerId, { ...state, updatedAt: state.updatedAt || Date.now() });
    this.emit();
  }

  public removePeer(peerId: string): void {
    if (this.peers.delete(peerId)) {
      this.emit();
    }
  }

  public setSimulateCoPlanners(enabled: boolean, worldWidth = 4680, worldHeight = 3600): void {
    if (enabled === this.simActive) return;
    this.simActive = enabled;

    if (!enabled) {
      if (this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }
      this.peers.delete('peer-sarah');
      this.peers.delete('peer-marcus');
      this.emit();
      return;
    }

    const updateSimPeers = () => {
      this.simTick += 1;
      const t = this.simTick * 0.14;
      const now = Date.now();
      const sarahX = worldWidth * 0.42 + Math.cos(t) * 620;
      const sarahY = worldHeight * 0.38 + Math.sin(t * 0.85) * 420;
      const marcusX = worldWidth * 0.62 + Math.sin(t * 0.72) * 740;
      const marcusY = worldHeight * 0.56 + Math.cos(t * 0.9) * 480;

      this.peers.set('peer-sarah', {
        peerId: 'peer-sarah',
        displayName: 'Sarah',
        avatarColor: '#38BDF8',
        role: 'Editor',
        archetype: 'solo_in_group',
        cursor: { worldX: sarahX, worldY: sarahY },
        viewportBounds: { x: sarahX - 420, y: sarahY - 280, width: 840, height: 560, scale: 1.45 },
        currentLod: 'LOD 2A',
        focusedItemId: null,
        hoverId: 'mvc-maui-ocean-club',
        isSimulated: true,
        updatedAt: now,
      });

      this.peers.set('peer-marcus', {
        peerId: 'peer-marcus',
        displayName: 'Marcus',
        avatarColor: '#34D399',
        role: 'Editor',
        archetype: 'vo_ts_vc_member',
        cursor: { worldX: marcusX, worldY: marcusY },
        viewportBounds: { x: marcusX - 520, y: marcusY - 340, width: 1040, height: 680, scale: 1.15 },
        currentLod: 'LOD 1',
        focusedItemId: null,
        hoverId: 'bonvoy-ritz-carlton-maui',
        isSimulated: true,
        updatedAt: now,
      });

      this.emit();
    };

    updateSimPeers();
    this.simTimer = setInterval(updateSimPeers, 120);
    if (typeof (this.simTimer as { unref?: () => void }).unref === 'function') {
      (this.simTimer as { unref: () => void }).unref();
    }
  }

  public dispose(): void {
    this.setSimulateCoPlanners(false);
    this.peers.clear();
    this.listeners.clear();
  }

  private emit(): void {
    const list = this.listPeers();
    for (const listener of this.listeners) {
      listener(list);
    }
  }
}
