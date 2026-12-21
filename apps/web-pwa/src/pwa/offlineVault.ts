import type { CrdtDocScope } from '@oasis/shared';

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

const DB_NAME = 'oasis-v2-mobile-vault';
const DB_VERSION = 1;
const STORE_MUTATIONS = 'queued_crdt_mutations';
const STORE_PASSES = 'offline_trip_passes';

/**
 * Canonical Offline-First Mobile Vault backed by IndexedDB in browsers
 * with seamless in-memory persistence in Node/Vitest environments.
 */
export class OfflineMobileVault {
  private readonly namespace: string;
  private memMutations = new Map<string, QueuedCrdtMutation>();
  private memPasses = new Map<string, OfflineTripPassSnapshot>();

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
          if (!db.objectStoreNames.contains(STORE_MUTATIONS)) {
            db.createObjectStore(STORE_MUTATIONS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_PASSES)) {
            db.createObjectStore(STORE_PASSES, { keyPath: 'tripId' });
          }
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
    if (db) {
      return new Promise<OfflineTripPassSnapshot | null>((resolve) => {
        const tx = db.transaction(STORE_PASSES, 'readonly');
        const req = tx.objectStore(STORE_PASSES).get(tripId);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as OfflineTripPassSnapshot | undefined) ?? this.memPasses.get(tripId) ?? null);
        };
        req.onerror = () => { db.close(); resolve(this.memPasses.get(tripId) ?? null); };
      });
    }
    return this.memPasses.get(tripId) ?? null;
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
