import type { LodStage } from '../spatial/lod';

export interface VoicePeerFocusState {
  peerId: string;
  displayName: string;
  currentLod: LodStage;
  focusedItemId: string | null;
  isAiCopilot?: boolean;
}

export interface PeerAudioGainState {
  peerId: string;
  gain: number;
  ducked: boolean;
  inFocusedSubHuddle: boolean;
}

export const DUCKED_OUTSIDE_GAIN = 0.28;
export const FULL_GAIN = 1.0;

function isDeepFocusLod(lod: LodStage): boolean {
  return lod === 'LOD 3' || lod === 'LOD 4';
}

/**
 * Spatial Focus-Ducking Audio Mixer:
 * When the local traveler inspects a card in `LOD 3` or `LOD 4` and at least one remote peer
 * is co-focused on the exact same `focusedItemId` in `LOD 3` or `LOD 4`, forms an instant
 * sub-huddle (`gain: 1.0` for co-focused peers, `gain: 0.28` ducked for outside peers).
 * Zooming back out to `LOD 2B` or lower immediately restores `1.0` full gain to all peers.
 */
export function computeSpatialFocusDuckingGains(params: {
  localPeerId: string;
  localLod: LodStage;
  localFocusedItemId: string | null;
  peers: readonly VoicePeerFocusState[];
}): {
  subHuddleActive: boolean;
  sharedItemId: string | null;
  gainsByPeerId: Record<string, PeerAudioGainState>;
} {
  const { localPeerId, localLod, localFocusedItemId, peers } = params;
  const localEligible = isDeepFocusLod(localLod) && Boolean(localFocusedItemId);
  const hasCoFocusedRemotePeer =
    localEligible &&
    peers.some(
      (p) =>
        p.peerId !== localPeerId &&
        isDeepFocusLod(p.currentLod) &&
        p.focusedItemId === localFocusedItemId,
    );

  const gainsByPeerId: Record<string, PeerAudioGainState> = {};

  if (!hasCoFocusedRemotePeer || !localFocusedItemId) {
    for (const peer of peers) {
      gainsByPeerId[peer.peerId] = {
        peerId: peer.peerId,
        gain: FULL_GAIN,
        ducked: false,
        inFocusedSubHuddle: false,
      };
    }
    return {
      subHuddleActive: false,
      sharedItemId: null,
      gainsByPeerId,
    };
  }

  for (const peer of peers) {
    const inHuddle =
      peer.peerId === localPeerId ||
      (isDeepFocusLod(peer.currentLod) && peer.focusedItemId === localFocusedItemId);
    gainsByPeerId[peer.peerId] = {
      peerId: peer.peerId,
      gain: inHuddle ? FULL_GAIN : DUCKED_OUTSIDE_GAIN,
      ducked: !inHuddle,
      inFocusedSubHuddle: inHuddle,
    };
  }

  return {
    subHuddleActive: true,
    sharedItemId: localFocusedItemId,
    gainsByPeerId,
  };
}
