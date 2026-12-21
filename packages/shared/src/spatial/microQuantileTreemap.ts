import type {
  AxisBreakpoint,
  AxisKey,
  LayoutRect,
  MosaicItem,
  SearchFilters,
  TileChunk,
  TreemapLayoutResult,
  TreemapWorkerRequest,
} from '../types';
import { getAxisValue } from './axisUtils';
import {
  buildColumnarCatalog,
  CapabilityBit,
  createDefaultSaliencePolicy,
  evaluateColumnarCatalog,
  type ColumnarCatalog,
} from './columnarCatalog';
import { layoutMacroTileMicroQuantile, type ScoredNode } from './microQuantileCell';

export const DEFAULT_TILE_WIDTH = 1560;
export const DEFAULT_TILE_HEIGHT = 1200;
export const DEFAULT_GUTTER = 8;
export const DEFAULT_HALO_ITEMS = 306; // 3x3 macro halo => 34 items/tile into 6x6 micro-quantiles

function matchesFilters(
  item: MosaicItem,
  filters: Partial<SearchFilters> | undefined,
  effectiveCostMode: boolean,
): boolean {
  if (!filters) return true;
  if (filters.verticals?.length && !filters.verticals.includes(item.vertical)) return false;
  if (filters.rings?.length && !filters.rings.includes(item.ring)) return false;
  const cost = effectiveCostMode ? item.effectiveCost : item.price;
  if (typeof filters.maxPrice === 'number' && filters.maxPrice > 0 && cost > filters.maxPrice) return false;
  if (filters.onlyStepFree && (!item.traitPhysics.stepFreeEntry || item.traitPhysics.stepFreeDoorWidthIn < 32)) return false;
  if (filters.onlyCabinPetOk && item.traitPhysics.cabinPetMaxLbs <= 0) return false;
  if (filters.onlyFastWifi && item.traitPhysics.wifiMbps < 150) return false;
  if (filters.onlyRefundable && !item.specs.refundable) return false;
  if (filters.query && filters.query.trim().length > 0) {
    const terms = filters.query.trim().toLowerCase().split(/\s+/);
    const haystack =
      `${item.title} ${item.location} ${item.region} ${item.vertical} ${item.specs.style} ${item.perkBadges.join(' ')}`.toLowerCase();
    for (const term of terms) {
      if (!haystack.includes(term)) return false;
    }
  }
  return true;
}

function computeStableAreaWeight(score: number): number {
  const clamped = Math.max(0.45, Math.min(5.2, score));
  return Number((0.8 + Math.pow(clamped, 0.48) * 0.55).toFixed(4));
}

/**
 * Full 3×3 Macro Spatial Halo -> 6×6 Micro-Quantile Spatially-Ordered Treemap Builder.
 */
