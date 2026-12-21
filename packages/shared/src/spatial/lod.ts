import type { CameraState, LayoutRect } from '../types';

export type LodStage = 'LOD 0' | 'LOD 1' | 'LOD 2A' | 'LOD 2B' | 'LOD 3' | 'LOD 4';
export type NumericLod = 0 | 1 | 2 | 3 | 4;

export const LOD_STAGE_ORDER: readonly LodStage[] = [
  'LOD 0',
  'LOD 1',
  'LOD 2A',
  'LOD 2B',
  'LOD 3',
  'LOD 4',
];

export const SEMANTIC_ZOOM_THRESHOLDS = {
  LOD1_ENTER: 0.85,
  LOD2A_ENTER: 1.35,
  LOD2B_ENTER: 1.8,
  LOD3_ENTER: 2.35,
  LOD4_ENTER: 3.45,
  HYSTERESIS_BAND: 0.12,
} as const;

export const STAGE_MIN_FOOTPRINTS: Record<
  Exclude<LodStage, 'LOD 0' | 'LOD 3' | 'LOD 4'>,
  { minW: number; minH: number }
> = {
  'LOD 1': { minW: 165, minH: 115 },
  'LOD 2A': { minW: 245, minH: 180 },
  'LOD 2B': { minW: 325, minH: 245 },
};

export const LOD_STAGE_META: Record<
  LodStage,
  { short: LodStage; name: string; numericLod: NumericLod; targetScale: number; allowsLiveApi: boolean }
> = {
  'LOD 0': { short: 'LOD 0', name: 'Inspiration', numericLod: 0, targetScale: 0.65, allowsLiveApi: false },
  'LOD 1': { short: 'LOD 1', name: 'Browse', numericLod: 1, targetScale: 1.05, allowsLiveApi: false },
  'LOD 2A': { short: 'LOD 2A', name: 'Explore', numericLod: 2, targetScale: 1.55, allowsLiveApi: false },
  'LOD 2B': { short: 'LOD 2B', name: 'Compare Grid', numericLod: 2, targetScale: 2.05, allowsLiveApi: false },
  'LOD 3': { short: 'LOD 3', name: 'Workbench', numericLod: 3, targetScale: 2.75, allowsLiveApi: true },
  'LOD 4': { short: 'LOD 4', name: '360° Deck', numericLod: 4, targetScale: 3.85, allowsLiveApi: true },
};

export const GRID_CAP_MIN_SCALE = 0.55;
export const GRID_CAP_MAX_SCALE = 2.65;

export function stageRank(stage: LodStage): number {
  return LOD_STAGE_ORDER.indexOf(stage);
}

/**
 * 6-Stage LOD Resolver with `0.12x` exit hysteresis dead-zones so hovering near
 * a zoom boundary never causes mount/unmount flicker.
 */
export function resolveCameraLodStage(scale: number, currentStage: LodStage): LodStage {
  const h = SEMANTIC_ZOOM_THRESHOLDS.HYSTERESIS_BAND;
  let idx = stageRank(currentStage);

  if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD4_ENTER) return 'LOD 4';
  if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD3_ENTER && idx < 4) idx = 4;
  else if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD2B_ENTER && idx < 3) idx = 3;
  else if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD2A_ENTER && idx < 2) idx = 2;
  else if (scale >= SEMANTIC_ZOOM_THRESHOLDS.LOD1_ENTER && idx < 1) idx = 1;

  while (idx > 0) {
    const exitThreshold =
      idx === 5
        ? SEMANTIC_ZOOM_THRESHOLDS.LOD4_ENTER - h
        : idx === 4
          ? SEMANTIC_ZOOM_THRESHOLDS.LOD3_ENTER - h
          : idx === 3
            ? SEMANTIC_ZOOM_THRESHOLDS.LOD2B_ENTER - h
            : idx === 2
              ? SEMANTIC_ZOOM_THRESHOLDS.LOD2A_ENTER - h
              : SEMANTIC_ZOOM_THRESHOLDS.LOD1_ENTER - h;

    if (scale < exitThreshold) idx -= 1;
    else break;
  }

  return LOD_STAGE_ORDER[idx];
}

/**
 * Per-card Screen-Footprint Guard: clamps compact tiles to the highest LOD stage
 * their rendered `screenW × screenH` can comfortably hold without text clipping or overflow.
 */
