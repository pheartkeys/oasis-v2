import {
  ALL_AXIS_KEYS,
  AXIS_META,
  AXIS_MODE_GROUPS,
  commandBus,
  formatAxisValue,
  type AxisBreakpoint,
  type AxisKey,
  type CameraState,
  type CommandSource,
} from '@oasis/shared';
import { tripLayoutLruCache } from '../../runtime/lruLayoutCache';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';

export const UNIFIED_AXIS_GROUPS = AXIS_MODE_GROUPS;
export const UNIFIED_AXIS_OPTIONS = ALL_AXIS_KEYS;

/** Share of the window width; starts right of the X picker so every tick can sit under the cards it describes. */
export const X_RULER_FRACTIONS = [0.38, 0.51, 0.64, 0.77, 0.9] as const;
export const Y_RULER_FRACTIONS = [0.16, 0.34, 0.52, 0.7, 0.86] as const;

export interface AxisRulerTick {
  index: number;
  fraction: number;
  worldCoord: number;
  value: number;
  label: string;
}

export function resolveEffectiveXAxis(xAxis: AxisKey, effectiveCostMode: boolean): AxisKey {
  return xAxis === 'price' && effectiveCostMode ? 'effectiveCost' : xAxis;
}

/**
 * Exact V1 viewport-edge world-coordinate axis interpolation matching
 * `SpatialHud.tsx` (`sampleAxisAtWorldCoord`).
 */
export function sampleAxisAtWorldCoord(
  breakpoints: readonly AxisBreakpoint[],
  worldCoord: number,
  descending: boolean,
): number | null {
  if (!breakpoints.length) return null;
  let bp = breakpoints[0];
  if (worldCoord <= breakpoints[0].pixelStart) {
    bp = breakpoints[0];
  } else if (worldCoord >= breakpoints[breakpoints.length - 1].pixelEnd) {
    bp = breakpoints[breakpoints.length - 1];
  } else {
    for (let i = 0; i < breakpoints.length; i++) {
      const candidate = breakpoints[i];
      if (worldCoord >= candidate.pixelStart && worldCoord <= candidate.pixelEnd) {
        bp = candidate;
        break;
      }
      if (worldCoord > candidate.pixelEnd) {
        bp = candidate;
      }
    }
  }
  const span = Math.max(1, bp.pixelEnd - bp.pixelStart);
  const t = Math.max(0, Math.min(1, (worldCoord - bp.pixelStart) / span));
  return descending
    ? bp.maxValue - (bp.maxValue - bp.minValue) * t
    : bp.minValue + (bp.maxValue - bp.minValue) * t;
}

export function computeViewportXAxisTicks(params: {
  breakpoints: readonly AxisBreakpoint[];
  camera: CameraState;
  viewportWidth: number;
  axis: AxisKey;
}): AxisRulerTick[] {
  const { breakpoints, camera, viewportWidth, axis } = params;
  const scale = Math.max(0.01, camera.scale);
  const out: AxisRulerTick[] = [];
  for (let i = 0; i < X_RULER_FRACTIONS.length; i++) {
    const fraction = X_RULER_FRACTIONS[i];
    const screenX = viewportWidth * fraction;
    const worldCoord = (screenX - camera.x) / scale;
    const value = sampleAxisAtWorldCoord(breakpoints, worldCoord, false);
    if (value === null) continue;
    out.push({
      index: i,
      fraction,
      worldCoord,
      value,
      label: formatAxisValue(axis, value),
    });
  }
  return out;
}

export function computeViewportYAxisTicks(params: {
  breakpoints: readonly AxisBreakpoint[];
  camera: CameraState;
  viewportHeight: number;
  axis: AxisKey;
}): AxisRulerTick[] {
  const { breakpoints, camera, viewportHeight, axis } = params;
  const scale = Math.max(0.01, camera.scale);
  const out: AxisRulerTick[] = [];
  for (let i = 0; i < Y_RULER_FRACTIONS.length; i++) {
    const fraction = Y_RULER_FRACTIONS[i];
    const screenY = viewportHeight * fraction;
    const worldCoord = (screenY - camera.y) / scale;
    const value = sampleAxisAtWorldCoord(breakpoints, worldCoord, true);
    if (value === null) continue;
    out.push({
      index: i,
      fraction,
      worldCoord,
      value,
      label: formatAxisValue(axis, value),
    });
  }
  return out;
}

function syncRuntimeAxes(
  tripId: string,
  xAxis: AxisKey,
  yAxis: AxisKey,
  effectiveCostMode: boolean,
): void {
  const rt = useTripRegistryStore.getState().runtimes.get(tripId);
  if (rt) {
    rt.xAxis = xAxis;
    rt.yAxis = yAxis;
    rt.effectiveCostMode = effectiveCostMode;
    tripLayoutLruCache.delete(tripId);
  }
}

/**
 * Single reversible CommandBus entry point shared by `XAxisRuler`, `YAxisRuler`,
 * and the Filters menu so every picker & Effective Cost toggle stays in lockstep
 * per `tripId` and reverses atomically on `Cmd+Z` / `Cmd+Shift+Z`.
 */
export function applyUnifiedAxisSelection(params: {
  xAxis?: AxisKey;
  yAxis?: AxisKey;
  effectiveCostMode?: boolean;
  source?: CommandSource;
}): boolean {
  const sp = useSpatialStore.getState();
  const prevX = sp.xAxis;
  const prevY = sp.yAxis;
  const prevEff = sp.effectiveCostMode;

  let nextX = params.xAxis ?? prevX;
  const nextY = params.yAxis ?? prevY;
  let nextEff = params.effectiveCostMode ?? prevEff;

  if (params.xAxis !== undefined && params.effectiveCostMode === undefined) {
    if (params.xAxis === 'effectiveCost') nextEff = true;
    else if (params.xAxis === 'price') nextEff = false;
  } else if (params.effectiveCostMode !== undefined && params.xAxis === undefined) {
    if (!params.effectiveCostMode && prevX === 'effectiveCost') {
      nextX = 'price';
    }
  }

  if (nextX === prevX && nextY === prevY && nextEff === prevEff) {
    return false;
  }

  const tripId = sp.activeTripId;
  const resolvedNextX = resolveEffectiveXAxis(nextX, nextEff);
  const label = `Axes ${AXIS_META[resolvedNextX].shortLabel} × ${AXIS_META[nextY].shortLabel}`;

  const decision = commandBus.dispatchTransaction({
    tripId,
    source: params.source ?? 'human',
    kind: 'axis_swap',
    label,
    apply: () => {
      syncRuntimeAxes(tripId, nextX, nextY, nextEff);
      useSpatialStore.setState((s) => ({
        xAxis: nextX,
        yAxis: nextY,
        effectiveCostMode: nextEff,
        historyRevision: s.historyRevision + 1,
      }));
    },
    revert: () => {
      syncRuntimeAxes(tripId, prevX, prevY, prevEff);
      useSpatialStore.setState((s) => ({
        xAxis: prevX,
        yAxis: prevY,
        effectiveCostMode: prevEff,
        historyRevision: s.historyRevision + 1,
      }));
    },
  });

  return decision.accepted;
}
