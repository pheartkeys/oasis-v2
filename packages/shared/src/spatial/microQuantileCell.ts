import type { CardAttention } from '../intelligence/attentionTypes';
import type { MosaicItem } from '../types';
import type { ColumnarEvaluation } from './columnarCatalog';

export interface ScoredNode {
  item: MosaicItem;
  evalResult: ColumnarEvaluation;
  attention: CardAttention;
  xPosition: number;
  yPosition: number;
  xValue: number;
  yValue: number;
  priorityScore: number;
  matchesSearch: boolean;
}

export interface RawCellPlacement {
  node: ScoredNode;
  /** Quadrant column: 0 = lower X half, 1 = upper X half. */
  microCol: number;
  /** Quadrant row: 0 = higher Y half (top), 1 = lower Y half (bottom). */
  microRow: number;
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
}

interface CutNode {
  node: ScoredNode;
  weight: number;
  /** Position in the tile's X order (left to right) and Y order (top to bottom). */
  xRank: number;
  yRank: number;
}

type Cell = [cut: CutNode, x: number, y: number, w: number, h: number];

const LAYOUT_TRIES = 80;
/** A 3:2 photo with its caption underneath is roughly this wide for its height. */
const IDEAL_CARD_ASPECT = 1.15;

/** Biggest:smallest card area. Near-tied tiles are flattened so size never overstates a small lead. */
export function resolveAreaWeights(scores: readonly number[], areaRatio: number): number[] {
  const n = scores.length;
  if (n === 0) return [];
  const max = Math.max(...scores);
  const ratio = max - Math.min(...scores) < max * 0.1 ? Math.min(2, areaRatio) : areaRatio;
  const order = scores.map((_, i) => i).sort((a, b) => scores[a] - scores[b] || a - b);
  const weights = new Array<number>(n);
  order.forEach((index, rank) => {
    weights[index] = Math.pow(ratio, n === 1 ? 1 : rank / (n - 1));
  });
  return weights;
}