export function buildMicroQuantileTreemap(
  req: TreemapWorkerRequest,
  cachedColumnar?: ColumnarCatalog | null,
): TreemapLayoutResult {
  const layoutT0 = performance.now();
  const tileWidth = req.tileWidth ?? DEFAULT_TILE_WIDTH;
  const tileHeight = req.tileHeight ?? DEFAULT_TILE_HEIGHT;
  const gutter = req.gutter ?? DEFAULT_GUTTER;
  const halfGutter = gutter / 2;
  const maxHaloItems = req.maxHaloItems ?? DEFAULT_HALO_ITEMS;

  const effectiveXAxis: AxisKey =
    req.xAxis === 'price' && req.effectiveCostMode ? 'effectiveCost' : req.xAxis;

  const columnar =
    cachedColumnar && cachedColumnar.count === req.items.length && !req.curatedPreferredIds?.length
      ? cachedColumnar
      : buildColumnarCatalog(req.items, req.curatedPreferredIds);

  const policy = req.saliencePolicy ?? createDefaultSaliencePolicy();
  const evalOut = evaluateColumnarCatalog(columnar, policy, {
    items: req.items,
    constitution: req.constitution,
  });

  const eliminatedSet = req.eliminatedIds?.length ? new Set(req.eliminatedIds) : null;
  let matchedCount = 0;
  const candidates: ScoredNode[] = [];

  for (let i = 0; i < req.items.length; i++) {
    const item = req.items[i];
    if (eliminatedSet?.has(item.id)) continue;
    const ev = evalOut.evaluations[i];
    const matches = matchesFilters(item, req.filters, req.effectiveCostMode) && ev.isFeasible;
    if (matches) matchedCount += 1;
    if (req.searchMode === 'reflow' && !matches) continue;

    const spotBoost = req.searchMode === 'spotlight' ? (matches ? 1.25 : 0.72) : 1;
    const priorityScore = Number(Math.max(0.45, Math.min(5.2, ev.score * spotBoost)).toFixed(4));
    candidates.push({
      item,
      evalResult: ev,
      xValue: getAxisValue(item, effectiveXAxis, req.effectiveCostMode),
      yValue: getAxisValue(item, req.yAxis, req.effectiveCostMode),
      areaWeight: computeStableAreaWeight(priorityScore),
      matchesSearch: matches,
    });
  }

  if (candidates.length === 0) {
    return {
      requestId: req.requestId,
      tiles: [],
      rectsById: {},
      worldWidth: tileWidth,
      worldHeight: tileHeight,
      cols: 0,
      rows: 0,
      tileWidth,
      tileHeight,
      gutter,
      xBreakpoints: [],
      yBreakpoints: [],
      resolvedXAxis: effectiveXAxis,
      yAxis: req.yAxis,
      totalItems: 0,
      matchedCount: 0,
      columnarEvalMs: evalOut.durationMs,
      layoutMs: Number((performance.now() - layoutT0).toFixed(3)),
    };
  }

  // Halo admission uses stable intrinsic catalog priority so small salience nudges smoothly
  // breathe card areas in-place without churning items across halo or micro-quantile borders.
  const haloRanked = [...candidates].sort((a, b) => {
    if (a.matchesSearch !== b.matchesSearch) return a.matchesSearch ? -1 : 1;
    const aHero = a.item.isHero || (columnar.capabilityMask[a.evalResult.index] & CapabilityBit.MVC_RING_1) !== 0 ? 1 : 0;
    const bHero = b.item.isHero || (columnar.capabilityMask[b.evalResult.index] & CapabilityBit.MVC_RING_1) !== 0 ? 1 : 0;
    if (aHero !== bHero) return bHero - aHero;
    if (b.item.basePriority !== a.item.basePriority) return b.item.basePriority - a.item.basePriority;
    return a.item.id.localeCompare(b.item.id);
  });

  const activePool = maxHaloItems > 0 ? haloRanked.slice(0, maxHaloItems) : haloRanked;

  const salienceRankOrder = [...activePool].sort((a, b) => b.evalResult.score - a.evalResult.score);
  const rankById = new Map<string, number>();
  salienceRankOrder.forEach((node, idx) => rankById.set(node.item.id, idx + 1));

  const n = activePool.length;
  let cols = n >= 9 ? 3 : Math.min(3, Math.max(1, Math.round(Math.sqrt(n))));
  let rows = n >= 9 ? 3 : Math.min(3, Math.max(1, Math.ceil(n / cols)));
  while (cols * rows > n && (cols > 1 || rows > 1)) {
    if (cols >= rows && cols > 1) cols -= 1;
    else if (rows > 1) rows -= 1;
  }

  const macroSortedX = [...activePool].sort((a, b) =>
    a.xValue !== b.xValue ? a.xValue - b.xValue : a.item.id.localeCompare(b.item.id),
  );

  const tiles: TileChunk[] = [];
  const rectsById: Record<string, LayoutRect> = {};
  const xBreakpoints: AxisBreakpoint[] = [];
  const yRowMin: number[] = Array(rows).fill(Infinity);
  const yRowMax: number[] = Array(rows).fill(-Infinity);

  for (let c = 0; c < cols; c++) {
    const colItems = macroSortedX.slice(Math.floor((c * n) / cols), Math.floor(((c + 1) * n) / cols));
    if (colItems.length === 0) continue;

    xBreakpoints.push({
      index: c,
      pixelStart: c * tileWidth,
      pixelEnd: (c + 1) * tileWidth,
      minValue: colItems[0].xValue,
      maxValue: colItems[colItems.length - 1].xValue,
    });

    const macroSortedY = [...colItems].sort((a, b) =>
      b.yValue !== a.yValue ? b.yValue - a.yValue : a.item.id.localeCompare(b.item.id),
    );

    for (let r = 0; r < rows; r++) {
      const tileNodes = macroSortedY.slice(
        Math.floor((r * macroSortedY.length) / rows),
        Math.floor(((r + 1) * macroSortedY.length) / rows),
      );
      if (tileNodes.length === 0) continue;

      for (const tn of tileNodes) {
        if (tn.yValue < yRowMin[r]) yRowMin[r] = tn.yValue;
        if (tn.yValue > yRowMax[r]) yRowMax[r] = tn.yValue;
      }

      const originX = c * tileWidth;
      const originY = r * tileHeight;
      const { placements, microCols, microRows } = layoutMacroTileMicroQuantile(
        tileNodes,
        originX,
        originY,
        tileWidth,
        tileHeight,
      );

      const layoutRects: LayoutRect[] = placements.map((p) => {
        const rect: LayoutRect = {
          id: p.node.item.id,
          tileX: c,
          tileY: r,
          microCol: p.microCol,
          microRow: p.microRow,
          x: p.cellX + halfGutter,
          y: p.cellY + halfGutter,
          width: Math.max(4, p.cellWidth - gutter),
          height: Math.max(4, p.cellHeight - gutter),
          cellX: p.cellX,
          cellY: p.cellY,
          cellWidth: p.cellWidth,
          cellHeight: p.cellHeight,
          priorityScore: p.node.evalResult.score,
          attributions: p.node.evalResult.attributions,
          portfolioRole: p.node.evalResult.portfolioRole,
          isFeasible: p.node.evalResult.isFeasible,
          rank: rankById.get(p.node.item.id) ?? 999,
          matchesSearch: p.node.matchesSearch,
        };
        rectsById[rect.id] = rect;
        return rect;
      });

      tiles.push({
        key: `${c}:${r}`,
        tileX: c,
        tileY: r,
        originX,
        originY,
        width: tileWidth,
        height: tileHeight,
        microCols,
        microRows,
        items: layoutRects,
      });
    }
  }

  const yBreakpoints: AxisBreakpoint[] = [];
  for (let r = 0; r < rows; r++) {
    if (yRowMin[r] <= yRowMax[r]) {
      yBreakpoints.push({
        index: r,
        pixelStart: r * tileHeight,
        pixelEnd: (r + 1) * tileHeight,
        minValue: yRowMin[r],
        maxValue: yRowMax[r],
      });
    }
  }

  return {
    requestId: req.requestId,
    tiles,
    rectsById,
    worldWidth: cols * tileWidth,
    worldHeight: rows * tileHeight,
    cols,
    rows,
    tileWidth,
    tileHeight,
    gutter,
    xBreakpoints,
    yBreakpoints,
    resolvedXAxis: effectiveXAxis,
    yAxis: req.yAxis,
    totalItems: activePool.length,
    matchedCount,
    columnarEvalMs: evalOut.durationMs,
    layoutMs: Number((performance.now() - layoutT0).toFixed(3)),
  };
}
