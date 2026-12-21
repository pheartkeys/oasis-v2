import { useEffect, useRef } from 'react';
import {
  buildMicroQuantileTreemap,
  type TreemapWorkerRequest,
} from '@oasis/shared';
import type {
  TreemapWorkerInbound,
  TreemapWorkerOutbound,
} from '@oasis/shared/spatial/treemap.worker';
import { tripLayoutLruCache } from '../runtime/lruLayoutCache';
import { useSpatialStore } from '../state/useSpatialStore';

/**
 * Bridges the active spatial view to the dedicated `Float32Array` columnar Web Worker
 * (`treemap.worker.ts`) with safe `file://` error suppression and LRU layout caching.
 */
export function useTreemapLayout(): void {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const xAxis = useSpatialStore((s) => s.xAxis);
  const yAxis = useSpatialStore((s) => s.yAxis);
  const effectiveCostMode = useSpatialStore((s) => s.effectiveCostMode);
  const searchMode = useSpatialStore((s) => s.searchMode);
  const filters = useSpatialStore((s) => s.filters);
  const eliminatedIds = useSpatialStore((s) => s.eliminatedIds);
  const constitution = useSpatialStore((s) => s.tripDna.tripConstitution);
  const saliencePolicy = useSpatialStore((s) => s.saliencePolicy);
  const setLayout = useSpatialStore((s) => s.setLayout);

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
          tripLayoutLruCache.set(useSpatialStore.getState().activeTripId, msg.result);
          setLayout(msg.result);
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
  }, [items, setLayout]);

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
    };

    if (workerRef.current && initializedRef.current) {
      const msg: TreemapWorkerInbound = { type: 'COMPUTE_LAYOUT', request: req };
      workerRef.current.postMessage(msg);
      return;
    }

    const syncResult = buildMicroQuantileTreemap({ ...req, items });
    tripLayoutLruCache.set(activeTripId, syncResult);
    setLayout(syncResult);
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
    setLayout,
  ]);
}