/** Deterministic PRNG (mulberry32): the same cards always produce the same layout. */
function seededRandom(seed: number): () => number {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shapeCost(w: number, h: number): number {
  const q = w / Math.max(1, h);
  const awkward = q > 2.2 ? (q - 2.2) * 1.5 : q < 0.5 ? (0.5 / q - 1) * 1.5 : 0;
  const photoCrop = 1 - Math.min(IDEAL_CARD_ASPECT / q, q / IDEAL_CARD_ASPECT);
  // Under about 96px by 80px, a name and a price no longer fit.
  return awkward + 1.4 * photoCrop + 8 * Math.max(0, 1 - Math.min(w / 96, h / 80));
}

const sumWeights = (group: readonly CutNode[]) => group.reduce((sum, c) => sum + c.weight, 0);
const byX = (a: CutNode, b: CutNode) => a.xRank - b.xRank;
const byY = (a: CutNode, b: CutNode) => a.yRank - b.yRank;

/** Recursively cuts a region along X or Y order, giving each side its exact share of the area. */
function cutTree(
  group: CutNode[], x: number, y: number, w: number, h: number, out: Cell[], random: () => number,
): number {
  if (group.length === 1) {
    out.push([group[0], x, y, w, h]);
    return shapeCost(w, h);
  }
  const q = w / Math.max(1, h);
  const vertical = random() < (q * q) / (1 + q * q);
  const sorted = [...group].sort(vertical ? byX : byY);
  const n = sorted.length;
  const lo = Math.max(1, Math.round(n * 0.3));
  const hi = Math.max(lo, Math.min(n - 1, Math.round(n * 0.7)));
  const k = lo + Math.floor(random() * (hi - lo + 1));
  const first = sorted.slice(0, k);
  const second = sorted.slice(k);
  const share = sumWeights(first) / sumWeights(sorted);
  return vertical
    ? cutTree(first, x, y, w * share, h, out, random) + cutTree(second, x + w * share, y, w * (1 - share), h, out, random)
    : cutTree(first, x, y, w, h * share, out, random) + cutTree(second, x, y + h * share, w, h * (1 - share), out, random);
}

function bestCut(group: CutNode[], x: number, y: number, w: number, h: number, random: () => number): Cell[] {
  let bestCost = Infinity;
  let best: Cell[] = [];
  for (let i = 0; i < LAYOUT_TRIES; i++) {
    const cells: Cell[] = [];
    const cost = cutTree(group, x, y, w, h, cells, random);
    if (cost < bestCost) {
      bestCost = cost;
      best = cells;
    }
  }
  return best;
}

/** Area in units of an average card. Keep room for low ranks even in a crowded quadrant. */
export function attentionWeight(rank: number): number {
  return rank === 1 ? 3 : rank <= 9 ? 1.6 : 1;
}

function fitWeights(group: CutNode[], area: number) {
  let featured = 0;
  let other = 0;
  let highest = 0;
  let count = 0;
  for (const cut of group) {
    const { rank } = cut.node.attention;
    if (rank <= 9) {
      cut.weight = attentionWeight(rank);
      featured += cut.weight;
    } else {
      other += cut.weight;
      highest = Math.max(highest, cut.weight);
      count++;
    }
  }
  if (!count) return;
  const floor = 0.46;
  const extra = Math.max(0, area - featured - floor * count);
  // Spread surplus across ordinary cards if a sparse region would give one
  // more area than the lead. If even the mean is too big the column needs a new cut.
  const mean = floor + extra / count;
  const peak = floor + extra * highest / other;
  const cap = attentionWeight(1) * 0.95;
  const spread = peak > cap && peak > mean ? Math.max(0, (cap - mean) / (peak - mean)) : 1;
  for (const cut of group) {
    if (cut.node.attention.rank <= 9) continue;
    const weight = floor + extra * cut.weight / other;
    cut.weight = weight + (mean - weight) * (1 - spread);
  }
}

/**
 * Lays out one macro tile with axis cuts: split in half by X, split each half by Y, then cut every
 * quadrant along X or Y order. Keeps X ascending left to right and Y ascending bottom to top,
 * covers 100% of the tile with no overlap, and sizes cards by their rank within the tile.
 */
export function layoutMacroTileMicroQuantile(
  nodes: ScoredNode[],
  originX: number,
  originY: number,
  tileWidth: number,
  tileHeight: number,
  areaRatio: number,
  averageCount: number,
  centreColumn: boolean,
  centreRow: boolean,
  local: number,
): { placements: RawCellPlacement[]; microCols: number; microRows: number } {
  const placements: RawCellPlacement[] = [];
  if (nodes.length === 0) return { placements, microCols: 0, microRows: 0 };

  const weights = resolveAreaWeights(nodes.map(n => 1 / n.attention.rank), areaRatio);
  const cuts: CutNode[] = nodes.map((node, i) => ({ node, weight: weights[i], xRank: 0, yRank: 0 }));
  const byId = (a: CutNode, b: CutNode) => a.node.item.id.localeCompare(b.node.item.id);
  [...cuts]
    .sort((a, b) => a.node.yPosition - b.node.yPosition || a.node.xPosition - b.node.xPosition || byId(a, b))
    .reverse()
    .forEach((c, i) => { c.yRank = i; });
  cuts.sort((a, b) => a.node.xPosition - b.node.xPosition || b.node.yPosition - a.node.yPosition || byId(a, b));
  cuts.forEach((c, i) => { c.xRank = i; });

  const random = seededRandom(Math.imul(Math.round(originX) + 7, 73856093) ^ Math.imul(Math.round(originY) + 13, 19349663));
  fitWeights(cuts, averageCount);
  const tileWeight = sumWeights(cuts);
  // Reserve a narrow margin for the largest cards at the intersection of the axes.
  const slack = centreColumn && centreRow ? Math.min(0.035, 0.2 / Math.sqrt(averageCount)) : 0;
  // Relax the centre cut toward the local weights without reordering any cards.
  const split = (part: number, total: number, centre: boolean) => {
    // One small card alone on its side of a short list still gets a readable strip.
    const share = Math.min(0.85, Math.max(0.15, part / total));
    if (!centre) return share;
    const global = Math.min(0.5 + slack, Math.max(0.5 - slack, share));
    return global + local * (share - global);
  };
  const mid = centreColumn ? cuts.filter(c => c.node.xPosition < 0.5).length : cuts.length >> 1;
  const halves = [cuts.slice(0, mid), cuts.slice(mid)].filter((g) => g.length > 0);
  let microRows = 1;
  let x = originX;

  halves.forEach((half, col) => {
    const halfWeight = sumWeights(half);
    const share = split(halfWeight, tileWeight, centreColumn);
    const w = col === halves.length - 1 ? originX + tileWidth - x : tileWidth * share;
    const halfArea = averageCount * w / tileWidth;
    if (centreColumn && local < 1) fitWeights(half, halfArea);
    const fittedWeight = centreColumn ? sumWeights(half) : halfWeight;
    half.sort(byY);
    const midY = centreRow ? half.filter(c => c.node.yPosition > 0.5).length : half.length >> 1;
    const quads = [half.slice(0, midY), half.slice(midY)].filter((g) => g.length > 0);
    microRows = Math.max(microRows, quads.length);
    let y = originY;
    quads.forEach((quad, row) => {
      const fraction = split(sumWeights(quad), fittedWeight, centreRow);
      const h = row === quads.length - 1 ? originY + tileHeight - y : tileHeight * fraction;

      if (centreRow && local < 1) fitWeights(quad, halfArea * h / tileHeight);
      for (const [cut, cellX, cellY, cellWidth, cellHeight] of bestCut(quad, x, y, w, h, random)) {
        placements.push({ node: cut.node, microCol: col, microRow: row, cellX, cellY, cellWidth, cellHeight });
      }
      y += h;
    });
    x += w;
  });

  return { placements, microCols: halves.length, microRows };
}
