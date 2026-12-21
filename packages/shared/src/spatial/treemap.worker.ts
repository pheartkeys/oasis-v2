import type { MosaicItem, TreemapLayoutResult, TreemapWorkerRequest } from '../types';
import { buildColumnarCatalog, type ColumnarCatalog } from './columnarCatalog';
import { buildMicroQuantileTreemap } from './microQuantileTreemap';

export type TreemapWorkerInbound =
  | { type: 'INIT_CATALOG'; items: MosaicItem[]; curatedPreferredIds?: string[] }
  | { type: 'COMPUTE_LAYOUT'; request: Omit<TreemapWorkerRequest, 'items'> & { items?: MosaicItem[] } };

export type TreemapWorkerOutbound =
  | { type: 'CATALOG_READY'; count: number }
  | { type: 'LAYOUT_RESULT'; result: TreemapLayoutResult };

let cachedItems: MosaicItem[] = [];
let cachedColumnar: ColumnarCatalog | null = null;

export function handleTreemapWorkerMessage(msg: TreemapWorkerInbound): TreemapWorkerOutbound {
  if (msg.type === 'INIT_CATALOG') {
    cachedItems = msg.items;
    cachedColumnar = buildColumnarCatalog(cachedItems, msg.curatedPreferredIds);
    return { type: 'CATALOG_READY', count: cachedItems.length };
  }

  const items = msg.request.items ?? cachedItems;
  if (!cachedColumnar || cachedColumnar.count !== items.length) {
    cachedItems = [...items];
    cachedColumnar = buildColumnarCatalog(cachedItems, msg.request.curatedPreferredIds);
  }

  const result = buildMicroQuantileTreemap(
    { ...msg.request, items },
    cachedColumnar,
  );
  return { type: 'LAYOUT_RESULT', result };
}

const workerScope = globalThis as unknown as {
  postMessage?: (data: TreemapWorkerOutbound) => void;
  addEventListener?: (
    type: 'message',
    listener: (ev: MessageEvent<TreemapWorkerInbound>) => void,
  ) => void;
  document?: unknown;
};

if (
  typeof workerScope.addEventListener === 'function' &&
  typeof workerScope.postMessage === 'function' &&
  typeof workerScope.document === 'undefined'
) {
  workerScope.addEventListener('message', (event: MessageEvent<TreemapWorkerInbound>) => {
    const out = handleTreemapWorkerMessage(event.data);
    workerScope.postMessage!(out);
  });
}
