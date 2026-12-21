import type { LayoutRect } from '../types';
import {
  LOD_STAGE_ORDER,
  normalizeRectList,
  resolveCameraLodStage,
  stageRank,
  type LodStage,
} from './lod';

export const BOUNDARY_COMPARE_ZONE_RATIO = 0.24;

export type ZoomDetentRoute =
  | {
      route: 'compare';
      itemIds: string[];
      reason: 'compare_tray' | 'boundary_zone';
      edge?: 'left' | 'right' | 'top' | 'bottom';
    }
  | {
      route: 'focus';
      itemId: string;
      reason: 'card_center';
    };

/**
 * Reticle-aware purpose routing past `maxGridScale`:
 * - 2-3 Compare Tray items -> `LOD 3-Compare` (`compare_tray`)
 * - Within `<= 24%` of a shared border/gutter with an adjacent neighbor -> `LOD 3-Compare` (`boundary_zone`)
 * - Inside card central interior -> `LOD 3-Focus` (`card_center`)
 */
export function detectZoomDetentTarget(params: {
  focalWorldPoint: { x: number; y: number };
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
  compareTrayIds: readonly string[];
  boundaryRatio?: number;
}): ZoomDetentRoute | null {
  const { focalWorldPoint, laidOutRects, compareTrayIds } = params;
  const boundaryRatio = params.boundaryRatio ?? BOUNDARY_COMPARE_ZONE_RATIO;
  const rects = normalizeRectList(laidOutRects);
  if (rects.length === 0) return null;

  const validTray = compareTrayIds.filter((id) => rects.some((r) => r.id === id));
  if (validTray.length >= 2) {
    return { route: 'compare', itemIds: validTray.slice(0, 3), reason: 'compare_tray' };
  }

  let cardA: LayoutRect | null = null;
  let nearestD2 = Infinity;
  for (const r of rects) {
    if (
      focalWorldPoint.x >= r.cellX &&
      focalWorldPoint.x <= r.cellX + r.cellWidth &&
      focalWorldPoint.y >= r.cellY &&
      focalWorldPoint.y <= r.cellY + r.cellHeight
    ) {
      cardA = r;
      break;
    }
    const cx = r.x + r.width * 0.5;
    const cy = r.y + r.height * 0.5;
    const d2 = (focalWorldPoint.x - cx) ** 2 + (focalWorldPoint.y - cy) ** 2;
    if (d2 < nearestD2) {
      nearestD2 = d2;
      cardA = r;
    }
  }
  if (!cardA) return null;

  const rawEdges: Array<{ edge: 'left' | 'right' | 'top' | 'bottom'; margin: number }> = [
    { edge: 'left', margin: (focalWorldPoint.x - cardA.x) / Math.max(1, cardA.width) },
    { edge: 'right', margin: (cardA.x + cardA.width - focalWorldPoint.x) / Math.max(1, cardA.width) },
    { edge: 'top', margin: (focalWorldPoint.y - cardA.y) / Math.max(1, cardA.height) },
    { edge: 'bottom', margin: (cardA.y + cardA.height - focalWorldPoint.y) / Math.max(1, cardA.height) },
  ];
  const edges = rawEdges
    .filter((e) => e.margin <= boundaryRatio)
    .sort((a, b) => a.margin - b.margin);

  const gutterTol = 32;
  for (const cand of edges) {
    let best: LayoutRect | null = null;
    let bestScore = Infinity;

    for (const r of rects) {
      if (r.id === cardA.id) continue;
      const isHoriz = cand.edge === 'left' || cand.edge === 'right';
      const gap =
        cand.edge === 'right'
          ? Math.abs(r.cellX - (cardA.cellX + cardA.cellWidth))
          : cand.edge === 'left'
            ? Math.abs(cardA.cellX - (r.cellX + r.cellWidth))
            : cand.edge === 'bottom'
              ? Math.abs(r.cellY - (cardA.cellY + cardA.cellHeight))
              : Math.abs(cardA.cellY - (r.cellY + r.cellHeight));

      const overlap = isHoriz
        ? Math.min(r.cellY + r.cellHeight, cardA.cellY + cardA.cellHeight) - Math.max(r.cellY, cardA.cellY)
        : Math.min(r.cellX + r.cellWidth, cardA.cellX + cardA.cellWidth) - Math.max(r.cellX, cardA.cellX);
      const aligned = isHoriz
        ? focalWorldPoint.y >= r.cellY - 24 && focalWorldPoint.y <= r.cellY + r.cellHeight + 24
        : focalWorldPoint.x >= r.cellX - 24 && focalWorldPoint.x <= r.cellX + r.cellWidth + 24;

      if (gap <= gutterTol && overlap > 8 && aligned) {
        const dist = isHoriz
          ? Math.abs(focalWorldPoint.y - (r.y + r.height * 0.5))
          : Math.abs(focalWorldPoint.x - (r.x + r.width * 0.5));
        const score = gap + dist * 0.25;
        if (score < bestScore) {
          bestScore = score;
          best = r;
        }
      }
    }

    if (best) {
      return {
        route: 'compare',
        itemIds: [cardA.id, best.id],
        reason: 'boundary_zone',
        edge: cand.edge,
      };
    }
  }

  return { route: 'focus', itemId: cardA.id, reason: 'card_center' };
}

