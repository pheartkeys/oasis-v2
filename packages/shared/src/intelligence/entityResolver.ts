import type { MosaicItem } from '../types';

export interface EntityMergeMetadata {
  source: 'catalog' | 'duffel' | 'google_maps' | 'pnr_paste' | 'omnichannel_share' | 'halo_expander';
  placeId?: string;
  flightKey?: string;
}

export interface CanonicalEntityRecord {
  canonicalId: string;
  item: MosaicItem;
  aliasIds: string[];
  sources: EntityMergeMetadata['source'][];
  placeIds: string[];
  flightKeys: string[];
}

function normalizeNameTokens(title: string): Set<string> {
  const cleaned = title
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|resort|hotel|villas?|club|suites?|beach|spa|and|marriott|westin|sheraton|collection)\b/g, ' ')
    .trim();
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  return new Set(tokens.length > 0 ? tokens : title.toLowerCase().split(/\s+/).filter(Boolean));
}

export function computeNameJaccardSimilarity(a: string, b: string): number {
  const normA = a.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normB = b.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normA === normB) return 1;
  if (normA.length >= 8 && normB.length >= 8 && (normA.includes(normB) || normB.includes(normA))) {
    return 0.88;
  }
  const setA = normalizeNameTokens(a);
  const setB = normalizeNameTokens(b);
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Coarse ~180m lat/lng geohash bucket for fast proximity matching. */
export function computeGeoBucket(lat: number, lng: number): string {
  const latCell = Math.round(lat * 600);
  const lngCell = Math.round(lng * 600);
  return `${latCell}:${lngCell}`;
}

export function extractFlightKeyFromTitle(title: string): string | null {
  const m = title.match(/\b([A-Z]{2})\s?(\d{1,4})\b.*?\b([A-Z]{3})\s*(?:→|->|-)\s*([A-Z]{3})\b/);
  if (!m) return null;
  return `${m[1]}${m[2]}:${m[3]}-${m[4]}`;
}

/**
 * Canonical Entity Deduplicator:
 * Merges duplicate properties/flights across catalog, Duffel, Google Maps imports,
 * PNR pastes, and omnichannel shares via IATA flight key, placeId, or geohash +
 * normalized name similarity (`>= 0.78`), consolidating aliases onto ONE canonical `itemId`.
 */
export class EntityResolver {
  private records = new Map<string, CanonicalEntityRecord>();
  private aliasToCanonical = new Map<string, string>();
  private placeIdIndex = new Map<string, string>();
  private flightKeyIndex = new Map<string, string>();
  private geoBucketIndex = new Map<string, string[]>();

  public resolveCanonicalId(idOrAlias: string): string {
    return this.aliasToCanonical.get(idOrAlias) ?? idOrAlias;
  }

  public getCanonicalRecord(idOrAlias: string): CanonicalEntityRecord | undefined {
    return this.records.get(this.resolveCanonicalId(idOrAlias));
  }

  public listCanonicalItems(): MosaicItem[] {
    return Array.from(this.records.values()).map((r) => r.item);
  }

  public getAliasCount(): number {
    return this.aliasToCanonical.size - this.records.size;
  }

  public ingest(
    incoming: MosaicItem,
    meta: EntityMergeMetadata = { source: 'catalog' },
  ): { canonicalId: string; merged: boolean; item: MosaicItem } {
    const flightKey = meta.flightKey ?? extractFlightKeyFromTitle(incoming.title) ?? undefined;
    const geoBucket = computeGeoBucket(incoming.miniMap.lat, incoming.miniMap.lng);

    let matchedCanonicalId: string | undefined;

    if (this.aliasToCanonical.has(incoming.id)) {
      matchedCanonicalId = this.aliasToCanonical.get(incoming.id);
    } else if (meta.placeId && this.placeIdIndex.has(meta.placeId)) {
      matchedCanonicalId = this.placeIdIndex.get(meta.placeId);
    } else if (flightKey && this.flightKeyIndex.has(flightKey)) {
      matchedCanonicalId = this.flightKeyIndex.get(flightKey);
    } else {
      // Check same + adjacent geohash cells and same vertical/city title similarity
      const nearby = this.geoBucketIndex.get(geoBucket) ?? [];
      for (const candidateId of nearby) {
        const rec = this.records.get(candidateId);
        if (!rec) continue;
        if (computeNameJaccardSimilarity(rec.item.title, incoming.title) >= 0.78) {
          matchedCanonicalId = candidateId;
          break;
        }
      }
      if (!matchedCanonicalId) {
        for (const rec of this.records.values()) {
          if (
            rec.item.location.toLowerCase().includes(incoming.location.toLowerCase().split(',')[0].trim()) ||
            incoming.location.toLowerCase().includes(rec.item.location.toLowerCase().split(',')[0].trim())
          ) {
            if (computeNameJaccardSimilarity(rec.item.title, incoming.title) >= 0.85) {
              matchedCanonicalId = rec.canonicalId;
              break;
            }
          }
        }
      }
    }

    if (matchedCanonicalId) {
      const rec = this.records.get(matchedCanonicalId)!;
      if (!rec.aliasIds.includes(incoming.id)) rec.aliasIds.push(incoming.id);
      if (!rec.sources.includes(meta.source)) rec.sources.push(meta.source);
      if (meta.placeId && !rec.placeIds.includes(meta.placeId)) {
        rec.placeIds.push(meta.placeId);
        this.placeIdIndex.set(meta.placeId, matchedCanonicalId);
      }
      if (flightKey && !rec.flightKeys.includes(flightKey)) {
        rec.flightKeys.push(flightKey);
        this.flightKeyIndex.set(flightKey, matchedCanonicalId);
      }
      this.aliasToCanonical.set(incoming.id, matchedCanonicalId);

      // Merge perk badges & preserve lower verified effectiveCost / higher verified Wi-Fi
      const mergedBadges = Array.from(new Set([...rec.item.perkBadges, ...incoming.perkBadges])).slice(0, 6);
      rec.item = {
        ...rec.item,
        effectiveCost: Math.min(rec.item.effectiveCost, incoming.effectiveCost),
        perkBadges: mergedBadges,
        traitPhysics: {
          ...rec.item.traitPhysics,
          wifiMbps: Math.max(rec.item.traitPhysics.wifiMbps, incoming.traitPhysics.wifiMbps),
          stepFreeEntry: rec.item.traitPhysics.stepFreeEntry || incoming.traitPhysics.stepFreeEntry,
        },
      };
      return { canonicalId: matchedCanonicalId, merged: true, item: rec.item };
    }

    const record: CanonicalEntityRecord = {
      canonicalId: incoming.id,
      item: incoming,
      aliasIds: [incoming.id],
      sources: [meta.source],
      placeIds: meta.placeId ? [meta.placeId] : [],
      flightKeys: flightKey ? [flightKey] : [],
    };
    this.records.set(incoming.id, record);
    this.aliasToCanonical.set(incoming.id, incoming.id);
    if (meta.placeId) this.placeIdIndex.set(meta.placeId, incoming.id);
    if (flightKey) this.flightKeyIndex.set(flightKey, incoming.id);

    const bucketList = this.geoBucketIndex.get(geoBucket) ?? [];
    bucketList.push(incoming.id);
    this.geoBucketIndex.set(geoBucket, bucketList);

    return { canonicalId: incoming.id, merged: false, item: incoming };
  }
}
