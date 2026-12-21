import type { MosaicItem } from '../types';
import type { ColumnarEvaluation } from './columnarCatalog';

export interface ScoredNode {
  item: MosaicItem;
  evalResult: ColumnarEvaluation;
  xValue: number;
  yValue: number;
  areaWeight: number;
  matchesSearch: boolean;
}

export interface RawCellPlacement {
  node: ScoredNode;
  microCol: number;
  microRow: number;
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
}

/**
 * Spatially-ordered squarified recursive bisection inside a single micro-quantile cell
 * when > 1 item shares a (qx, qy) cell. Preserves 100% area coverage, zero overlap,
 * ~1:1 aspect ratios, and local X (left-to-right) / Y (bottom-to-top) monotonicity.
 */
function orderedSquarifySubCell(
  nodes: ScoredNode[],
  microCol: number,
  microRow: number,
  originX: number,
  originY: number,
  width: number,
  height: number,
  out: RawCellPlacement[],
): void {
  if (nodes.length === 0) return;
  if (nodes.length === 1) {
    out.push({
      node: nodes[0],
      microCol,
      microRow,
      cellX: originX,
      cellY: originY,
      cellWidth: width,
      cellHeight: height,
    });
    return;
  }

  const splitHorizontal = width >= height;
  const ordered = [...nodes].sort((a, b) => {
    if (splitHorizontal) {
      if (a.xValue !== b.xValue) return a.xValue - b.xValue;
      if (b.yValue !== a.yValue) return b.yValue - a.yValue;
    } else {
      if (b.yValue !== a.yValue) return b.yValue - a.yValue;
      if (a.xValue !== b.xValue) return a.xValue - b.xValue;
    }
    return a.item.id.localeCompare(b.item.id);
  });

  const totalW = ordered.reduce((acc, n) => acc + n.areaWeight, 0);
  const halfW = totalW * 0.5;
  let acc = 0;
  let splitIdx = 1;
  let bestDiff = Infinity;

  for (let i = 0; i < ordered.length - 1; i++) {
    acc += ordered[i].areaWeight;
    const diff = Math.abs(acc - halfW);
    if (diff < bestDiff) {
      bestDiff = diff;
      splitIdx = i + 1;
    }
  }

  const firstGroup = ordered.slice(0, splitIdx);
  const secondGroup = ordered.slice(splitIdx);
  const firstWeight = firstGroup.reduce((s, n) => s + n.areaWeight, 0);
  const ratio = firstWeight / Math.max(1e-6, totalW);

  if (splitHorizontal) {
    const firstW = width * ratio;
    orderedSquarifySubCell(firstGroup, microCol, microRow, originX, originY, firstW, height, out);
    orderedSquarifySubCell(secondGroup, microCol, microRow, originX + firstW, originY, width - firstW, height, out);
  } else {
    const firstH = height * ratio;
    orderedSquarifySubCell(firstGroup, microCol, microRow, originX, originY, width, firstH, out);
    orderedSquarifySubCell(secondGroup, microCol, microRow, originX, originY + firstH, width, height - firstH, out);
  }
}

/**
 * Partitions one macro spatial region into up to `6×6` micro-quantile cells
 * (X ascending left-to-right across micro-columns, Y ascending bottom-to-top within
 * each micro-column so top = highest Y, bottom = lowest Y).
 */
export function layoutMacroTileMicroQuantile(
  nodes: ScoredNode[],
  originX: number,
  originY: number,
  tileWidth: number,
  tileHeight: number,
): { placements: RawCellPlacement[]; microCols: number; microRows: number } {
  const m = nodes.length;
  if (m === 0) return { placements: [], microCols: 0, microRows: 0 };

  let microCols: number;
  let microRows: number;
  if (m >= 24) {
    // 3x3 halo tiles (~26-36 items/tile) partition into 6 micro-columns × up to 6 micro-rows
    microCols = 6;
    microRows = 6;
  } else {
    const aspect = tileWidth / Math.max(1, tileHeight);
    microCols = Math.min(6, Math.max(1, Math.round(Math.sqrt(m * aspect))));
    microRows = Math.min(6, Math.max(1, Math.ceil(m / microCols)));
    while (microCols * microRows > m && (microCols > 1 || microRows > 1)) {
      if (microCols >= microRows && microCols > 1) microCols -= 1;
      else if (microRows > 1) microRows -= 1;
    }
  }

  const sortedByX = [...nodes].sort((a, b) => {
    if (a.xValue !== b.xValue) return a.xValue - b.xValue;
    if (b.yValue !== a.yValue) return b.yValue - a.yValue;
    return a.item.id.localeCompare(b.item.id);
  });

  const colBuckets: ScoredNode[][] = [];
  const colWeights: number[] = [];
  let totalTileWeight = 0;

  for (let qx = 0; qx < microCols; qx++) {
    const start = Math.floor((qx * m) / microCols);
    const end = Math.floor(((qx + 1) * m) / microCols);
    const slice = sortedByX.slice(start, end);
    if (slice.length === 0) continue;
    const wSum = slice.reduce((acc, n) => acc + n.areaWeight, 0);
    colBuckets.push(slice);
    colWeights.push(wSum);
    totalTileWeight += wSum;
  }

  const placements: RawCellPlacement[] = [];
  let cursorX = originX;
  let maxActiveRows = 0;
  const activeCols = colBuckets.length;

  for (let qx = 0; qx < activeCols; qx++) {
    const isLastCol = qx === activeCols - 1;
    const colW = isLastCol
      ? originX + tileWidth - cursorX
      : (colWeights[qx] / Math.max(1e-6, totalTileWeight)) * tileWidth;

    const sortedByY = [...colBuckets[qx]].sort((a, b) => {
      if (b.yValue !== a.yValue) return b.yValue - a.yValue;
      if (a.xValue !== b.xValue) return a.xValue - b.xValue;
      return a.item.id.localeCompare(b.item.id);
    });

    const rowsInCol = Math.min(microRows, sortedByY.length);
    if (rowsInCol > maxActiveRows) maxActiveRows = rowsInCol;

    const cellBuckets: ScoredNode[][] = [];
    const cellWeights: number[] = [];
    let colWeightSum = 0;

    for (let qy = 0; qy < rowsInCol; qy++) {
      const rStart = Math.floor((qy * sortedByY.length) / rowsInCol);
      const rEnd = Math.floor(((qy + 1) * sortedByY.length) / rowsInCol);
      const cellNodes = sortedByY.slice(rStart, rEnd);
      if (cellNodes.length === 0) continue;
      const cw = cellNodes.reduce((acc, n) => acc + n.areaWeight, 0);
      cellBuckets.push(cellNodes);
      cellWeights.push(cw);
      colWeightSum += cw;
    }

    let cursorY = originY;
    const activeRows = cellBuckets.length;
    for (let qy = 0; qy < activeRows; qy++) {
      const isLastRow = qy === activeRows - 1;
      const cellH = isLastRow
        ? originY + tileHeight - cursorY
        : (cellWeights[qy] / Math.max(1e-6, colWeightSum)) * tileHeight;

      orderedSquarifySubCell(cellBuckets[qy], qx, qy, cursorX, cursorY, colW, cellH, placements);
      cursorY += cellH;
    }
    cursorX += colW;
  }

  return { placements, microCols: activeCols, microRows: maxActiveRows };
}