export interface ElasticDetentStepInput {
  currentScale: number;
  maxGridScale: number;
  minScale: number;
  deltaY: number;
  currentImpulse: number;
  focusedItemId: string | null;
  focusedLod: 3 | 4 | null;
  compareOverlayOpen: boolean;
  focalWorldPoint: { x: number; y: number };
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
  compareTrayIds: readonly string[];
  zoomIntensity?: number;
}

export type ElasticDetentStepResult =
  | { kind: 'grid_zoom'; nextScale: number; nextImpulse: number; detentLabel: string | null }
  | { kind: 'detent_charge'; nextScale: number; nextImpulse: number; detentLabel: string }
  | { kind: 'trigger_compare'; itemIds: string[]; reason: 'compare_tray' | 'boundary_zone'; nextScale: number }
  | { kind: 'trigger_focus'; itemId: string; lod: 3 | 4; nextScale: number }
  | { kind: 'exit_to_lod3_focus'; itemId: string; nextScale: number }
  | { kind: 'exit_to_grid_cap'; nextScale: number };

export function stepElasticZoomDetent(input: ElasticDetentStepInput): ElasticDetentStepResult {
  const {
    currentScale,
    maxGridScale,
    minScale,
    deltaY,
    currentImpulse,
    focusedItemId,
    focusedLod,
    compareOverlayOpen,
    focalWorldPoint,
    laidOutRects,
    compareTrayIds,
  } = input;
  const intensity = input.zoomIntensity ?? 0.0044;

  if (focusedItemId && focusedLod === 4) {
    if (deltaY > 4) return { kind: 'exit_to_lod3_focus', itemId: focusedItemId, nextScale: maxGridScale };
    return { kind: 'grid_zoom', nextScale: maxGridScale, nextImpulse: 0, detentLabel: null };
  }

  if (focusedItemId && focusedLod === 3) {
    if (deltaY > 4) return { kind: 'exit_to_grid_cap', nextScale: maxGridScale };
    if (deltaY < -2) {
      const nextImpulse = Math.min(1, currentImpulse + Math.min(0.65, Math.abs(deltaY) * 0.0042));
      if (nextImpulse >= 1) {
        return { kind: 'trigger_focus', itemId: focusedItemId, lod: 4, nextScale: maxGridScale };
      }
      return { kind: 'detent_charge', nextScale: maxGridScale, nextImpulse, detentLabel: '360° Deck (LOD 4)' };
    }
    return { kind: 'grid_zoom', nextScale: maxGridScale, nextImpulse: currentImpulse, detentLabel: null };
  }

  if (compareOverlayOpen) {
    if (deltaY > 4) return { kind: 'exit_to_grid_cap', nextScale: maxGridScale };
    return { kind: 'grid_zoom', nextScale: maxGridScale, nextImpulse: 0, detentLabel: null };
  }

  const uncapped = currentScale * Math.exp(-deltaY * intensity);
  if (deltaY < 0 && currentScale >= maxGridScale - 0.015) {
    const target = detectZoomDetentTarget({ focalWorldPoint, laidOutRects, compareTrayIds });
    const nextImpulse = Math.min(1, currentImpulse + Math.min(0.65, Math.abs(deltaY) * 0.0048));
    if (target) {
      const label = target.route === 'compare' ? `Compare ${target.itemIds.length} Cards` : 'Deep Focus (LOD 3)';
      if (nextImpulse >= 1) {
        return target.route === 'compare'
          ? { kind: 'trigger_compare', itemIds: target.itemIds, reason: target.reason, nextScale: maxGridScale }
          : { kind: 'trigger_focus', itemId: target.itemId, lod: 3, nextScale: maxGridScale };
      }
      return { kind: 'detent_charge', nextScale: maxGridScale, nextImpulse, detentLabel: label };
    }
  }

  return {
    kind: 'grid_zoom',
    nextScale: Math.max(minScale, Math.min(maxGridScale, uncapped)),
    nextImpulse: 0,
    detentLabel: null,
  };
}

