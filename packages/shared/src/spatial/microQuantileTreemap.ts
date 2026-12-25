import type {
  AxisBreakpoint,
  AxisKey,
  LayoutRect,
  MosaicDensity,
  MosaicItem,
  SearchFilters,
  TileChunk,
  TreemapLayoutResult,
  TreemapWorkerRequest,
} from '../types';
import { rankAttention } from '../intelligence/attentionPriority';
import { getAxisValue } from './axisUtils';
import {
  buildColumnarCatalog,
  CapabilityBit,
  createDefaultSaliencePolicy,
  evaluateColumnarCatalog,
  type ColumnarCatalog,
} from './columnarCatalog';
import type { ScoredNode } from './microQuantileCell';
import { layoutColumns } from './microQuantileColumns';

export const DEFAULT_TILE_WIDTH = 1560;
export const DEFAULT_TILE_HEIGHT = 1200;
export const DEFAULT_GUTTER = 8;
const MACRO_TILES = 9;

/** Halo capacity and relative area range before attention reserves space for the first nine. */
export const MOSAIC_DENSITIES: Record<MosaicDensity, { haloItems: number; areaRatio: number }> = {
  survey: { haloItems: 378, areaRatio: 4 },
  balanced: { haloItems: 306, areaRatio: 4 },
  focus: { haloItems: 216, areaRatio: 2 },
};
export const DEFAULT_HALO_ITEMS = MOSAIC_DENSITIES.balanced.haloItems;
/** Priority lost per better option of the same kind in the same place, so look-alikes don't crowd the view. */
const LOOKALIKE_PENALTY = 0.12;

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

/** Anchor both halves of a short list at the actual
 * median so a single expensive outlier cannot stretch the midpoint. */
