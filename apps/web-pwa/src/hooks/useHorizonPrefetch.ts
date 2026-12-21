import { useEffect, useRef } from 'react';
import {
  buildMicroQuantileTreemap, generateHorizonPrefetchItems, resolveLocationAnchor,
  type HorizonDirection, type LayoutRect, type MosaicItem, type TileChunk, type TreemapLayoutResult,
} from '@oasis/shared';
import { getTripLayer4Services, useLayer4Store, type HaloBounds } from '../state/useLayer4Store';
import { useSpatialStore } from '../state/useSpatialStore';

const HORIZON_THRESHOLD = 0.7;
const MAX_BATCHES_PER_DIR = 3;

function shiftChunkLayout(
  chunk: TreemapLayoutResult, dx: number, dy: number, dir: HorizonDirection, batch: number,
): { tiles: TileChunk[]; rects: Record<string, LayoutRect> } {
  const rects: Record<string, LayoutRect> = {};
  const tiles: TileChunk[] = chunk.tiles.map((t) => {
    const items = t.items.map((r) => {
      const shifted: LayoutRect = { ...r, x: r.x + dx, y: r.y + dy, cellX: r.cellX + dx, cellY: r.cellY + dy };
      rects[shifted.id] = shifted;
      return shifted;
    });
    return { ...t, key: `hz-${dir}-${batch}-${t.key}`, originX: t.originX + dx, originY: t.originY + dy, items };
  });
  return { tiles, rects };
}

/** Expands +80–100 deduplicated outer-horizon items beyond haloBounds while preserving visible card rects. */
export function expandHorizonDirectionForActiveTrip(direction: HorizonDirection): number {
  const sp = useSpatialStore.getState(), l4 = useLayer4Store.getState(), tripId = sp.activeTripId;
  const ctx = l4.getContext(tripId), batchIndex = ctx.haloBounds.batchByDir[direction] ?? 0;
  if (batchIndex >= MAX_BATCHES_PER_DIR) return 0;

  const svc = getTripLayer4Services(tripId);
  for (const existing of sp.items) svc.resolver.ingest(existing, { source: 'catalog' });
  const anchor = resolveLocationAnchor(sp.filters.query || 'Maui, Hawaii');
  const dedupedNew: MosaicItem[] = [];
  for (const item of generateHorizonPrefetchItems({ anchor, direction, batchIndex, count: 88 })) {
    const res = svc.resolver.ingest(item, { source: 'halo_expander' });
    if (!res.merged) dedupedNew.push(res.item);
  }
  if (dedupedNew.length === 0) return 0;

  const base = sp.layout;
  const cur: HaloBounds = {
    minX: Math.min(0, ctx.haloBounds.minX), maxX: Math.max(base.worldWidth, ctx.haloBounds.maxX),
    minY: Math.min(0, ctx.haloBounds.minY), maxY: Math.max(base.worldHeight, ctx.haloBounds.maxY),
    batchByDir: { ...ctx.haloBounds.batchByDir, [direction]: batchIndex + 1 },
  };
  const chunk = buildMicroQuantileTreemap({
    requestId: sp.layoutRequestSeq + 1, items: dedupedNew, xAxis: sp.xAxis, yAxis: sp.yAxis,
    effectiveCostMode: sp.effectiveCostMode, searchMode: sp.searchMode, filters: sp.filters,
    constitution: sp.tripDna.tripConstitution, saliencePolicy: sp.saliencePolicy,
  });

  const dx = direction === 'east' ? cur.maxX + base.gutter : direction === 'west' ? cur.minX - chunk.worldWidth - base.gutter : 0;
  const dy = direction === 'south' ? cur.maxY + base.gutter : direction === 'north' ? cur.minY - chunk.worldHeight - base.gutter : 0;
  const shifted = shiftChunkLayout(chunk, dx, dy, direction, batchIndex);
  const nextBounds: HaloBounds = {
    ...cur, minX: Math.min(cur.minX, dx), maxX: Math.max(cur.maxX, dx + chunk.worldWidth),
    minY: Math.min(cur.minY, dy), maxY: Math.max(cur.maxY, dy + chunk.worldHeight),
  };

  l4.setHaloBounds(nextBounds, dedupedNew.length, tripId);
  useSpatialStore.setState({
    items: [...sp.items, ...dedupedNew],
    layout: { ...base, tiles: [...base.tiles, ...shifted.tiles], rectsById: { ...base.rectsById, ...shifted.rects }, totalItems: base.totalItems + dedupedNew.length },
  });
  return dedupedNew.length;
}

export function useHorizonPrefetch(): void {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const camera = useSpatialStore((s) => s.camera);
  const viewport = useSpatialStore((s) => s.viewport);
  const layout = useSpatialStore((s) => s.layout);
  const haloBounds = useLayer4Store((s) => s.contexts[activeTripId]?.haloBounds);
  const prevCenterRef = useRef<{ x: number; y: number } | null>(null);
  const preservedRef = useRef<TreemapLayoutResult | null>(null);

  useEffect(() => {
    if (preservedRef.current && layout.tiles.length < preservedRef.current.tiles.length) {
      useSpatialStore.setState({ layout: preservedRef.current });
      return;
    }
    const s = Math.max(0.1, camera.scale);
    const vpMinX = -camera.x / s, vpMaxX = (viewport.width - camera.x) / s;
    const vpMinY = -camera.y / s, vpMaxY = (viewport.height - camera.y) / s;
    const cx = (vpMinX + vpMaxX) * 0.5, cy = (vpMinY + vpMaxY) * 0.5;
    const prev = prevCenterRef.current;
    prevCenterRef.current = { x: cx, y: cy };
    if (!prev || layout.totalItems === 0) return;

    const minX = Math.min(0, haloBounds?.minX ?? 0), maxX = Math.max(layout.worldWidth, haloBounds?.maxX ?? layout.worldWidth);
    const minY = Math.min(0, haloBounds?.minY ?? 0), maxY = Math.max(layout.worldHeight, haloBounds?.maxY ?? layout.worldHeight);
    const spanX = Math.max(1, maxX - minX), spanY = Math.max(1, maxY - minY);
    const vx = cx - prev.x, vy = cy - prev.y;

    let dir: HorizonDirection | null = null;
    if (vx > 2 && (vpMaxX - minX) / spanX >= HORIZON_THRESHOLD) dir = 'east';
    else if (vx < -2 && (maxX - vpMinX) / spanX >= HORIZON_THRESHOLD) dir = 'west';
    else if (vy > 2 && (vpMaxY - minY) / spanY >= HORIZON_THRESHOLD) dir = 'south';
    else if (vy < -2 && (maxY - vpMinY) / spanY >= HORIZON_THRESHOLD) dir = 'north';

    if (dir && expandHorizonDirectionForActiveTrip(dir) > 0) preservedRef.current = useSpatialStore.getState().layout;
  }, [activeTripId, camera.scale, camera.x, camera.y, haloBounds, layout, viewport.height, viewport.width]);
}
