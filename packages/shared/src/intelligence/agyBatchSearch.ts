import { CATALOG_ITEMS } from '../spatial/catalogSeed';
import type { InventoryRing, MosaicItem, Vertical } from '../types';
import type { HaloAnchor } from './intelligenceTypes';

interface CitySeedEntry {
  city: string;
  region: string;
  lat: number;
  lng: number;
  radiusKm: number;
  aliases: string[];
}

const WORLD_CITY_GAZETTEER: readonly CitySeedEntry[] = [
  { city: 'Maui, Hawaii', region: 'Pacific Islands', lat: 20.892, lng: -156.692, radiusKm: 32, aliases: ['maui', 'wailea', 'kaanapali', 'kapalua', 'hana', 'ogg'] },
  { city: 'Tokyo, Japan', region: 'East Asia', lat: 35.676, lng: 139.65, radiusKm: 28, aliases: ['tokyo', 'ginza', 'shibuya', 'shinjuku', 'otemachi', 'hnd', 'nrt'] },
  { city: 'Kyoto, Japan', region: 'East Asia', lat: 35.012, lng: 135.768, radiusKm: 22, aliases: ['kyoto', 'gion', 'arashiyama'] },
  { city: 'Amalfi Coast, Italy', region: 'Mediterranean', lat: 40.633, lng: 14.602, radiusKm: 25, aliases: ['amalfi', 'positano', 'ravello', 'capri'] },
  { city: 'Park City, Utah', region: 'Mountain West', lat: 40.646, lng: -111.498, radiusKm: 24, aliases: ['park city', 'deer valley', 'mountainside', 'utah'] },
  { city: 'Aspen, Colorado', region: 'Mountain West', lat: 39.191, lng: -106.817, radiusKm: 22, aliases: ['aspen', 'snowmass', 'ajax'] },
  { city: 'Manhattan, New York', region: 'North America', lat: 40.768, lng: -73.981, radiusKm: 18, aliases: ['manhattan', 'nyc', 'new york', 'central park', 'jfk'] },
  { city: 'London, UK', region: 'Europe', lat: 51.507, lng: -0.128, radiusKm: 24, aliases: ['london', 'mayfair', 'soho', 'lhr', 'lgw'] },
  { city: 'Scottsdale, Arizona', region: 'Desert Southwest', lat: 33.627, lng: -111.926, radiusKm: 26, aliases: ['scottsdale', 'kierland', 'phoenix'] },
  { city: 'Juneau & Glacier Bay, Alaska', region: 'Alaska', lat: 58.301, lng: -134.419, radiusKm: 45, aliases: ['alaska', 'juneau', 'glacier'] },
  { city: 'Santorini, Greece', region: 'Mediterranean', lat: 36.462, lng: 25.376, radiusKm: 16, aliases: ['santorini', 'oia', 'fira'] },
  { city: 'Oahu, Hawaii', region: 'Pacific Islands', lat: 21.335, lng: -158.122, radiusKm: 30, aliases: ['oahu', 'ko olina', 'honolulu', 'waikiki', 'hnl'] },
];

const VERTICALS: readonly Vertical[] = ['resort', 'hotel', 'cruise', 'private_jet', 'airbnb_cabin', 'experience'];
const RINGS: readonly InventoryRing[] = [1, 2, 3];

const STYLE_ADJECTIVES = [
  'Oceanfront', 'Cliffside', 'Architectural', 'Botanical', 'Skyline', 'Thermal',
  'Heritage', 'Private Cove', 'Alpine', 'Artisan', 'Lanai', 'Sanctuary',
];

