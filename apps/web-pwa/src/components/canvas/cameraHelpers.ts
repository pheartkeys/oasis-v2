import {
  commandBus,
  type CameraReturnSnapshot,
  type CameraState,
  type LayoutRect,
  type LodStage,
  type MonotonicStepDirection,
  type MonotonicStepPlan,
  type TreemapLayoutResult,
  type ViewportSize,
} from '@oasis/shared';
import { getWorldBounds } from '../../hooks/horizonLayout';
import { useSpatialStore, type SpatialStoreState } from '../../state/useSpatialStore';
import { runViewTransition } from './viewTransitions';

/** Room past the outermost cards so none is trapped under the header or the composer. */
const EDGE_SLACK_PX = 140;
export const START_SCALE = 0.92;

function clampAxis(offset: number, min: number, max: number, scale: number, viewport: number): number {
  const lo = viewport - max * scale - EDGE_SLACK_PX;
  const hi = -min * scale + EDGE_SLACK_PX;
  return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, offset));
}

/** Keeps the mosaic on screen: panning stops at its edges, and a mosaic smaller than the screen stays centred. */
export function clampCameraToWorld(
  cam: CameraState,
  { layout, viewport }: { layout: TreemapLayoutResult; viewport: ViewportSize } = useSpatialStore.getState(),
): CameraState {
  if (layout.totalItems === 0) return cam;
  const b = getWorldBounds(layout);
  return {
    x: clampAxis(cam.x, b.minX, b.maxX, cam.scale, viewport.width),
    y: clampAxis(cam.y, b.minY, b.maxY, cam.scale, viewport.height),
    scale: cam.scale,
  };
}

/** The view with a card in the middle, zoomed out just enough to show all of it. */
export function cameraOnCard(rect: LayoutRect, viewport: ViewportSize, scale: number): CameraState {
  const fit = Math.min(scale, (viewport.width - 24) / rect.width, (viewport.height - 24) / rect.height);
  return {
    x: viewport.width * 0.5 - (rect.x + rect.width * 0.5) * fit,
    y: viewport.height * 0.5 - (rect.y + rect.height * 0.5) * fit,
    scale: fit,
  };
}

/** Every trip opens here, and "Back to the starting view" returns here: the card that matters most, in the middle. */
export function startingCamera(): CameraState {
  const { layout, viewport, camera } = useSpatialStore.getState();
  const lead = layout.leadItemId ? layout.rectsById[layout.leadItemId] : null;
  return lead ? cameraOnCard(lead, viewport, START_SCALE) : camera;
}

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export function isCardElementTarget(target: EventTarget | null): boolean {
  return Boolean((target as HTMLElement | null)?.closest?.('[data-item-id]'));
}

export function computeCardFocusFrameCamera(
  rect: LayoutRect,
  viewport: ViewportSize,
  currentScale: number,
  maxGridScale: number,
): CameraState {
  const targetScale = Math.min(maxGridScale, Math.max(currentScale, 1.42));
  const cx = rect.x + rect.width * 0.5;
  const cy = rect.y + rect.height * 0.5;
  return {
    x: viewport.width * 0.5 - cx * targetScale,
    y: viewport.height * 0.5 - cy * targetScale,
    scale: targetScale,
  };
}

/**
 * Smoothly glides the camera back to an exact pre-click `CameraReturnSnapshot`,
 * keeping `committedScale` pinned until landing (`t >= 1`) so there is zero
 * opposite-direction flash and `< 0.001` exact restoration without post-glide nudge drift.
 */
