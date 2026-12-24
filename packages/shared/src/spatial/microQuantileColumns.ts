import { attentionWeight, layoutMacroTileMicroQuantile, type ScoredNode } from './microQuantileCell';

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

type Column = ReturnType<typeof layoutMacroTileMicroQuantile>[];

/** Move row boundaries toward equal shares of the column's attention weight.
 * Only the cut indices change. The middle row always includes the lead. */
function localRows(rows: ScoredNode[][], step: number) {
  if (rows.length === 1 || step === 0) return rows;
  const sorted = rows.flatMap(row => [...row].reverse());
  const n = sorted.length;
  const lead = sorted.findIndex(node => node.attention.lead);
  const total = sorted.reduce((sum, node) => sum + attentionWeight(node.attention.rank), 0);
  function boundary(start: number, target: number) {
    let weight = 0;
    for (let i = 0; i < n; i++) {
      const next = attentionWeight(sorted[i].attention.rank);
      if (weight + next / 2 >= target) return Math.round(start + (i - start) * step);
      weight += next;
    }
    return n;
  }
  const lo = Math.max(1, Math.min(boundary(rows[0].length, total / 3), lead < 0 ? n : lead, n - 2));
  const hi = Math.min(n - 1, Math.max(boundary(n - rows[2].length, 2 * total / 3), lead + 1, lo + 1));
  return [sorted.slice(0, lo), sorted.slice(lo, hi), sorted.slice(hi)];
}

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2;
}

function assessLayout(columns: Column[], gutter: number) {
  const misses = new Set<number>();
  let excess = 0;
  const cells: number[] = [];
  const visible: number[] = [];
  const columnByRank: number[] = [];
  columns.forEach((column, c) => {
    for (const tile of column) {
      for (const { node, cellWidth: w, cellHeight: h } of tile.placements) {
        const i = node.attention.rank - 1;
        cells[i] = w * h;
        visible[i] = Math.max(4, w - gutter) * Math.max(4, h - gutter);
        columnByRank[i] = c;
        if (i === 0 && columns.length === 3 && (c !== 1 || tile !== column[1])) misses.add(c);
      }
    }
  });
  for (const areas of [cells, visible]) {
    const mid = median([...areas]);
    for (let i = 0; i < areas.length; i++) {
      excess = Math.max(excess, areas[i] / areas[0] - 1);
      if (areas[i] > areas[0] || (areas.length >= 81 && i < 9 && areas[i] < mid * (i === 0 ? 2.5 : 1.4))) {
        misses.add(columnByRank[i]);
      }
    }
  }
  return { misses, excess };
}

export function layoutColumns(
  nodes: ScoredNode[], count: number, width: number, height: number, areaRatio: number, gutter: number,
): Column[] {
  const columns = splitAxis(nodes, count, 'xPosition');
  if (count === 3) balanceCentre(columns);
  const rows = columns.map(column => splitAxis(column, count, 'yPosition').reverse());
  const middle = (count - 1) / 2;
  function cut(c: number, rowStep: number, cellStep: number, groups = rows[c]) {
    return localRows(groups, rowStep).map((tile, r) => layoutMacroTileMicroQuantile(
      tile, c * width, r * height, width, height, areaRatio, nodes.length / (count * count),
      c === middle, r === middle, cellStep,
    ));
  }

  const initial = columns.map((_, c) => cut(c, 0, 0));
  const assessment = assessLayout(initial, gutter);
  if (!assessment.misses.size) return initial;

  const mx = median(nodes.map(node => node.xValue));
  const my = median(nodes.map(node => node.yValue));
  function crossings(column: Column) {
    let wrong = 0;
    for (const tile of column) {
      for (const p of tile.placements) {
        const x = p.cellX + p.cellWidth / 2 - count * width / 2;
        const y = count * height / 2 - p.cellY - p.cellHeight / 2;
        if (x * (p.node.xValue - mx) < -1e-6 || y * (p.node.yValue - my) < -1e-6) wrong++;
      }
    }
    return wrong;
  }

  // Only recut a failing column. A changed median can expose a new miss
  // elsewhere, so check both size rules again after each step. At most three
  // columns branch, and each alternative is cut just once.
  const steps = [[0, 0.5], [0, 1], [0.25, 1], [0.5, 1], [0.75, 1], [1, 1]];
  const alternatives: Column[][] = columns.map(() => []);
  let best = initial;
  let fewest = Infinity;
  let leastExcess = assessment.excess;
  function search(layout: Column[], { misses: failing, excess }: ReturnType<typeof assessLayout>) {
    if (fewest === Infinity && excess < leastExcess) {
      best = layout;
      leastExcess = excess;
    }
    if (!failing.size) {
      const wrong = layout.reduce((sum, col) => sum + crossings(col), 0);
      if (wrong < fewest) {
        fewest = wrong;
        best = layout;
      }
      return;
    }
    const c = [...failing].find(i => layout[i] === initial[i]);
    if (c === undefined) return;
    for (const [i, [rowStep, cellStep]] of steps.entries()) {
      const trial = [...layout];
      trial[c] = alternatives[c][i] ??= cut(c, rowStep, cellStep);
      if (crossings(trial[c]) >= fewest) continue;
      search(trial, assessLayout(trial, gutter));
      if (fewest === 0) return;
    }
  }
  search(initial, assessment);
  // A sparse column can defeat every row cut. Give the heavier centre cards
  // a slightly smaller share of the count and slide both cuts in X order.
  if (fewest === Infinity && count === 3) {
    const sorted = columns.flat();
    const lead = sorted.findIndex(node => node.attention.lead);
    for (const shift of [0, -0.05, 0.05, -0.1, 0.1]) {
      const lo = Math.round(nodes.length * (0.35 + shift));
      const hi = Math.round(nodes.length * (0.65 + shift));
      if (lo < 3 || hi - lo < 3 || sorted.length - hi < 3 || lead < lo || lead >= hi) continue;
      const trial = [sorted.slice(0, lo), sorted.slice(lo, hi), sorted.slice(hi)].map((slice, c) =>
        cut(c, 1, 1, splitAxis(slice, count, 'yPosition').reverse()),
      );
      if (trial[1][1].placements.some(p => p.node.attention.lead)) search(trial, assessLayout(trial, gutter));
    }
  }
  return best;
}
