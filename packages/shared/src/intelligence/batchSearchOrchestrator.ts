import { CATALOG_ITEMS } from '../spatial/catalogSeed';
import type { MosaicItem } from '../types';
import {
  generateProceduralHaloItems,
  resolveLocationAnchor,
} from './agyBatchSearch';
import { EntityResolver } from './entityResolver';
import type { HaloAnchor, HaloBatchSearchResult } from './intelligenceTypes';

export interface ExternalPlacesProvider {
  searchPlaces(anchor: HaloAnchor, query: string): Promise<MosaicItem[]>;
}

export interface TwoWaveHaloSearchOptions {
  query: string;
  baseCatalog?: readonly MosaicItem[];
  targetTotalItems?: number;
  externalPlaces?: ExternalPlacesProvider;
  entityResolver?: EntityResolver;
  onWave1Ready?: (wave1Items: MosaicItem[], anchor: HaloAnchor) => void;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Location-First Two-Wave `3×3` Halo Batch Search Orchestrator:
 *  - Resolves location anchor (`lat`, `lng`, `radiusKm`, isochrone) in `< 25ms`.
 *  - Wave 1 (`< 80ms`): Instant local geohash/region seed from catalog.
 *  - Wave 2: Concurrent fan-out across all 6 verticals & 3 Inventory Rings
 *    (optional Google Places adapter + offline procedural world-city expander),
 *    deduplicated via `EntityResolver` into `240–320` items (`~54` center + `8` outer chunks).
 */
export async function runTwoWaveHaloSearch(
  options: TwoWaveHaloSearchOptions,
): Promise<HaloBatchSearchResult> {
  const anchor = resolveLocationAnchor(options.query);
  const resolver = options.entityResolver ?? new EntityResolver();
  const catalog = options.baseCatalog ?? CATALOG_ITEMS;
  const targetTotal = Math.max(240, Math.min(320, options.targetTotalItems ?? 288));

  // ---- WAVE 1 (< 80ms): Instant local geohash / location seed ----
  const w1Start = performance.now();
  const cityToken = anchor.city.split(',')[0].trim().toLowerCase();
  const regionToken = anchor.region.toLowerCase();

  const scoredSeed = catalog
    .map((item) => {
      const distKm = haversineKm(anchor.lat, anchor.lng, item.miniMap.lat, item.miniMap.lng);
      const textHit =
        item.location.toLowerCase().includes(cityToken) ||
        item.title.toLowerCase().includes(cityToken) ||
        item.region.toLowerCase() === regionToken;
      return { item, distKm, textHit };
    })
    .sort((a, b) => {
      if (a.textHit !== b.textHit) return a.textHit ? -1 : 1;
      return a.distKm - b.distKm;
    })
    .slice(0, 64)
    .map((s) => s.item);

  let deduplicatedCount = 0;
  const wave1Items: MosaicItem[] = [];
  for (const item of scoredSeed) {
    const r = resolver.ingest(item, { source: 'catalog' });
    if (r.merged) deduplicatedCount += 1;
    else wave1Items.push(r.item);
  }
  const wave1Ms = Number((performance.now() - w1Start).toFixed(3));
  options.onWave1Ready?.(wave1Items, anchor);

  // ---- WAVE 2: Concurrent 6-vertical x 3-ring halo fan-out ----
  const w2Start = performance.now();
  const deficit = Math.max(0, targetTotal - wave1Items.length);

  const [externalItems, expandedItems] = await Promise.all([
    options.externalPlaces ? options.externalPlaces.searchPlaces(anchor, options.query).catch(() => []) : Promise.resolve([]),
    Promise.resolve(
      generateProceduralHaloItems({
        anchor,
        count: deficit + 12,
        prefix: 'halo',
      }),
    ),
  ]);

  for (const ext of externalItems) {
    const r = resolver.ingest(ext, { source: 'google_maps' });
    if (r.merged) deduplicatedCount += 1;
  }
  for (const gen of expandedItems) {
    if (resolver.listCanonicalItems().length >= targetTotal) break;
    const r = resolver.ingest(gen, { source: 'halo_expander' });
    if (r.merged) deduplicatedCount += 1;
  }

  const finalItems = resolver.listCanonicalItems().slice(0, targetTotal);
  const centerChunkCount = Math.min(60, Math.max(48, Math.round(finalItems.length / 5.4)));
  const surroundingChunksCount = Math.max(0, finalItems.length - centerChunkCount);

  return {
    anchor,
    wave1Count: wave1Items.length,
    wave1Ms,
    wave2Ms: Number((performance.now() - w2Start).toFixed(3)),
    totalItems: finalItems.length,
    centerChunkCount,
    surroundingChunksCount,
    deduplicatedCount,
    items: finalItems,
  };
}

export type HorizonDirection = 'north' | 'south' | 'east' | 'west';

/**
 * 70% Velocity-Vector Horizon Prefetch generator:
 * Appends `+80–100` directional outer-horizon items beyond current bounds
 * without mutating coordinates of existing visible viewport items.
 */
export function generateHorizonPrefetchItems(params: {
  anchor: HaloAnchor;
  direction: HorizonDirection;
  batchIndex: number;
  count?: number;
}): MosaicItem[] {
  const count = Math.max(80, Math.min(100, params.count ?? 88));
  const step = 0.24 * (params.batchIndex + 1);
  const offsetMap: Record<HorizonDirection, { dLat: number; dLng: number; label: string }> = {
    north: { dLat: step, dLng: 0, label: 'North Horizon' },
    south: { dLat: -step, dLng: 0, label: 'South Horizon' },
    east: { dLat: 0, dLng: step, label: 'East Horizon' },
    west: { dLat: 0, dLng: -step, label: 'West Horizon' },
  };
  return generateProceduralHaloItems({
    anchor: params.anchor,
    count,
    prefix: `horizon-${params.direction}-${params.batchIndex}`,
    directionOffset: offsetMap[params.direction],
  });
}