/**
 * Finds the nearest spatial neighbor in a cardinal direction for lateral focus shifting in LOD 3.
 */
export function findLateralNeighbor(
  focalItemId: string,
  direction: 'left' | 'right' | 'up' | 'down',
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>,
): LayoutRect | null {
  const rects = normalizeRectList(laidOutRects);
  const src = rects.find((r) => r.id === focalItemId);
  if (!src) return null;
  const sx = src.x + src.width * 0.5;
  const sy = src.y + src.height * 0.5;

  let best: LayoutRect | null = null;
  let bestScore = Infinity;
  for (const r of rects) {
    if (r.id === focalItemId) continue;
    const dx = r.x + r.width * 0.5 - sx;
    const dy = r.y + r.height * 0.5 - sy;
    const primary =
      direction === 'right' ? dx : direction === 'left' ? -dx : direction === 'down' ? dy : -dy;
    const ortho = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (primary <= 12) continue;
    const score = primary + ortho * 1.85;
    if (score < bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best;
}

export type MonotonicStepDirection = -1 | 0 | 1;

export interface MonotonicStepPlan {
  direction: -1 | 1;
  startScale: number;
  startStage: LodStage;
  startRank: number;
  targetScale: number;
  targetStage: LodStage;
  targetRank: number;
  action: 'grid_glide' | 'enter_compare' | 'enter_focus_3' | 'enter_focus_4' | 'exit_to_focus_3' | 'exit_to_grid_cap';
}

const GRID_STAGE_TARGETS: ReadonlyArray<{ stage: LodStage; scale: number }> = [
  { stage: 'LOD 0', scale: 0.65 },
  { stage: 'LOD 1', scale: 1.05 },
  { stage: 'LOD 2A', scale: 1.55 },
  { stage: 'LOD 2B', scale: 2.05 },
];

export function computeMonotonicStepTarget(params: {
  direction: -1 | 1;
  startScale: number;
  startStage: LodStage;
  maxGridScale: number;
  minScale?: number;
  focusedItemId: string | null;
  focusedLod: 3 | 4 | null;
  compareOverlayOpen: boolean;
  compareTrayCount: number;
}): MonotonicStepPlan {
  const { direction, startScale, startStage, maxGridScale, focusedItemId, focusedLod, compareOverlayOpen, compareTrayCount } = params;
  const minScale = params.minScale ?? 0.4;
  const safeMax = Math.max(minScale + 0.1, maxGridScale);
  const startRank = stageRank(startStage);

  if (direction === -1) {
    if (focusedItemId && focusedLod === 4) {
      return { direction: -1, startScale, startStage: 'LOD 4', startRank: 5, targetScale: safeMax, targetStage: 'LOD 3', targetRank: 4, action: 'exit_to_focus_3' };
    }
    if (focusedItemId || compareOverlayOpen) {
      return { direction: -1, startScale, startStage: 'LOD 3', startRank: 4, targetScale: safeMax, targetStage: 'LOD 2B', targetRank: 3, action: 'exit_to_grid_cap' };
    }
    const nextRank = Math.max(0, Math.min(3, startRank) - 1);
    const cappedDesired = Math.min(safeMax, GRID_STAGE_TARGETS[nextRank].scale);
    const rawTarget = startRank === 0 ? Math.max(minScale, startScale * 0.78) : Math.max(minScale, Math.min(startScale - 0.06, cappedDesired));
    const targetScale = Number(Math.max(minScale, Math.min(startScale, rawTarget)).toFixed(4));
    return { direction: -1, startScale, startStage, startRank, targetScale, targetStage: LOD_STAGE_ORDER[nextRank], targetRank: nextRank, action: 'grid_glide' };
  }

  if (focusedItemId && focusedLod === 3) {
    return { direction: 1, startScale, startStage: 'LOD 3', startRank: 4, targetScale: safeMax, targetStage: 'LOD 4', targetRank: 5, action: 'enter_focus_4' };
  }
  if (focusedItemId && focusedLod === 4) {
    return { direction: 1, startScale, startStage: 'LOD 4', startRank: 5, targetScale: safeMax, targetStage: 'LOD 4', targetRank: 5, action: 'enter_focus_4' };
  }
  if (compareOverlayOpen) {
    return { direction: 1, startScale, startStage: 'LOD 3', startRank: 4, targetScale: safeMax, targetStage: 'LOD 3', targetRank: 4, action: 'enter_compare' };
  }
  if (startRank >= 3 || startScale >= safeMax - 0.025) {
    return { direction: 1, startScale, startStage, startRank, targetScale: safeMax, targetStage: 'LOD 3', targetRank: 4, action: compareTrayCount >= 2 ? 'enter_compare' : 'enter_focus_3' };
  }

  const nextRank = Math.min(3, startRank + 1);
  const rawTarget = Math.min(safeMax, Math.max(startScale + 0.06, GRID_STAGE_TARGETS[nextRank].scale));
  const targetScale = Number(Math.max(startScale, Math.min(safeMax, rawTarget)).toFixed(4));
  const targetStage = targetScale >= safeMax - 0.015 ? 'LOD 2B' : LOD_STAGE_ORDER[nextRank];
  return { direction: 1, startScale, startStage, startRank, targetScale, targetStage, targetRank: stageRank(targetStage), action: 'grid_glide' };
}

export interface MonotonicStepFrameOutput {
  scale: number;
  committedScale: number;
  gpuDeltaScale: number;
  lodStage: LodStage;
  lodRank: number;
  shouldCommitScale: boolean;
}

export function evaluateMonotonicStepFrame(params: {
  plan: MonotonicStepPlan;
  t: number;
  maxGridScale: number;
}): MonotonicStepFrameOutput {
  const { plan, maxGridScale } = params;
  const t = Math.max(0, Math.min(1, params.t));
  const ease = 1 - Math.pow(1 - t, 3);
  const rawScale = plan.startScale + (plan.targetScale - plan.startScale) * ease;
  const monotonicScale =
    plan.direction === -1
      ? Math.min(plan.startScale, Math.max(plan.targetScale, rawScale))
      : Math.max(plan.startScale, Math.min(plan.targetScale, rawScale));

  const landed = t >= 1;
  const finalScale = landed ? plan.targetScale : monotonicScale;
  const committedScale = landed ? plan.targetScale : plan.startScale;
  const gpuDeltaScale = finalScale / Math.max(0.01, committedScale);

  let rawStage = resolveCameraLodStage(finalScale, plan.startStage);
  if (finalScale >= maxGridScale * 0.92 && plan.direction === 1) {
    rawStage = 'LOD 2B';
  }
  const rawRank = Math.min(3, stageRank(rawStage));
  const clampedRank = landed
    ? plan.targetRank
    : plan.direction === -1
      ? Math.max(plan.targetRank, Math.min(plan.startRank, rawRank))
      : Math.min(plan.targetRank, Math.max(plan.startRank, rawRank));

  return {
    scale: Number(finalScale.toFixed(4)),
    committedScale: Number(committedScale.toFixed(4)),
    gpuDeltaScale: Number(gpuDeltaScale.toFixed(4)),
    lodStage: LOD_STAGE_ORDER[clampedRank],
    lodRank: clampedRank,
    shouldCommitScale: landed,
  };
}
