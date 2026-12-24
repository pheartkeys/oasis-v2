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
import { attentionWeight, layoutMacroTileMicroQuantile, type ScoredNode } from './microQuantileCell';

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

/** Cut in pulled order, leaving the innermost third of each side for the centre tile. */
function splitAxis(nodes: ScoredNode[], count: number, key: 'xPosition' | 'yPosition'): ScoredNode[][] {
  const sorted = [...nodes].sort((a, b) => a[key] - b[key] || a.item.id.localeCompare(b.item.id));
  const n = sorted.length;
  if (count === 1) return [sorted];
  const mid = sorted.filter(node => node[key] < 0.5).length;
  // An outer column can lie entirely on one side of the Y median (e.g. identical
  // axes). In that case use local quantiles to cover all three rows in order.
  const lead = sorted.findIndex(node => node.attention.lead);
  if (key === 'yPosition' && (mid === 0 || mid === n) && lead < 0) {
    const first = Math.floor(n / 3);
    const last = Math.floor(2 * n / 3);
    return [sorted.slice(0, first), sorted.slice(first, last), sorted.slice(last)];
  }
  const edge = (side: ScoredNode[]) => {
    let budget = side.length / 3;
    for (let i = 0; i < side.length; i++) {
      const weight = attentionWeight(side[i].attention.rank);
      if (budget < weight / 2) return side.length - i;
      budget -= weight;
    }
    return 0;
  };
  // Each column must have enough cards for all three rows, even for a short horizon strip.
  const minimum = key === 'xPosition' ? 3 : 1;
  const lo = Math.max(minimum, Math.min(edge(sorted.slice(0, mid).reverse()), lead < 0 ? n : lead, n - 2 * minimum));
  const hi = Math.min(n - minimum, Math.max(n - edge(sorted.slice(mid)), lead + 1, lo + minimum));
  return [sorted.slice(0, lo), sorted.slice(lo, hi), sorted.slice(hi)];
}

/** A skewed joint distribution can crowd one quadrant. Slide the centre column in
 * pulled X order, keeping the lead inside and the two outer columns close to a third. */
function balanceCentre(columns: ScoredNode[][]) {
  const sorted = columns.flat();
  const n = sorted.length;
  const start = columns[0].length;
  const end = start + columns[1].length;
  const lead = sorted.findIndex(node => node.attention.lead);
  let cost = Infinity;
  let best = 0;
  const span = Math.min(16, Math.floor(n / 24));
  for (let shift = -span; shift <= span; shift++) {
    if (start + shift < 3 || end + shift > n - 3 || start + shift > lead || end + shift <= lead) continue;
    const centre = splitAxis(sorted.slice(start + shift, end + shift), 3, 'yPosition')[1];
    const areas = [0, 0, 0, 0];
    for (const node of centre) {
      const index = (node.xPosition < 0.5 ? 0 : 2) + (node.yPosition < 0.5 ? 0 : 1);
      areas[index] += attentionWeight(node.attention.rank);
    }
    const error = areas.reduce((sum, area) => sum + (area - n / 36) ** 2, 0) + shift ** 2 / 4;
    if (error < cost) {
      best = shift;
      cost = error;
    }
  }
  columns[0] = sorted.slice(0, start + best);
  columns[1] = sorted.slice(start + best, end + best);
  columns[2] = sorted.slice(end + best);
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

  const eliminatedSet = req.eliminatedIds?.length ? new Set(req.eliminatedIds) : null;
  let matchedCount = 0;
  const candidates: Omit<ScoredNode, 'attention' | 'xPosition' | 'yPosition'>[] = [];

  for (let i = 0; i < req.items.length; i++) {
    const item = req.items[i];
    if (eliminatedSet?.has(item.id)) continue;
    const ev = evalOut.evaluations[i];
    const matches = matchesFilters(item, req.filters, req.effectiveCostMode) && ev.isFeasible;
    if (matches) matchedCount += 1;
    if (req.searchMode === 'reflow' && !matches) continue;

    const spotBoost = req.searchMode === 'spotlight' ? (matches ? 1.25 : 0.72) : 1;
    const priorityScore = spotBoost === 1
      ? ev.score
      : Number(Math.max(0.45, Math.min(5.2, ev.score * spotBoost)).toFixed(4));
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
  const columns = splitAxis(activePool, cols, 'xPosition');
  if (cols === 3) balanceCentre(columns);

  const tiles: TileChunk[] = [];
  const rectsById: Record<string, LayoutRect> = {};
  const xBreakpoints: AxisBreakpoint[] = [];
  const yRowMin: number[] = Array(rows).fill(Infinity);
  const yRowMax: number[] = Array(rows).fill(-Infinity);

  for (let c = 0; c < cols; c++) {
    const colItems = columns[c];
    const bulk = colItems.filter(node => node.attention.rank > 27);
    if (bulk.length) {
      xBreakpoints.push({
        index: c,
        pixelStart: c * tileWidth,
        pixelEnd: (c + 1) * tileWidth,
        minValue: bulk[0].xValue,
        maxValue: bulk[bulk.length - 1].xValue,
      });
    }

    const rowGroups = splitAxis(colItems, rows, 'yPosition').reverse();
    for (let r = 0; r < rows; r++) {
      const tileNodes = rowGroups[r];
      if (tileNodes.length === 0) continue;

      for (const tn of tileNodes) {
        if (tn.attention.rank <= 27) continue;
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
        density.areaRatio,
        n / (cols * rows),
        c === (cols - 1) / 2,
        r === (rows - 1) / 2,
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
    xBreakpoints,
    yBreakpoints,
    resolvedXAxis: effectiveXAxis,
    yAxis: req.yAxis,
    totalItems: activePool.length,
    leadItemId,
    matchedCount,
    columnarEvalMs: evalOut.durationMs,
    layoutMs: Number((performance.now() - layoutT0).toFixed(3)),
  };
}
