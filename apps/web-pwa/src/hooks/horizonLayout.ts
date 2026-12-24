import {
  buildMicroQuantileTreemap,
  type CardAttention, type HorizonDirection, type LayoutRect, type MosaicItem, type TileChunk, type TreemapLayoutResult, type TreemapWorkerRequest,
} from '@oasis/shared';

export type LayoutSettings = Omit<TreemapWorkerRequest, 'items' | 'requestId'>;
export interface WorldBounds { minX: number; maxX: number; minY: number; maxY: number }
export interface HorizonBatch { direction: HorizonDirection; index: number; items: MosaicItem[] }

const HORIZON_ID = /^horizon-(north|south|east|west)-(\d+)-/;

export const isHorizonItem = (item: MosaicItem): boolean => HORIZON_ID.test(item.id);

/** Horizon batches in load order, read back from the item ids so there is no second copy to keep in sync. */
export function listHorizonBatches(items: readonly MosaicItem[]): HorizonBatch[] {
  const batches = new Map<string, HorizonBatch>();
  for (const item of items) {
    const match = HORIZON_ID.exec(item.id);
    if (!match) continue;
    const batch = batches.get(match[0]) ?? { direction: match[1] as HorizonDirection, index: Number(match[2]), items: [] };
    batch.items.push(item);
    batches.set(match[0], batch);
  }
  return [...batches.values()];
}

export function getWorldBounds(layout: TreemapLayoutResult): WorldBounds {
  const bounds: WorldBounds = { minX: 0, maxX: layout.worldWidth, minY: 0, maxY: layout.worldHeight };
  for (const t of layout.tiles) {
    bounds.minX = Math.min(bounds.minX, t.originX);
    bounds.minY = Math.min(bounds.minY, t.originY);
    bounds.maxX = Math.max(bounds.maxX, t.originX + t.width);
    bounds.maxY = Math.max(bounds.maxY, t.originY + t.height);
  }
  return bounds;
}

const sizeOf = (r: LayoutRect) => r.width * r.height;

/**
 * Adds one batch as a strip along a whole edge of the world. The world stays a full rectangle with no
 * empty corners, new cards match the density of existing ones, and nothing already placed moves.
 * They come after every card already there, and none is larger than the lead.
 */
function addHorizonStrip(layout: TreemapLayoutResult, batch: HorizonBatch, settings: LayoutSettings): TreemapLayoutResult {
  const items = batch.items.filter((i) => !layout.rectsById[i.id]);
  const { totalItems: count } = buildMicroQuantileTreemap({ ...settings, requestId: layout.requestId, items });
  if (count < 9 || layout.totalItems === 0) return layout;

  const b = getWorldBounds(layout);
  const width = b.maxX - b.minX, height = b.maxY - b.minY;
  const sideways = batch.direction === 'east' || batch.direction === 'west';
  const build = (area: number) => {
    const stripW = sideways ? area / height : width;
    const stripH = sideways ? height : area / width;
    const strip = buildMicroQuantileTreemap({
      ...settings, requestId: layout.requestId, items, gutter: layout.gutter, tileWidth: stripW / 3, tileHeight: stripH / 3,
    });
    return { area, stripW, stripH, strip, largest: Math.max(...Object.values(strip.rectsById).map(sizeOf)) };
  };
  // A strip has a top card of its own. If that outgrows the lead, a thinner strip shrinks it.
  const limit = sizeOf(layout.rectsById[layout.leadItemId!]);
  let next = build((count * width * height) / layout.totalItems);
  while (next.largest > limit) next = build(next.area * 0.95 * (limit / next.largest));
  const { stripW, stripH, strip } = next;
  const dx = batch.direction === 'east' ? b.maxX : batch.direction === 'west' ? b.minX - stripW : b.minX;
  const dy = batch.direction === 'south' ? b.maxY : batch.direction === 'north' ? b.minY - stripH : b.minY;

  const rectsById: Record<string, LayoutRect> = { ...layout.rectsById };
  const tiles: TileChunk[] = strip.tiles.map((t) => ({
    ...t,
    key: `hz-${batch.direction}-${batch.index}-${t.key}`,
    originX: t.originX + dx,
    originY: t.originY + dy,
    items: t.items.map((r) => {
      const own = r.attention!;
      const attention: CardAttention = {
        ...own, rank: own.rank + layout.totalItems, lead: false, actions: ['shortlist', 'compare', 'dismiss'],
      };
      const moved = { ...r, attention, x: r.x + dx, y: r.y + dy, cellX: r.cellX + dx, cellY: r.cellY + dy };
      rectsById[moved.id] = moved;
      return moved;
    }),
  }));
  return { ...layout, tiles: [...layout.tiles, ...tiles], rectsById, totalItems: layout.totalItems + count };
}

/** Rebuilds every loaded horizon strip around a fresh base layout. */
export function withHorizon(
  base: TreemapLayoutResult, batches: readonly HorizonBatch[], settings: LayoutSettings,
): TreemapLayoutResult {
  return batches.reduce((layout, batch) => addHorizonStrip(layout, batch, settings), base);
}
