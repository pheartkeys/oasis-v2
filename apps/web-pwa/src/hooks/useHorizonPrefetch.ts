import { useEffect, useRef } from 'react';
import {
  DEFAULT_TILE_WIDTH, generateHorizonPrefetchItems, resolveLocationAnchor, type HorizonDirection, type MosaicItem,
} from '@oasis/shared';
import { getTripLayer4Services, useLayer4Store } from '../state/useLayer4Store';
import { useSpatialStore } from '../state/useSpatialStore';
import { getWorldBounds, listHorizonBatches, withHorizon } from './horizonLayout';
import { readLayoutSettings } from './useTreemapLayout';

const HORIZON_THRESHOLD = 0.7;
const MAX_BATCHES_PER_DIR = 3;

/** Adds the next 80–100 deduplicated options beyond one edge without moving any card already on screen. */
export function expandHorizonDirectionForActiveTrip(direction: HorizonDirection): number {
  const sp = useSpatialStore.getState(), l4 = useLayer4Store.getState(), tripId = sp.activeTripId;
  const { batchByDir } = l4.getContext(tripId).haloBounds;
  const index = Math.max(batchByDir[direction] ?? 0, listHorizonBatches(sp.items).filter((b) => b.direction === direction).length);
  const settings = readLayoutSettings(sp);
  // While only the shortlist shows, new options would load unseen.
  if (index >= MAX_BATCHES_PER_DIR || settings.attention?.onlyIds) return 0;

  const svc = getTripLayer4Services(tripId);
  for (const existing of sp.items) svc.resolver.ingest(existing, { source: 'catalog' });
  const known = new Set(sp.items.map((i) => i.id));
  const items: MosaicItem[] = [];
  const anchor = resolveLocationAnchor(sp.filters.query || 'Maui, Hawaii');
  for (const item of generateHorizonPrefetchItems({ anchor, direction, batchIndex: index, count: 88 })) {
    const res = svc.resolver.ingest(item, { source: 'halo_expander' });
    if (!res.merged && !known.has(res.item.id)) items.push(res.item);
  }

  const layout = withHorizon(sp.layout, [{ direction, index, items }], settings);
  l4.setHaloBounds({ ...getWorldBounds(layout), batchByDir: { ...batchByDir, [direction]: index + 1 } }, items.length, tripId);
  if (items.length > 0) useSpatialStore.setState({ items: [...sp.items, ...items], layout });
  return items.length;
}

/** Loads more options before the reader reaches an edge, so panning doesn't run into blank space. */
export function useHorizonPrefetch(): void {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const camera = useSpatialStore((s) => s.camera);
  const viewport = useSpatialStore((s) => s.viewport);
  const layout = useSpatialStore((s) => s.layout);
  const prevRef = useRef<{ tripId: string; x: number; y: number } | null>(null);

  useEffect(() => {
    const s = Math.max(0.1, camera.scale);
    const vpMinX = -camera.x / s, vpMaxX = (viewport.width - camera.x) / s;
    const vpMinY = -camera.y / s, vpMaxY = (viewport.height - camera.y) / s;
    const cx = (vpMinX + vpMaxX) * 0.5, cy = (vpMinY + vpMaxY) * 0.5;
    const prev = prevRef.current;
    prevRef.current = { tripId: activeTripId, x: cx, y: cy };
    if (!prev || prev.tripId !== activeTripId || layout.totalItems === 0) return;

    const { minX, maxX, minY, maxY } = getWorldBounds(layout);
    const spanX = Math.max(1, maxX - minX), spanY = Math.max(1, maxY - minY);
    const vx = cx - prev.x, vy = cy - prev.y;

    // Zoomed out or on a very large screen: fill any edge already in view. A narrowed-down search is left as is.
    const fullMosaic = layout.tileWidth >= DEFAULT_TILE_WIDTH;
    let dir: HorizonDirection | null = null;
    if (fullMosaic && vpMaxX > maxX + 1) dir = 'east';
    else if (fullMosaic && vpMinX < minX - 1) dir = 'west';
    else if (fullMosaic && vpMaxY > maxY + 1) dir = 'south';
    else if (fullMosaic && vpMinY < minY - 1) dir = 'north';
    else if (vx > 2 && (vpMaxX - minX) / spanX >= HORIZON_THRESHOLD) dir = 'east';
    else if (vx < -2 && (maxX - vpMinX) / spanX >= HORIZON_THRESHOLD) dir = 'west';
    else if (vy > 2 && (vpMaxY - minY) / spanY >= HORIZON_THRESHOLD) dir = 'south';
    else if (vy < -2 && (maxY - vpMinY) / spanY >= HORIZON_THRESHOLD) dir = 'north';
    if (dir) expandHorizonDirectionForActiveTrip(dir);
  }, [activeTripId, camera.scale, camera.x, camera.y, layout, viewport.height, viewport.width]);
}
