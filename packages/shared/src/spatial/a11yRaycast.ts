import type { LayoutRect } from '../types';

export type ArrowDirection = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

/**
 * 2D Geometric Accessibility Raycaster for variable-area spatial treemaps.
 * Replaces linear DOM tab indices with directional bounding-edge + orthogonal-overlap
 * raycasting so Arrow keys never jump unpredictably across staggered hero/compact tiles.
 */
export function findNextTileBy2DRaycast(
  rects: readonly LayoutRect[],
  currentId: string,
  direction: ArrowDirection,
): string | null {
  if (rects.length === 0) return null;

  const origin = rects.find((r) => r.id === currentId);
  if (!origin) return rects[0].id;

  const originLeft = origin.x;
  const originRight = origin.x + origin.width;
  const originTop = origin.y;
  const originBottom = origin.y + origin.height;
  const originCx = originLeft + origin.width * 0.5;
  const originCy = originTop + origin.height * 0.5;
  const isHorizontal = direction === 'ArrowLeft' || direction === 'ArrowRight';

  let bestId: string | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < rects.length; i++) {
    const cand = rects[i];
    if (cand.id === origin.id) continue;

    const candLeft = cand.x;
    const candRight = cand.x + cand.width;
    const candTop = cand.y;
    const candBottom = cand.y + cand.height;
    const candCx = candLeft + cand.width * 0.5;
    const candCy = candTop + cand.height * 0.5;

    if (direction === 'ArrowRight' && !(candCx > originCx + 2)) continue;
    if (direction === 'ArrowLeft' && !(candCx < originCx - 2)) continue;
    if (direction === 'ArrowDown' && !(candCy > originCy + 2)) continue;
    if (direction === 'ArrowUp' && !(candCy < originCy - 2)) continue;

    const primaryEdgeDist =
      direction === 'ArrowRight'
        ? candLeft - originRight
        : direction === 'ArrowLeft'
          ? originLeft - candRight
          : direction === 'ArrowDown'
            ? candTop - originBottom
            : originTop - candBottom;

    const primaryEdgeGap = Math.max(0, primaryEdgeDist);
    const overlapPx = isHorizontal
      ? Math.max(0, Math.min(originBottom, candBottom) - Math.max(originTop, candTop))
      : Math.max(0, Math.min(originRight, candRight) - Math.max(originLeft, candLeft));
    const orthogonalDelta = isHorizontal
      ? Math.abs(candCy - originCy)
      : Math.abs(candCx - originCx);

    const score =
      primaryEdgeGap +
      (overlapPx > 0
        ? orthogonalDelta * 0.65 - Math.min(overlapPx, 120) * 0.25
        : orthogonalDelta * 2.6 + 220);

    if (score < bestScore) {
      bestScore = score;
      bestId = cand.id;
    }
  }

  return bestId;
}
