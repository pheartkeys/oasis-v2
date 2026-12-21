import {
  commandBus,
  computeSpatialFocusDuckingGains,
  FULL_GAIN,
  SpeculativeVadCoordinator,
  type ArbitrationDecision,
  type PeerAudioGainState,
  type ReflexVoiceMatch,
  type VoicePeerFocusState,
} from '@oasis/shared';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { useLayer5Store } from '../state/useLayer5Store';
import { useSpatialStore } from '../state/useSpatialStore';

export type VoiceTransportMode = 'idle' | 'livekit' | 'webrtc_mesh' | 'simulated_audio';

export interface VoiceHuddleConfig {
  livekitUrl?: string | null;
  livekitToken?: string | null;
  iceServers?: RTCIceServer[];
}

export interface PeerGainTrack {
  peerId: string;
  gain: number;
  ducked: boolean;
  gainNode: GainNode | null;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302'] }];
const SIMULATED_PEER_IDS = ['peer-sarah', 'peer-marcus', '@oasis'] as const;

export class VoiceHuddleController {
  private config: VoiceHuddleConfig;
  private transport: VoiceTransportMode = 'idle';
  private joined = false;
  private vadWorkletLoaded = false;
  private audioCtx: AudioContext | null = null;
  private vadNode: AudioWorkletNode | null = null;
  private peerConn: RTCPeerConnection | null = null;
  private signalChannel: BroadcastChannel | null = null;
  private readonly peerTracks = new Map<string, PeerGainTrack>();
  private readonly vadCoordinator = new SpeculativeVadCoordinator(commandBus);

  constructor(config: VoiceHuddleConfig = {}) {
    this.config = {
      livekitUrl: config.livekitUrl ?? null,
      livekitToken: config.livekitToken ?? null,
      iceServers: config.iceServers?.length ? config.iceServers : DEFAULT_ICE_SERVERS,
    };
    for (const peerId of SIMULATED_PEER_IDS) {
      this.peerTracks.set(peerId, { peerId, gain: FULL_GAIN, ducked: false, gainNode: null });
    }
  }

  public configure(patch: Partial<VoiceHuddleConfig>): void {
    this.config = {
      ...this.config,
      ...patch,
      iceServers: patch.iceServers?.length ? patch.iceServers : (this.config.iceServers ?? DEFAULT_ICE_SERVERS),
    };
  }

  public async configureFromRelayIceConfig(
    relayHttpUrl: string,
    bearerToken?: string,
  ): Promise<{ configured: boolean; livekitUrl: string | null; iceServers: RTCIceServer[] }> {
    const base = relayHttpUrl.replace(/\/+$/, '');
    try {
      const headers: Record<string, string> = {};
      if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
      const res = await fetch(`${base}/api/rtc/ice-config`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        livekitUrl?: string | null;
        iceServers?: RTCIceServer[];
      };
      const iceServers = data.iceServers?.length ? data.iceServers : DEFAULT_ICE_SERVERS;
      const livekitUrl = data.livekitUrl ?? null;
      this.configure({ livekitUrl, iceServers });
      return { configured: true, livekitUrl, iceServers };
    } catch {
      const fallback = this.config.iceServers?.length ? this.config.iceServers : DEFAULT_ICE_SERVERS;
      return { configured: false, livekitUrl: this.config.livekitUrl ?? null, iceServers: fallback };
    }
  }

  public async joinHuddle(opts?: Partial<VoiceHuddleConfig>): Promise<{
    joined: boolean;
    transport: VoiceTransportMode;
    vadWorkletLoaded: boolean;
  }> {
    if (opts) this.configure(opts);
    this.cleanupTransports();

    const iceServers = this.config.iceServers ?? DEFAULT_ICE_SERVERS;
    if (this.config.livekitUrl && this.config.livekitToken) {
      this.transport = 'livekit';
    } else if (typeof RTCPeerConnection !== 'undefined') {
      try {
        this.peerConn = new RTCPeerConnection({ iceServers });
        if (typeof BroadcastChannel !== 'undefined') {
          this.signalChannel = new BroadcastChannel('oasis-voice-huddle');
          this.peerConn.onicecandidate = (ev) => {
            if (ev.candidate) this.signalChannel?.postMessage({ type: 'ice', candidate: ev.candidate.toJSON() });
          };
          this.signalChannel.postMessage({ type: 'huddle_join', ts: Date.now() });
        }
        this.transport = 'webrtc_mesh';
      } catch {
        this.transport = 'simulated_audio';
      }
    } else {
      this.transport = 'simulated_audio';
    }

    await this.initAudioGraphAndWorklet();
    this.joined = true;
    useLayer5Store.getState().setHuddleState({ huddleJoined: true });
    this.syncFocusDucking();
    return { joined: this.joined, transport: this.transport, vadWorkletLoaded: this.vadWorkletLoaded };
  }

  public leaveHuddle(): void {
    this.cleanupTransports();
    this.joined = false;
    this.transport = 'idle';
    this.vadWorkletLoaded = false;
    this.vadCoordinator.reset();
    for (const track of this.peerTracks.values()) {
      track.gain = FULL_GAIN;
      track.ducked = false;
    }
    const l5 = useLayer5Store.getState();
    l5.setHuddleState({ huddleJoined: false, aiCopilotInvited: false });
    l5.recomputeVoiceDucking();
  }

