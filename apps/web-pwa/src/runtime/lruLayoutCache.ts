import type { TreemapLayoutResult } from '@oasis/shared';

/**
 * Strict 3-Trip Hot LRU Layout Cache enabling <16ms `Cmd+1..5` switching
 * across concurrent trips while bounding memory growth cleanly.
 */
export class TripLayoutLruCache {
  private readonly maxEntries: number;
  private readonly cache = new Map<string, TreemapLayoutResult>();

  constructor(maxEntries = 3) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  public get(tripId: string): TreemapLayoutResult | null {
    const found = this.cache.get(tripId);
    if (!found) return null;
    // Promote to most-recently-used tail
    this.cache.delete(tripId);
    this.cache.set(tripId, found);
    return found;
  }

  public set(tripId: string, layout: TreemapLayoutResult): void {
    if (this.cache.has(tripId)) {
      this.cache.delete(tripId);
    }
    this.cache.set(tripId, layout);
    while (this.cache.size > this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      } else {
        break;
      }
    }
  }

  public has(tripId: string): boolean {
    return this.cache.has(tripId);
  }

  public delete(tripId: string): void {
    this.cache.delete(tripId);
  }

  public keys(): string[] {
    return Array.from(this.cache.keys());
  }

  public size(): number {
    return this.cache.size;
  }

  public clear(): void {
    this.cache.clear();
  }
}

export const tripLayoutLruCache = new TripLayoutLruCache(3);
