import type {
  CrdtActor,
  CrdtDocScope,
  LocalLanguageTaxiCardData,
  MultiDocTripRoom,
  MultilingualAllergyCardData,
  OfflineMapRegionPack,
} from '@oasis/shared';

export interface QueuedCrdtMutation {
  id: string;
  tripId: string;
  docScope: Exclude<CrdtDocScope, 'local_enclave'>;
  docId: string;
  pairPeers?: [string, string];
  updateBase64: string;
  createdAt: number;
}

export interface OfflineTripPassSnapshot {
  tripId: string;
  title: string;
  qrPassCode: string;
  localTaxiAddress: string;
  cachedAt: number;
  segmentsSummary: Array<{ id: string; title: string; checkIn: string; checkOut: string }>;
}

export interface OfflineOnTripBundle {
  tripId: string;
  cachedAt: number;
  qrPasses: Array<{ segmentId: string; title: string; qrCode: string; svgMarkup: string }>;
  taxiCards: Array<{ segmentId: string; card: LocalLanguageTaxiCardData }>;
  allergyCard: MultilingualAllergyCardData | null;
  vectorRouteCoords: Array<{ segmentId: string; title: string; lat: number; lng: number }>;
}

const DB_NAME = 'oasis-v2-mobile-vault';
const DB_VERSION = 3;
const STORE_MUTATIONS = 'queued_crdt_mutations';
const STORE_PASSES = 'offline_trip_passes';
const STORE_ONTRIP_BUNDLES = 'ontrip_offline_bundles';
const STORE_MAP_REGIONS = 'offline_map_regions';

function decodeBase64Bytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Canonical Offline-First Mobile Vault backed by IndexedDB in browsers
 * with seamless in-memory persistence in Node/Vitest environments.
 */
export class OfflineMobileVault {
  private readonly namespace: string;
  private memMutations = new Map<string, QueuedCrdtMutation>();
  private memPasses = new Map<string, OfflineTripPassSnapshot>();
  private memBundles = new Map<string, OfflineOnTripBundle>();
  private memMapRegions = new Map<string, OfflineMapRegionPack>();

  constructor(namespace = 'default') {
    this.namespace = namespace;
  }