function innerBreakpoints(values: number[], size: number, descending: boolean): AxisBreakpoint[] {
  values = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return [];
  const mid = (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2;
  const limits = [values[0], mid, values[values.length - 1]];
  return [0, 1].map(index => {
    const i = descending ? 1 - index : index;
    return {
      index, pixelStart: index * size / 2, pixelEnd: (index + 1) * size / 2,
      minValue: limits[i], maxValue: limits[i + 1],
    };
  });
}

/**
 * Full 3×3 macro spatial halo, each tile laid out with rank-sized axis cuts.
 */
export function buildMicroQuantileTreemap(
  req: TreemapWorkerRequest,
  cachedColumnar?: ColumnarCatalog | null,
): TreemapLayoutResult {
  const layoutT0 = performance.now();
  let tileWidth = req.tileWidth ?? DEFAULT_TILE_WIDTH;
  let tileHeight = req.tileHeight ?? DEFAULT_TILE_HEIGHT;
  const gutter = req.gutter ?? DEFAULT_GUTTER;
  const halfGutter = gutter / 2;
  const density = MOSAIC_DENSITIES[req.density ?? 'balanced'];
  const maxHaloItems = req.maxHaloItems ?? density.haloItems;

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

  const skipped = new Set([...(req.eliminatedIds ?? []), ...(req.attention?.hiddenIds ?? [])]);
  const only = req.attention?.onlyIds && new Set(req.attention.onlyIds);
  let matchedCount = 0;
  const candidates: Omit<ScoredNode, 'attention' | 'xPosition' | 'yPosition'>[] = [];

  for (let i = 0; i < req.items.length; i++) {
    const item = req.items[i];
    if (skipped.has(item.id) || (only && !only.has(item.id))) continue;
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
      priorityScore,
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
      leadItemId: null,
      matchedCount: 0,
      columnarEvalMs: evalOut.durationMs,
      layoutMs: Number((performance.now() - layoutT0).toFixed(3)),
    };
  }

  // Reserve the top nine before applying the existing stable, varied admission order.
  const scoreById = new Map(candidates.map(node => [node.item.id, node.priorityScore]));
  const rankPool = (pool: typeof candidates) => rankAttention({
    items: pool.map(node => node.item), scoreById, context: req.attention,
  });
  const admission = rankPool(candidates);
  const lookalikes = new Map<string, number>();
  const haloRanked = [...candidates]
    .sort((a, b) => b.item.basePriority - a.item.basePriority || a.item.id.localeCompare(b.item.id))
    .map((node) => {
      const kind = `${node.item.vertical}|${node.item.location}`;
      const seen = lookalikes.get(kind) ?? 0;
      lookalikes.set(kind, seen + 1);
      const isHero = node.item.isHero || (columnar.capabilityMask[node.evalResult.index] & CapabilityBit.MVC_RING_1) !== 0;
      const reserved = Math.min(10, admission.get(node.item.id)!.rank);
      return { node, reserved, isHero, varied: node.item.basePriority - seen * LOOKALIKE_PENALTY };
    })
    .sort(
      (a, b) =>
        a.reserved - b.reserved ||
        Number(b.node.matchesSearch) - Number(a.node.matchesSearch) ||
        Number(b.isHero) - Number(a.isHero) ||
        b.varied - a.varied ||
        a.node.item.id.localeCompare(b.node.item.id),
    )
    .map((entry) => entry.node);

  const halo = maxHaloItems > 0 ? haloRanked.slice(0, maxHaloItems) : haloRanked;
  const attention = halo.length === candidates.length ? admission : rankPool(halo);
  const activePool = halo.map(node => ({
    ...node, attention: attention.get(node.item.id)!, xPosition: 0, yPosition: 0,
  }));
  const leadItemId = activePool.find(node => node.attention.lead)!.item.id;

  const salienceRankOrder = [...activePool].sort((a, b) => b.evalResult.score - a.evalResult.score);
  const rankById = new Map<string, number>();
  salienceRankOrder.forEach((node, idx) => rankById.set(node.item.id, idx + 1));

  const n = activePool.length;
  // With fewer than nine cards per tile on average, let short lists share one
  // centre tile. Explicit dimensions still need the whole 3×3 horizon strip.
  const fixedTiles = req.tileWidth !== undefined || req.tileHeight !== undefined;
  const cols = n < MACRO_TILES || (!fixedTiles && n < MACRO_TILES * 9) ? 1 : 3;
  const rows = cols;

  // A short result list keeps normal card sizes in a smaller world instead of stretching a few giant cards.
  if (!fixedTiles) {
    const fill = Math.min(3 / cols, Math.sqrt(n / (cols * rows) / (density.haloItems / MACRO_TILES)));
    tileWidth = Math.round(tileWidth * fill);
    tileHeight = Math.round(tileHeight * fill);
  }

  // Rank on the whole halo before cutting columns. Pull toward the median without changing sides.
  for (const axis of ['x', 'y'] as const) {
    const value = axis === 'x' ? 'xValue' : 'yValue';
    const position = axis === 'x' ? 'xPosition' : 'yPosition';
    activePool.sort((a, b) => a[value] - b[value] || a.item.id.localeCompare(b.item.id));
    activePool.forEach((node, i) => {
      const raw = n === 1 ? 0.5 : i / (n - 1);
      const pull = 0.9 * Math.max(0, 28 - node.attention.rank) / 27;
      node[position] = raw + (0.5 - raw) * pull;
    });
  }
  const columns = layoutColumns(activePool, cols, tileWidth, tileHeight, density.areaRatio, gutter);
  const tiles: TileChunk[] = [];
  const rectsById: Record<string, LayoutRect> = {};
  const xBreakpoints: AxisBreakpoint[] = [];
  const yRowMin: number[] = Array(rows).fill(Infinity);
  const yRowMax: number[] = Array(rows).fill(-Infinity);

  for (let c = 0; c < cols; c++) {
    const originX = c * tileWidth;
    const bulk = columns[c].flatMap(tile => tile.placements)
      .filter(p => p.node.attention.rank > 27 && Number.isFinite(p.node.xValue)).map(p => p.node.xValue);
    if (bulk.length) {
      xBreakpoints.push({
        index: c, pixelStart: originX, pixelEnd: originX + tileWidth,
        minValue: Math.min(...bulk), maxValue: Math.max(...bulk),
      });
    }
    for (let r = 0; r < rows; r++) {
      const originY = r * tileHeight;
      const { placements, microCols, microRows } = columns[c][r];
      for (const { node } of placements) {
        if (node.attention.rank <= 27 || !Number.isFinite(node.yValue)) continue;
        yRowMin[r] = Math.min(yRowMin[r], node.yValue);
        yRowMax[r] = Math.max(yRowMax[r], node.yValue);
      }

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
          attention: p.node.attention,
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
    xBreakpoints: n < 81 ? innerBreakpoints(activePool.map(node => node.xValue), cols * tileWidth, false) : xBreakpoints,
    yBreakpoints: n < 81 ? innerBreakpoints(activePool.map(node => node.yValue), rows * tileHeight, true) : yBreakpoints,
    resolvedXAxis: effectiveXAxis,
    yAxis: req.yAxis,
    totalItems: activePool.length,
    leadItemId,
    matchedCount,
    columnarEvalMs: evalOut.durationMs,
    layoutMs: Number((performance.now() - layoutT0).toFixed(3)),
  };
}