export function resolveCardLodStage(params: {
  cameraStage: LodStage;
  scale: number;
  rectWidth: number;
  rectHeight: number;
  isFocalCard?: boolean;
  atGridCap?: boolean;
}): LodStage {
  const { cameraStage, scale, rectWidth, rectHeight, isFocalCard, atGridCap } = params;
  if (isFocalCard && (cameraStage === 'LOD 3' || cameraStage === 'LOD 4')) {
    return cameraStage;
  }

  const screenW = rectWidth * scale;
  const screenH = rectHeight * scale;
  const baseRank = atGridCap ? Math.max(stageRank(cameraStage), 3) : stageRank(cameraStage);
  const maxGridRank = Math.min(baseRank, 3);

  if (maxGridRank >= 3 && screenW >= STAGE_MIN_FOOTPRINTS['LOD 2B'].minW && screenH >= STAGE_MIN_FOOTPRINTS['LOD 2B'].minH) {
    return 'LOD 2B';
  }
  if (maxGridRank >= 2 && screenW >= STAGE_MIN_FOOTPRINTS['LOD 2A'].minW && screenH >= STAGE_MIN_FOOTPRINTS['LOD 2A'].minH) {
    return 'LOD 2A';
  }
  if (maxGridRank >= 1 && screenW >= STAGE_MIN_FOOTPRINTS['LOD 1'].minW && screenH >= STAGE_MIN_FOOTPRINTS['LOD 1'].minH) {
    return 'LOD 1';
  }
  return 'LOD 0';
}

const rectValuesCache = new WeakMap<Record<string, LayoutRect>, LayoutRect[]>();

export function normalizeRectList(rects: readonly LayoutRect[] | Record<string, LayoutRect>): LayoutRect[] {
  if (Array.isArray(rects)) return rects as LayoutRect[];
  let cached = rectValuesCache.get(rects as Record<string, LayoutRect>);
  if (!cached) {
    cached = Object.values(rects);
    rectValuesCache.set(rects as Record<string, LayoutRect>, cached);
  }
  return cached;
}

export function countSubstantiallyVisibleCards(params: {
  viewportWidth: number;
  viewportHeight: number;
  focalWorldPoint: { x: number; y: number };
  scale: number;
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
}): number {
  const { viewportWidth, viewportHeight, focalWorldPoint, scale, laidOutRects } = params;
  const rects = normalizeRectList(laidOutRects);
  if (rects.length === 0 || scale <= 0) return 0;

  const halfW = viewportWidth / (2 * scale);
  const halfH = viewportHeight / (2 * scale);
  const minX = focalWorldPoint.x - halfW;
  const maxX = focalWorldPoint.x + halfW;
  const minY = focalWorldPoint.y - halfH;
  const maxY = focalWorldPoint.y + halfH;

  let count = 0;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.x + r.width <= minX || r.x >= maxX || r.y + r.height <= minY || r.y >= maxY) continue;
    const iw = Math.min(r.x + r.width, maxX) - Math.max(r.x, minX);
    const ih = Math.min(r.y + r.height, maxY) - Math.max(r.y, minY);
    if (iw <= 0 || ih <= 0) continue;
    const areaRatio = (iw * ih) / Math.max(1, r.width * r.height);
    if (areaRatio >= 0.55 || (areaRatio >= 0.35 && iw * scale >= 210 && ih * scale >= 160)) {
      count += 1;
    }
  }
  return count;
}

function hasOversizedHero(
  viewportWidth: number,
  viewportHeight: number,
  focalWorldPoint: { x: number; y: number },
  scale: number,
  rects: LayoutRect[],
): boolean {
  const halfW = viewportWidth / (2 * scale);
  const halfH = viewportHeight / (2 * scale);
  const minX = focalWorldPoint.x - halfW;
  const maxX = focalWorldPoint.x + halfW;
  const minY = focalWorldPoint.y - halfH;
  const maxY = focalWorldPoint.y + halfH;
  const vpArea = Math.max(1, viewportWidth * viewportHeight);

  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.x + r.width <= minX || r.x >= maxX || r.y + r.height <= minY || r.y >= maxY) continue;
    const sw = r.width * scale;
    const sh = r.height * scale;
    if ((sw * sh) / vpArea > 0.44 || sw > viewportWidth * 0.78 || sh > viewportHeight * 0.82) {
      return true;
    }
  }
  return false;
}

/**
 * 10-step (< 0.2ms) binary search finding the maximum freeform grid scale keeping
 * 4-6 cards substantially visible on desktop (>= 900px) and 4 on narrow (< 900px) viewports.
 */