export function runCameraSnapshotRestore(params: {
  snap: CameraReturnSnapshot;
  durationMs: number;
  cameraRef: React.MutableRefObject<CameraState>;
  committedScaleRef: React.MutableRefObject<number>;
  lodStageRef: React.MutableRefObject<LodStage>;
  activeStepDirRef: React.MutableRefObject<MonotonicStepDirection>;
  rafRef: React.MutableRefObject<number | null>;
  applyGpuTransform: (cam: CameraState) => void;
}): void {
  const { snap, durationMs, cameraRef, committedScaleRef, lodStageRef, activeStepDirRef, rafRef, applyGpuTransform } = params;
  const from = { ...cameraRef.current };
  const exactLanded: CameraState = { x: snap.x, y: snap.y, scale: snap.scale };
  const commitLanded = () => {
    cameraRef.current = exactLanded;
    committedScaleRef.current = snap.committedScale;
    lodStageRef.current = snap.lodStage;
    activeStepDirRef.current = 0;
    rafRef.current = null;
    commandBus.setActiveGlide(null);
    applyGpuTransform(exactLanded);
    useSpatialStore.setState({ camera: exactLanded, committedScale: snap.committedScale, lodStage: snap.lodStage });
  };
  if (
    durationMs <= 0 ||
    prefersReducedMotion() ||
    (Math.abs(from.x - snap.x) < 0.01 && Math.abs(from.y - snap.y) < 0.01 && Math.abs(from.scale - snap.scale) < 0.0005)
  ) {
    commitLanded();
    return;
  }
  activeStepDirRef.current = snap.scale >= from.scale ? 1 : -1;
  const startTime = performance.now();
  commandBus.setActiveGlide('human');
  const tick = (now: number) => {
    const t = Math.min(1, (now - startTime) / durationMs);
    if (t >= 1) {
      commitLanded();
      return;
    }
    const ease = 1 - Math.pow(1 - t, 3);
    const next: CameraState = {
      x: from.x + (snap.x - from.x) * ease,
      y: from.y + (snap.y - from.y) * ease,
      scale: from.scale + (snap.scale - from.scale) * ease,
    };
    cameraRef.current = next;
    applyGpuTransform(next);
    useSpatialStore.getState().setCamera(next);
    rafRef.current = window.requestAnimationFrame(tick);
  };
  rafRef.current = window.requestAnimationFrame(tick);
}

export function findCenterFocalRect(
  rectsById: Record<string, LayoutRect>,
  camera: CameraState,
  viewport: ViewportSize,
): LayoutRect | null {
  const rects = Object.values(rectsById);
  if (rects.length === 0) return null;
  const cx = (viewport.width * 0.5 - camera.x) / Math.max(0.01, camera.scale);
  const cy = (viewport.height * 0.5 - camera.y) / Math.max(0.01, camera.scale);
  let best = rects[0];
  let bestD2 = Infinity;
  for (const r of rects) {
    const d2 = (r.x + r.width * 0.5 - cx) ** 2 + (r.y + r.height * 0.5 - cy) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = r;
    }
  }
  return best;
}

export function formatWorldTransform(cam: CameraState, committedScale: number): string {
  const deltaScale = cam.scale / Math.max(0.01, committedScale);
  return `translate3d(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px, 0) scale(${deltaScale.toFixed(4)})`;
}

/**
 * Executes discrete LOD 3 / LOD 4 overlay transitions returned by `computeMonotonicStepTarget`.
 * Returns `true` if handled as an overlay transition (no grid glide needed).
 */
export function applyDiscreteStepTransition(
  plan: MonotonicStepPlan,
  st: SpatialStoreState,
  startCam: CameraState,
): boolean {
  if (plan.action === 'exit_to_focus_3' && st.focusedItemId) {
    runViewTransition(() => st.setFocusedItem(st.focusedItemId, 3));
    return true;
  }
  if (plan.action === 'exit_to_grid_cap') {
    runViewTransition(() => {
      st.closeCompareOverlay();
      st.setFocusedItem(null, null);
    });
    return true;
  }
  if (plan.action === 'enter_focus_4' && st.focusedItemId) {
    runViewTransition(() => st.setFocusedItem(st.focusedItemId, 4));
    return true;
  }
  if (plan.action === 'enter_compare') {
    runViewTransition(() => st.openCompareOverlay(st.compareTrayIds));
    return true;
  }
  if (plan.action === 'enter_focus_3') {
    const best = findCenterFocalRect(st.layout.rectsById, startCam, st.viewport);
    if (best) runViewTransition(() => st.setFocusedItem(best.id, 3));
    return true;
  }
  return false;
}
