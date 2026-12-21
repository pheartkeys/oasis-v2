import type { CameraState, LayoutRect, MonotonicStepPlan, ViewportSize } from '@oasis/shared';
import type { SpatialStoreState } from '../../state/useSpatialStore';
import { runViewTransition } from './viewTransitions';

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
