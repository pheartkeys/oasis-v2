import { useEffect, useRef } from 'react';
import type { CameraState } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import { clampCameraToWorld } from './cameraHelpers';

/**
 * When a search, filter or view preset resizes the mosaic (or the window changes size), glide to the
 * same relative spot so results are always in front of the reader instead of somewhere off screen.
 */
export function useKeepWorldInView(
  cameraRef: React.MutableRefObject<CameraState>,
  glideTo: (target: CameraState, durationMs?: number) => void,
): void {
  const tripId = useSpatialStore((s) => s.activeTripId);
  const width = useSpatialStore((s) => s.layout.worldWidth);
  const height = useSpatialStore((s) => s.layout.worldHeight);
  const viewport = useSpatialStore((s) => s.viewport);
  const prevRef = useRef({ tripId, width, height });

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { tripId, width, height };
    const cur = cameraRef.current;
    const resized = prev.tripId === tripId && (prev.width !== width || prev.height !== height);
    const along = (offset: number, screen: number, before: number, after: number) => {
      const fraction = Math.max(0, Math.min(1, (screen / 2 - offset) / cur.scale / Math.max(1, before)));
      return screen / 2 - fraction * after * cur.scale;
    };
    const target = clampCameraToWorld(
      resized
        ? { x: along(cur.x, viewport.width, prev.width, width), y: along(cur.y, viewport.height, prev.height, height), scale: cur.scale }
        : cur,
    );
    if (Math.abs(target.x - cur.x) > 1 || Math.abs(target.y - cur.y) > 1) glideTo(target, 280);
  }, [cameraRef, glideTo, height, tripId, viewport, width]);
}
