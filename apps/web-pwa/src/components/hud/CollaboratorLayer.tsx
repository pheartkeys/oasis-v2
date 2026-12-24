import React, { useEffect, useState } from 'react';
import { Eye, Navigation, X } from 'lucide-react';
import type { CameraState, PeerPresenceState } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';

interface CollaboratorLayerProps {
  onTeleportToPeer: (target: CameraState) => void;
}

/**
 * Renders live co-planner world cursors, off-screen collaborator avatar radar pips,
 * and Teleport / Follow presenter controls (broken immediately on human input or Esc).
 */
export const CollaboratorLayer = React.memo(function CollaboratorLayer({
  onTeleportToPeer,
}: CollaboratorLayerProps) {
  const camera = useSpatialStore((s) => s.camera);
  const viewport = useSpatialStore((s) => s.viewport);
  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const followingPeerId = useTripRegistryStore((s) => s.followingPeerId);
  const setFollowingPeerId = useTripRegistryStore((s) => s.setFollowingPeerId);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);

  const [peers, setPeers] = useState<PeerPresenceState[]>([]);

  useEffect(() => {
    const rt = getActiveRuntime();
    return rt.presence.subscribe((next) => setPeers(next));
  }, [activeTripId, getActiveRuntime]);

  // While Follow mode is active, gently glide toward the presenter's viewport
  useEffect(() => {
    if (!followingPeerId) return;
    const target = peers.find((p) => p.peerId === followingPeerId);
    if (!target?.cursor) return;
    const scale = target.viewportBounds?.scale ?? camera.scale;
    onTeleportToPeer({
      x: viewport.width * 0.5 - target.cursor.worldX * scale,
      y: viewport.height * 0.5 - target.cursor.worldY * scale,
      scale,
    });
  }, [followingPeerId, peers, camera.scale, viewport.width, viewport.height, onTeleportToPeer]);

  if (peers.length === 0) return null;

  const teleport = (peer: PeerPresenceState) => {
    if (!peer.cursor) return;
    const scale = peer.viewportBounds?.scale ?? 1.25;
    onTeleportToPeer({
      x: viewport.width * 0.5 - peer.cursor.worldX * scale,
      y: viewport.height * 0.5 - peer.cursor.worldY * scale,
      scale,
    });
  };

  return (
    <>
      {/* World-space cursors + off-screen radar pips */}
      {peers.map((peer) => {
        if (!peer.cursor) return null;
        const sx = peer.cursor.worldX * camera.scale + camera.x;
        const sy = peer.cursor.worldY * camera.scale + camera.y;
        const offscreen = sx < 32 || sx > viewport.width - 32 || sy < 72 || sy > viewport.height - 44;

        if (!offscreen) {
          return (
            <div
              key={peer.peerId}
              style={{ left: `${sx}px`, top: `${sy}px` }}
              className="pointer-events-none fixed z-25 -translate-x-1 -translate-y-1 transition-all duration-100"
            >
              <div
                className="h-3 w-3 rounded-full border-2 border-surface shadow-lg"
                style={{ backgroundColor: peer.avatarColor }}
              />
              <span
                className="ml-2 -mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold text-ink shadow-md whitespace-nowrap"
                style={{ backgroundColor: peer.avatarColor }}
              >
                {peer.displayName} · {peer.currentLod}
              </span>
            </div>
          );
        }

        const clampedX = Math.max(46, Math.min(viewport.width - 90, sx));
        const clampedY = Math.max(82, Math.min(viewport.height - 54, sy));
        return (
          <button
            key={`radar-${peer.peerId}`}
            type="button"
            onClick={() => teleport(peer)}
            style={{ left: `${clampedX}px`, top: `${clampedY}px`, borderColor: peer.avatarColor }}
            className="fixed z-25 -translate-x-1/2 -translate-y-1/2 oasis-glass rounded-full px-2.5 py-1 flex items-center gap-1.5 text-[12px] font-semibold text-ink cursor-pointer hover:scale-105 transition"
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: peer.avatarColor }} />
            <span>{peer.displayName}</span>
            <Navigation className="h-3 w-3 text-ink" />
          </button>
        );
      })}

      {/* Presenter Teleport / Follow Controls Bar */}
      <div className="fixed top-[calc(var(--hud-top)+3.25rem)] left-1/2 -translate-x-1/2 z-25 oasis-glass-subtle max-w-[92vw] rounded-xl px-3 py-1 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-muted">Here now</span>
        {peers.map((peer) => {
          const following = followingPeerId === peer.peerId;
          return (
            <div key={`ctrl-${peer.peerId}`} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => teleport(peer)}
                className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] hover:bg-ink/10 px-2 py-0.5 text-ink cursor-pointer"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: peer.avatarColor }} />
                {peer.displayName}
              </button>
              <button
                type="button"
                onClick={() => setFollowingPeerId(following ? null : peer.peerId)}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold cursor-pointer ${
                  following
                    ? 'bg-on text-on-ink'
                    : 'bg-sunk text-ink-soft hover:text-ink'
                }`}
              >
                {following ? <X className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                {following ? 'Following' : 'Follow'}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
});