const SUFFIX_BY_VERTICAL: Record<Vertical, readonly string[]> = {
  resort: ['Club Villas', 'Ocean Resort', 'Beach Sanctuary', 'Spa Estate'],
  hotel: ['Grand Hotel', 'Design House', 'Bonvoy Residence', 'Luxury Collection'],
  cruise: ['Yacht Voyage', 'Expedition Suite', 'Coastal Catamaran', 'Private Charter Cruise'],
  private_jet: ['Gulfstream Charter', 'Heavy Jet Leg', 'Private FBO Direct', 'Executive Aviation'],
  airbnb_cabin: ['Glass Casita', 'Cedar A-Frame', 'Hillside Villa', 'Bungalow Retreat'],
  experience: ['Chef Counter', 'Guided Expedition', 'Private Wellness Ritual', 'Sunset Tasting'],
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Resolves a natural-language location query into lat/lng/radius & isochrone in `< 25ms`. */
export function resolveLocationAnchor(query: string): HaloAnchor {
  const t0 = performance.now();
  const lower = query.trim().toLowerCase();
  const matched = WORLD_CITY_GAZETTEER.find((entry) =>
    entry.aliases.some((alias) => lower.includes(alias)),
  );

  if (matched) {
    return {
      query,
      city: matched.city,
      region: matched.region,
      lat: matched.lat,
      lng: matched.lng,
      radiusKm: matched.radiusKm,
      isochroneWalkMin: 14,
      isochroneTransitMin: 26,
      isochroneDriveMin: 18,
      resolveMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  const h = hashSeed(lower || 'global');
  const cityLabel = query.trim() ? query.trim().slice(0, 42) : 'Maui, Hawaii';
  return {
    query,
    city: cityLabel,
    region: 'Global Discovery',
    lat: Number((20 + ((h % 3500) / 100)).toFixed(4)),
    lng: Number((-120 + (((h >>> 8) % 24000) / 100)).toFixed(4)),
    radiusKm: 30,
    isochroneWalkMin: 15,
    isochroneTransitMin: 28,
    isochroneDriveMin: 20,
    resolveMs: Number((performance.now() - t0).toFixed(3)),
  };
}

/**
 * Deterministic offline procedural world-city expander generating realistic
 * multi-vertical, 3-ring `MosaicItem` records anchored around a `HaloAnchor`.
 */
export function generateProceduralHaloItems(params: {
  anchor: HaloAnchor;
  count: number;
  prefix: string;
  directionOffset?: { dLat: number; dLng: number; label: string };
}): MosaicItem[] {
  const { anchor, count, prefix, directionOffset } = params;
  const templatesByVertical = new Map<Vertical, MosaicItem>();
  for (const v of VERTICALS) {
    const found = CATALOG_ITEMS.find((i) => i.vertical === v) ?? CATALOG_ITEMS[0];
    templatesByVertical.set(v, found);
  }

  const cityShort = anchor.city.split(',')[0].trim();
  const out: MosaicItem[] = [];
  const seedBase = hashSeed(`${anchor.city}:${prefix}:${directionOffset?.label ?? 'core'}`);

  for (let i = 0; i < count; i++) {
    const h = Math.imul(seedBase ^ (i * 2654435761), 16777619) >>> 0;
    const vertical = VERTICALS[i % VERTICALS.length];
    const ring: InventoryRing =
      vertical === 'resort' && i % 4 === 0
        ? 1
        : vertical === 'hotel' && i % 3 === 0
          ? 2
          : RINGS[2];
    const template = templatesByVertical.get(vertical)!;

    const adj = STYLE_ADJECTIVES[h % STYLE_ADJECTIVES.length];
    const suffixes = SUFFIX_BY_VERTICAL[vertical];
    const suffix = suffixes[(h >>> 4) % suffixes.length];
    const dirTag = directionOffset ? ` · ${directionOffset.label}` : '';
    const title = `${adj} ${cityShort} ${suffix} #${i + 1}${dirTag}`;

    const priceFactor = 0.62 + ((h >>> 8) % 90) / 100;
    const price = Math.max(110, Math.round((template.price * priceFactor) / 5) * 5);
    const discountPct = ring === 1 ? 0.34 : ring === 2 ? 0.22 : 0.08;
    const effectiveCost = Math.max(85, Math.round((price * (1 - discountPct)) / 5) * 5);
    const rating = Number((4.38 + ((h >>> 12) % 58) / 100).toFixed(2));
    const latJitter = ((((h >>> 16) % 200) - 100) / 1000) + (directionOffset?.dLat ?? 0);
    const lngJitter = ((((h >>> 20) % 200) - 100) / 1000) + (directionOffset?.dLng ?? 0);

    out.push({
      ...template,
      id: `${prefix}-${anchor.city.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}-${i + 1}`,
      title,
      vertical,
      ring,
      location: directionOffset ? `${cityShort} (${directionOffset.label})` : anchor.city,
      region: anchor.region,
      price,
      effectiveCost,
      mandatoryLocalFee: ring === 1 ? 28 : vertical === 'experience' ? 0 : 45,
      rating,
      durationHours: Number((1.5 + ((h >>> 5) % 120) / 10).toFixed(1)),
      distanceToCenterMi: Number((0.4 + ((h >>> 7) % 180) / 10).toFixed(1)),
      basePriority: Number((1.15 + ((h >>> 9) % 140) / 100).toFixed(2)),
      isHero: i < 4 && !directionOffset,
      miniMap: {
        ...template.miniMap,
        lat: Number((anchor.lat + latJitter).toFixed(4)),
        lng: Number((anchor.lng + lngJitter).toFixed(4)),
        centerLabel: anchor.city,
      },
    });
  }

  return out;
}
