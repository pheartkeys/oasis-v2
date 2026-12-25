import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import type { CameraState, SalienceDimensionKey, TreemapLayoutResult, ViewportSize } from '@oasis/shared';
import { useSkillPriorities } from '../../state/attentionSignals';
import { setCardGlide } from '../../state/mosaicAttention';
import { getTripLayer4Services, useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { cameraOnCard, clampCameraToWorld, START_SCALE, startingCamera } from './cameraHelpers';

/** A lead this close to the middle (a tenth of the screen) still counts as in the middle. */
const NEAR = 0.1;
const STILL_MS = 250;

function leadCamera(layout: TreemapLayoutResult, viewport: ViewportSize, scale: number): CameraState | null {
  const lead = layout.leadItemId ? layout.rectsById[layout.leadItemId] : null;
  return lead ? clampCameraToWorld(cameraOnCard(lead, viewport, scale), { layout, viewport }) : null;
}
const gap = (a: CameraState, b: CameraState) => Math.hypot(a.x - b.x, a.y - b.y);
const weigh = (rating: number) => ({ rating }) as Record<SalienceDimensionKey, number>;

/**
 * A trip opens on the card that matters most, and while the view rests there it follows that card: never under a
 * hand that is down or moving, a hovered card or an open one. A view the person has moved stays theirs. When a search, a filter or
 * the window resizes the mosaic, it keeps the same relative spot so results are always in front of the reader.
 */
export function useKeepWorldInView(
  cameraRef: React.MutableRefObject<CameraState>,
  glideTargetRef: React.MutableRefObject<CameraState | null>,
  glideTo: (target: CameraState, durationMs?: number) => void,
  cancelMotion: () => void,
): void {
  const tripId = useSpatialStore((s) => s.activeTripId);
  const layout = useSpatialStore((s) => s.layout);
  const viewport = useSpatialStore((s) => s.viewport);
  const camera = useSpatialStore((s) => s.camera);
  const cardOpen = useSpatialStore((s) => Boolean(s.focusedItemId) || s.compareOverlayOpen);
  const hoveredId = useLayer4Store((s) => s.contexts[tripId]?.hoveredCardId ?? null);
  const asked = useSkillPriorities((s) => s[tripId]?.asked ?? 0);
  const [retries, retry] = useReducer((n: number) => n + 1, 0);

  const prevRef = useRef({ tripId, layout, viewport, asked, cardOpen });
  const placedRef = useRef<CameraState | null>(null);
  const movedAtRef = useRef(-STILL_MS);
  /** The person asked for new priorities; the mosaic built from them is on its way. */
  const awaitingRef = useRef(false);
  /** The view still has to go to the lead: because it was resting there, or because the person asked. */
  const owedRef = useRef<'follow' | 'asked' | null>(null);
  /** Where the view rested when following was put off. */
  const restRef = useRef<CameraState | null>(null);
  /** Fingers and mouse buttons that are down, anywhere on the page. */
  const downRef = useRef(new Set<number>());
  /** Something changed while a hand was down, so there is catching up to do. */
  const missedRef = useRef(false);

  useEffect(() => {
    const down = downRef.current;
    const release = () => {
      down.clear();
      movedAtRef.current = performance.now();
      if (missedRef.current) retry();
    };
    const track = (e: PointerEvent) => {
      const before = down.size;
      // The first finger or button of a gesture: whatever is still listed was let go out of sight.
      if (e.type === 'pointerdown' && e.isPrimary) down.clear();
      if (e.type !== 'pointercancel' && e.buttons) down.add(e.pointerId);
      else down.delete(e.pointerId);
      if (before && !down.size) release();
    };
    const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
    for (const type of types) window.addEventListener(type, track, true);
    window.addEventListener('blur', release);
    return () => {
      for (const type of types) window.removeEventListener(type, track, true);
      window.removeEventListener('blur', release);
    };
  }, []);

  // Before the first paint of a trip nobody has moved around in yet. A move still under way belongs to the last trip.
  useLayoutEffect(() => {
    const { camera: now, layout: { leadItemId } } = useSpatialStore.getState();
    cancelMotion();
    cameraRef.current = now;
    const untouched = useSpatialStore.getInitialState().camera;
    if (!leadItemId || now.x !== untouched.x || now.y !== untouched.y) return;
    const start = clampCameraToWorld(startingCamera());
    placedRef.current = start;
    useSpatialStore.setState({ camera: start, committedScale: start.scale });
  }, [cameraRef, cancelMotion, tripId]);

  useEffect(() => {
    if (camera !== placedRef.current && !glideTargetRef.current) movedAtRef.current = performance.now();
  }, [camera, glideTargetRef]);

  useEffect(() => {
    setCardGlide((target) => glideTo(target, 280));
    return () => setCardGlide(null);
  }, [glideTo]);

  useEffect(() => {
    // Nothing moves under a hand that is down. Letting go runs this again, with all that changed meanwhile.
    missedRef.current = downRef.current.size > 0;
    if (missedRef.current) return;
    const prev = prevRef.current;
    prevRef.current = { tripId, layout, viewport, asked, cardOpen };
    // Closing a card glides back to where the person was. That counts as moving, so it finishes first.
    if (prev.cardOpen && !cardOpen) movedAtRef.current = performance.now();
    const cur = glideTargetRef.current ?? cameraRef.current;
    const sameTrip = prev.tripId === tripId;
    const rebuilt = prev.layout !== layout;
    const resized = prev.viewport !== viewport;
    if (!sameTrip) {
      awaitingRef.current = false;
      owedRef.current = null;
    } else {
      if (asked !== prev.asked) awaitingRef.current = true;
      const wasAt = leadCamera(prev.layout, prev.viewport, cur.scale);
      if (rebuilt && awaitingRef.current) {
        awaitingRef.current = false;
        owedRef.current = 'asked';
      } else if (!cardOpen && (rebuilt || resized) && wasAt && gap(wasAt, cur) < prev.viewport.width * NEAR && !owedRef.current) {
        owedRef.current = 'follow';
        restRef.current = cur;
      }
      // Moved since then, so the view is theirs.
      const rest = restRef.current;
      if (owedRef.current === 'follow' && rest && (gap(rest, cur) > 1 || rest.scale !== cur.scale)) owedRef.current = null;
    }

    const owed = owedRef.current;
    const target = owed && leadCamera(layout, viewport, owed === 'asked' ? Math.max(cur.scale, START_SCALE) : cur.scale);
    if (!target) {
      if (sameTrip && !rebuilt && !resized) return;
      const { worldWidth, worldHeight } = layout;
      const along = (offset: number, screen: number, before: number, after: number) => {
        const fraction = Math.max(0, Math.min(1, (screen / 2 - offset) / cur.scale / Math.max(1, before)));
        return screen / 2 - fraction * after * cur.scale;
      };
      const kept = clampCameraToWorld(
        sameTrip && (prev.layout.worldWidth !== worldWidth || prev.layout.worldHeight !== worldHeight)
          ? {
            x: along(cur.x, viewport.width, prev.layout.worldWidth, worldWidth),
            y: along(cur.y, viewport.height, prev.layout.worldHeight, worldHeight), scale: cur.scale,
          }
          : cur,
      );
      if (gap(kept, cur) > 1) glideTo(kept, 280);
      return;
    }

    const away = gap(target, cur);
    if (away < 1 && target.scale === cur.scale) {
      owedRef.current = null;
      return;
    }
    if (resized) {
      owedRef.current = null;
      glideTo(target, 0);
      return;
    }
    let wait = movedAtRef.current + STILL_MS - performance.now();
    if (!cardOpen && wait <= 0) {
      const { shouldReflowNow, frozenReason } = owed === 'asked'
        ? { shouldReflowNow: true, frozenReason: null }
        : getTripLayer4Services(tripId).governor.evaluateBackgroundReflow({
          // The governor's damper compares weights. The one that counts here is how far off the lead is, in screens.
          prevWeights: weigh(1), nextWeights: weigh(1 + away / viewport.width),
          isCardHovered: hoveredId !== null && hoveredId in layout.rectsById, lodStage: 'LOD 1',
        });
      if (shouldReflowNow) glideTo(target, 280);
      if (shouldReflowNow || frozenReason === 'below_10pct_shift') owedRef.current = null;
      if (frozenReason === 'batch_cooldown') wait = 1600;
    }
    if (cardOpen || wait <= 0) return;
    const timer = window.setTimeout(retry, wait);
    return () => window.clearTimeout(timer);
  }, [asked, cameraRef, cardOpen, glideTargetRef, glideTo, hoveredId, layout, retries, tripId, viewport]);
}