  public inviteAiCopilot(invited: boolean): void {
    useLayer5Store.getState().setHuddleState({ aiCopilotInvited: invited });
    this.syncFocusDucking();
  }

  public syncFocusDucking(): Record<string, PeerAudioGainState> {
    const sp = useSpatialStore.getState();
    const reg = useTripRegistryStore.getState();
    const l5 = useLayer5Store.getState();
    l5.recomputeVoiceDucking();

    const ctx = l5.getContext(sp.activeTripId);
    const byId = new Map<string, VoicePeerFocusState>();
    for (const p of reg.getActiveRuntime().presence.listPeers()) {
      byId.set(p.peerId, { peerId: p.peerId, displayName: p.displayName, currentLod: p.currentLod, focusedItemId: p.focusedItemId });
    }
    if (!byId.has('peer-sarah')) byId.set('peer-sarah', { peerId: 'peer-sarah', displayName: 'Sarah', currentLod: 'LOD 2A', focusedItemId: null });
    if (!byId.has('peer-marcus')) byId.set('peer-marcus', { peerId: 'peer-marcus', displayName: 'Marcus', currentLod: 'LOD 1', focusedItemId: null });
    if (ctx.aiCopilotInvited) {
      byId.set('@oasis', { peerId: '@oasis', displayName: '@oasis AI Copilot', currentLod: sp.lodStage, focusedItemId: sp.focusedItemId, isAiCopilot: true });
    }

    const ducking = computeSpatialFocusDuckingGains({
      localPeerId: reg.activeUserId,
      localLod: sp.lodStage,
      localFocusedItemId: sp.focusedItemId,
      peers: Array.from(byId.values()),
    });

    for (const [peerId, state] of Object.entries(ducking.gainsByPeerId)) {
      const existing = this.peerTracks.get(peerId) ?? { peerId, gain: FULL_GAIN, ducked: false, gainNode: null };
      existing.gain = state.gain;
      existing.ducked = state.ducked;
      if (existing.gainNode) {
        try { existing.gainNode.gain.value = state.gain; } catch { /* ignore suspended param */ }
      }
      this.peerTracks.set(peerId, existing);
    }
    return ducking.gainsByPeerId;
  }

  public simulateVadBargeIn(utterance?: string): {
    onsetMs: number;
    bargeInLatencyMs: number;
    decision: ArbitrationDecision;
    reflexMatch: ReflexVoiceMatch | null;
  } {
    const onset = this.vadCoordinator.handleSpeechOnset();
    const l5 = useLayer5Store.getState();
    l5.setHuddleState({ vadBargeInCount: l5.getContext().vadBargeInCount + 1 });

    let reflexMatch: ReflexVoiceMatch | null = null;
    if (utterance && utterance.trim().length > 0) {
      this.vadCoordinator.handlePartialTranscript(utterance);
      reflexMatch = l5.executeReflexUtterance(utterance);
    }
    return { ...onset, reflexMatch };
  }

  public getPeerGain(peerId: string): number {
    return this.peerTracks.get(peerId)?.gain ?? FULL_GAIN;
  }

  public getStatus() {
    const peerGains: Record<string, number> = {};
    for (const [id, track] of this.peerTracks.entries()) peerGains[id] = track.gain;
    return {
      joined: this.joined,
      transport: this.transport,
      vadWorkletLoaded: this.vadWorkletLoaded,
      iceServers: this.config.iceServers ?? DEFAULT_ICE_SERVERS,
      peerGains,
    };
  }

  private async initAudioGraphAndWorklet(): Promise<void> {
    this.vadWorkletLoaded = false;
    if (typeof AudioContext === 'undefined') return;
    try {
      const ctx = new AudioContext();
      this.audioCtx = ctx;
      for (const peerId of SIMULATED_PEER_IDS) {
        const gainNode = ctx.createGain();
        gainNode.gain.value = FULL_GAIN;
        gainNode.connect(ctx.destination);
        this.peerTracks.set(peerId, { peerId, gain: FULL_GAIN, ducked: false, gainNode });
      }
      if (
        typeof window !== 'undefined' &&
        window.location.protocol !== 'file:' &&
        typeof AudioContext !== 'undefined' &&
        'audioWorklet' in AudioContext.prototype &&
        ctx.audioWorklet
      ) {
        const workletHref = new URL('./vadWorklet.js', window.location.href).href;
        await ctx.audioWorklet.addModule(workletHref);
        if (typeof AudioWorkletNode !== 'undefined') {
          const node = new AudioWorkletNode(ctx, 'oasis-vad-processor');
          node.port.onmessage = (ev: MessageEvent<{ type?: string }>) => {
            if (ev.data?.type === 'vad_barge_in') this.simulateVadBargeIn();
          };
          this.vadNode = node;
        }
        this.vadWorkletLoaded = true;
      }
    } catch {
      this.vadWorkletLoaded = false;
    }
  }

  private cleanupTransports(): void {
    try { this.vadNode?.disconnect(); } catch { /* noop */ }
    this.vadNode = null;
    if (this.audioCtx) {
      try { void this.audioCtx.close().catch(() => {}); } catch { /* noop */ }
      this.audioCtx = null;
    }
    for (const track of this.peerTracks.values()) track.gainNode = null;
    try { this.peerConn?.close(); } catch { /* noop */ }
    this.peerConn = null;
    try { this.signalChannel?.close(); } catch { /* noop */ }
    this.signalChannel = null;
  }
}

export const voiceHuddleController = new VoiceHuddleController();