  private hasIndexedDb(): boolean {
    return typeof indexedDB !== 'undefined' && this.namespace === 'default';
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (!this.hasIndexedDb()) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_MUTATIONS)) db.createObjectStore(STORE_MUTATIONS, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORE_PASSES)) db.createObjectStore(STORE_PASSES, { keyPath: 'tripId' });
          if (!db.objectStoreNames.contains(STORE_ONTRIP_BUNDLES)) db.createObjectStore(STORE_ONTRIP_BUNDLES, { keyPath: 'tripId' });
          if (!db.objectStoreNames.contains(STORE_MAP_REGIONS)) db.createObjectStore(STORE_MAP_REGIONS, { keyPath: 'tripId' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async enqueueMutation(
    input: Omit<QueuedCrdtMutation, 'id' | 'createdAt'>,
  ): Promise<QueuedCrdtMutation> {
    const entry: QueuedCrdtMutation = {
      ...input,
      id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
    };
    this.memMutations.set(entry.id, entry);

    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_MUTATIONS, 'readwrite');
        tx.objectStore(STORE_MUTATIONS).put(entry);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      });
    }
    return entry;
  }

  public async listQueuedMutations(tripId?: string): Promise<QueuedCrdtMutation[]> {
    const db = await this.openDb();
    let all: QueuedCrdtMutation[] = Array.from(this.memMutations.values());
    if (db) {
      all = await new Promise<QueuedCrdtMutation[]>((resolve) => {
        const tx = db.transaction(STORE_MUTATIONS, 'readonly');
        const req = tx.objectStore(STORE_MUTATIONS).getAll();
        req.onsuccess = () => { db.close(); resolve((req.result as QueuedCrdtMutation[]) ?? []); };
        req.onerror = () => { db.close(); resolve(Array.from(this.memMutations.values())); };
      });
    }
    const filtered = tripId ? all.filter((m) => m.tripId === tripId) : all;
    return filtered.sort((a, b) => a.createdAt - b.createdAt);
  }

  public async clearQueuedMutations(ids: readonly string[]): Promise<void> {
    for (const id of ids) this.memMutations.delete(id);
    const db = await this.openDb();
    if (db && ids.length > 0) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_MUTATIONS, 'readwrite');
        const store = tx.objectStore(STORE_MUTATIONS);
        for (const id of ids) store.delete(id);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      });
    }
  }

  public async saveTripPassSnapshot(snapshot: OfflineTripPassSnapshot): Promise<void> {
    this.memPasses.set(snapshot.tripId, snapshot);
    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_PASSES, 'readwrite');
        tx.objectStore(STORE_PASSES).put(snapshot);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      });
    }
  }

  public async getTripPassSnapshot(tripId: string): Promise<OfflineTripPassSnapshot | null> {
    const db = await this.openDb();
    if (!db) return this.memPasses.get(tripId) ?? null;
    return new Promise<OfflineTripPassSnapshot | null>((resolve) => {
      const tx = db.transaction(STORE_PASSES, 'readonly');
      const req = tx.objectStore(STORE_PASSES).get(tripId);
      req.onsuccess = () => { db.close(); resolve((req.result as OfflineTripPassSnapshot | undefined) ?? this.memPasses.get(tripId) ?? null); };
      req.onerror = () => { db.close(); resolve(this.memPasses.get(tripId) ?? null); };
    });
  }

  public async cacheOnTripBundle(bundle: OfflineOnTripBundle): Promise<void> {
    this.memBundles.set(bundle.tripId, bundle);
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_ONTRIP_BUNDLES, 'readwrite');
      tx.objectStore(STORE_ONTRIP_BUNDLES).put(bundle);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    });
  }

  public async getOnTripBundle(tripId: string): Promise<OfflineOnTripBundle | null> {
    const db = await this.openDb();
    if (!db) return this.memBundles.get(tripId) ?? null;
    return new Promise<OfflineOnTripBundle | null>((resolve) => {
      const tx = db.transaction(STORE_ONTRIP_BUNDLES, 'readonly');
      const req = tx.objectStore(STORE_ONTRIP_BUNDLES).get(tripId);
      req.onsuccess = () => { db.close(); resolve((req.result as OfflineOnTripBundle | undefined) ?? this.memBundles.get(tripId) ?? null); };
      req.onerror = () => { db.close(); resolve(this.memBundles.get(tripId) ?? null); };
    });
  }

  public async reconcileOfflineCrdtQueue(
    room: MultiDocTripRoom,
    actor: CrdtActor,
    tripId: string,
  ): Promise<{ appliedCount: number; remainingCount: number }> {
    const queued = await this.listQueuedMutations(tripId);
    if (queued.length === 0) return { appliedCount: 0, remainingCount: 0 };

    const appliedIds: string[] = [];
    for (const item of queued) {
      try {
        const update = decodeBase64Bytes(item.updateBase64);
        room.applyScopedUpdate(item.docScope, update, actor, item.pairPeers, 'remote');
        appliedIds.push(item.id);
      } catch {
        // Keep unauthorized or undecodable mutations intact in remainingCount
      }
    }

    if (appliedIds.length > 0) {
      await this.clearQueuedMutations(appliedIds);
    }
    return {
      appliedCount: appliedIds.length,
      remainingCount: Math.max(0, queued.length - appliedIds.length),
    };
  }

  public async saveOfflineMapRegion(pack: OfflineMapRegionPack): Promise<void> {
    this.memMapRegions.set(pack.tripId, pack);
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MAP_REGIONS, 'readwrite');
      tx.objectStore(STORE_MAP_REGIONS).put(pack);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    });
  }

  public async getOfflineMapRegion(tripId: string): Promise<OfflineMapRegionPack | null> {
    const db = await this.openDb();
    if (!db) return this.memMapRegions.get(tripId) ?? null;
    return new Promise<OfflineMapRegionPack | null>((resolve) => {
      const tx = db.transaction(STORE_MAP_REGIONS, 'readonly');
      const req = tx.objectStore(STORE_MAP_REGIONS).get(tripId);
      req.onsuccess = () => { db.close(); resolve((req.result as OfflineMapRegionPack | undefined) ?? this.memMapRegions.get(tripId) ?? null); };
      req.onerror = () => { db.close(); resolve(this.memMapRegions.get(tripId) ?? null); };
    });
  }

  public getQueueCountSync(tripId?: string): number {
    if (!tripId) return this.memMutations.size;
    let count = 0;
    for (const m of this.memMutations.values()) {
      if (m.tripId === tripId) count += 1;
    }
    return count;
  }
}

export const defaultOfflineVault = new OfflineMobileVault('default');
