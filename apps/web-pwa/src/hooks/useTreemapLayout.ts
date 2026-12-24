import { useEffect, useMemo, useRef } from 'react';
import {
  buildMicroQuantileTreemap,
  type TreemapLayoutResult,
  type TreemapWorkerRequest,
} from '@oasis/shared';
import type {
  TreemapWorkerInbound,
  TreemapWorkerOutbound,
} from '@oasis/shared/spatial/treemap.worker';
import { tripLayoutLruCache } from '../runtime/lruLayoutCache';
import { buildAttentionContext } from '../state/attentionSignals';
import { useAttentionContext } from '../state/mosaicAttention';
import { useSpatialStore, type SpatialStoreState } from '../state/useSpatialStore';
import { isHorizonItem, listHorizonBatches, withHorizon, type LayoutSettings } from './horizonLayout';

export function readLayoutSettings(s: SpatialStoreState): LayoutSettings {
  return {
    xAxis: s.xAxis,
    yAxis: s.yAxis,
    effectiveCostMode: s.effectiveCostMode,
    searchMode: s.searchMode,
    filters: s.filters,
    eliminatedIds: s.eliminatedIds,
    constitution: s.tripDna.tripConstitution,
    saliencePolicy: s.saliencePolicy,
    attention: buildAttentionContext(s),
    density: s.density,
  };
}

/** Publishes a fresh base layout with any already-loaded horizon strips rebuilt around it. */
function publishLayout(base: TreemapLayoutResult): void {
  const s = useSpatialStore.getState();
  const layout = withHorizon(base, listHorizonBatches(s.items), readLayoutSettings(s));
  tripLayoutLruCache.set(s.activeTripId, layout);
  s.setLayout(layout);
}

/**
 * Bridges the active spatial view to the dedicated `Float32Array` columnar Web Worker
 * (`treemap.worker.ts`) with safe `file://` error suppression and LRU layout caching.
 */
export function useTreemapLayout(): void {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const allItems = useSpatialStore((s) => s.items);
  const attention = useAttentionContext();
  const { onlyIds } = attention;
  // Horizon options sit outside the base mosaic, so loading them never reshuffles it. A shortlist is one small mosaic.
  const items = useMemo(() => allItems.filter((i) => !isHorizonItem(i) || onlyIds?.includes(i.id)), [allItems, onlyIds]);
  const xAxis = useSpatialStore((s) => s.xAxis);
  const yAxis = useSpatialStore((s) => s.yAxis);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);
  const searchMode = useSpatialStore((s) => s.searchMode);
  const filters = useSpatialStore((s) => s.filters);
  const eliminatedIds = useSpatialStore((s) => s.eliminatedIds);
  const constitution = useSpatialStore((s) => s.tripDna.tripConstitution);
  const saliencePolicy = useSpatialStore((s) => s.saliencePolicy);
  const density = useSpatialStore((s) => s.density);

  const workerRef = useRef<Worker | null>(null);
  const latestReqIdRef = useRef<number>(1);
  const initializedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    // Skip module Worker over file:// in packaged Electron (falls back cleanly to fast synchronous engine)
    if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
      return;
    }
    try {
      const worker = new Worker(
        new URL('../../../../packages/shared/src/spatial/treemap.worker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = (ev: MessageEvent<TreemapWorkerOutbound>) => {
        const msg = ev.data;
        if (msg.type === 'LAYOUT_RESULT' && msg.result.requestId >= latestReqIdRef.current) {
          publishLayout(msg.result);
        }
      };
      worker.onerror = (ev) => {
        ev.preventDefault();
        workerRef.current = null;
        initializedRef.current = false;
      };
      workerRef.current = worker;
      const initMsg: TreemapWorkerInbound = { type: 'INIT_CATALOG', items: [...items] };
      worker.postMessage(initMsg);
      initializedRef.current = true;
      return () => {
        worker.terminate();
        workerRef.current = null;
        initializedRef.current = false;
      };
    } catch {
      workerRef.current = null;
    }
  }, [items]);

  useEffect(() => {
    const requestId = latestReqIdRef.current + 1;
    latestReqIdRef.current = requestId;

    const req: Omit<TreemapWorkerRequest, 'items'> = {
      requestId,
      xAxis,
      yAxis,
      effectiveCostMode,
      searchMode,
      filters,
      eliminatedIds,
      constitution,
      saliencePolicy,
      attention,
      density,
    };

    if (workerRef.current && initializedRef.current) {
      const msg: TreemapWorkerInbound = { type: 'COMPUTE_LAYOUT', request: req };
      workerRef.current.postMessage(msg);
      return;
    }

    publishLayout(buildMicroQuantileTreemap({ ...req, items }));
  }, [
    activeTripId,
    items,
    xAxis,
    yAxis,
    effectiveCostMode,
    searchMode,
    filters,
    eliminatedIds,
    constitution,
    saliencePolicy,
    attention,
    density,
  ]);
}