export function computeMaxGridScale(
  viewportWidth: number,
  viewportHeight: number,
  focalWorldPoint: { x: number; y: number },
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>,
  targetMinCards?: number,
): number {
  const rects = normalizeRectList(laidOutRects);
  if (rects.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) return 1.95;

  const defaultTarget = viewportWidth < 900 ? 4 : 5;
  const boundedTarget = Math.max(4, Math.min(6, targetMinCards ?? defaultTarget));
  const minCards = Math.max(1, Math.min(boundedTarget, rects.length));

  const vpArea = Math.max(1, viewportWidth * viewportHeight);
  const maxHeroArea = vpArea * 0.44;
  const maxHeroW = viewportWidth * 0.78;
  const maxHeroH = viewportHeight * 0.82;
  const fx = focalWorldPoint.x;
  const fy = focalWorldPoint.y;

  const fits = (s: number): boolean => {
    const halfW = viewportWidth / (2 * s);
    const halfH = viewportHeight / (2 * s);
    const minX = fx - halfW;
    const maxX = fx + halfW;
    const minY = fy - halfH;
    const maxY = fy + halfH;
    let count = 0;

    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (r.x + r.width <= minX || r.x >= maxX || r.y + r.height <= minY || r.y >= maxY) continue;
      const sw = r.width * s;
      const sh = r.height * s;
      if (sw * sh > maxHeroArea || sw > maxHeroW || sh > maxHeroH) return false;
      const iw = (r.x + r.width < maxX ? r.x + r.width : maxX) - (r.x > minX ? r.x : minX);
      const ih = (r.y + r.height < maxY ? r.y + r.height : maxY) - (r.y > minY ? r.y : minY);
      if (iw <= 0 || ih <= 0) continue;
      const areaRatio = (iw * ih) / Math.max(1, r.width * r.height);
      if (areaRatio >= 0.55 || (areaRatio >= 0.35 && iw * s >= 210 && ih * s >= 160)) {
        count += 1;
      }
    }
    return count >= minCards;
  };

  let lo = GRID_CAP_MIN_SCALE;
  let hi = GRID_CAP_MAX_SCALE;
  if (fits(hi)) return Number(hi.toFixed(4));

  for (let step = 0; step < 10; step++) {
    const mid = (lo + hi) * 0.5;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }

  return Number(Math.max(GRID_CAP_MIN_SCALE, Math.min(GRID_CAP_MAX_SCALE, lo)).toFixed(4));
}

/**
 * Computes a gentle <= 36px magnetic frame settle nudge near `maxGridScale` so focal
 * cards aren't awkwardly sliced in half at viewport edges.
 */
export function computeGentleFrameNudge(params: {
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  laidOutRects: readonly LayoutRect[] | Record<string, LayoutRect>;
  maxGridScale: number;
  maxNudgePx?: number;
}): { dx: number; dy: number } {
  const { camera, viewportWidth, viewportHeight, laidOutRects, maxGridScale } = params;
  const maxNudge = params.maxNudgePx ?? 36;
  if (camera.scale < maxGridScale * 0.92) return { dx: 0, dy: 0 };

  const rects = normalizeRectList(laidOutRects);
  const s = camera.scale;
  let bestScore = 0;
  let nudgeX = 0;
  let nudgeY = 0;

  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const left = r.x * s + camera.x;
    const right = (r.x + r.width) * s + camera.x;
    const top = r.y * s + camera.y;
    const bottom = (r.y + r.height) * s + camera.y;
    if (right <= 0 || left >= viewportWidth || bottom <= 0 || top >= viewportHeight) continue;

    const iw = Math.min(right, viewportWidth) - Math.max(left, 0);
    const ih = Math.min(bottom, viewportHeight) - Math.max(top, 0);
    const ratio = (iw * ih) / Math.max(1, r.width * s * r.height * s);
    if (ratio >= 0.38 && ratio <= 0.68) {
      const score = 1 - Math.abs(ratio - 0.52);
      if (score > bestScore) {
        bestScore = score;
        if (left < 12 && right > 0) nudgeX = Math.min(maxNudge, Math.max(0, 14 - left));
        else if (right > viewportWidth - 12 && left < viewportWidth) {
          nudgeX = -Math.min(maxNudge, Math.max(0, right - (viewportWidth - 14)));
        }
        if (top < 54 && bottom > 0) nudgeY = Math.min(maxNudge, Math.max(0, 56 - top));
        else if (bottom > viewportHeight - 56 && top < viewportHeight) {
          nudgeY = -Math.min(maxNudge, Math.max(0, bottom - (viewportHeight - 60)));
        }
      }
    }
  }

  return {
    dx: Math.max(-maxNudge, Math.min(maxNudge, Math.round(nudgeX))),
    dy: Math.max(-maxNudge, Math.min(maxNudge, Math.round(nudgeY))),
  };
}

export * from './zoomDetent';
