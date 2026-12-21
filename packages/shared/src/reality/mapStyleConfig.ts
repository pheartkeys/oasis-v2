export const OASIS_MAP_THEME = {
  background: '#090A0F',
  water: '#090A0F',
  land: '#12141C',
  roads: '#12141C',
  roadOutline: '#1E2230',
  route: '#F59E0B',
  pins: '#F59E0B',
  pinStroke: '#090A0F',
  labelMuted: '#94A3B8',
} as const;

export interface MapLibreGeoJsonSourceSpec {
  type: 'geojson';
  data: { type: 'FeatureCollection'; features: Array<Record<string, unknown>> };
}
export interface MapLibreVectorSourceSpec {
  type: 'vector';
  url: string;
}
export interface MapLibreLayerSpec {
  id: string;
  type: 'background' | 'fill' | 'line' | 'circle' | 'symbol';
  source?: string;
  'source-layer'?: string;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
}
export interface MapLibreStyleSpec {
  version: 8;
  name: string;
  metadata: { theme: 'oasis_obsidian'; offlineOnly: boolean; pmtilesEnabled: boolean };
  sources: Record<string, MapLibreGeoJsonSourceSpec | MapLibreVectorSourceSpec>;
  layers: MapLibreLayerSpec[];
}

export interface OfflineMapRegionPack {
  packId: string; tripId: string; centerLat: number; centerLng: number; radiusKm: number;
  bbox: [number, number, number, number]; zoomRange: [number, number];
  estimatedSizeMb: number; pmtilesUrl: string | null; offlineReady: boolean; createdAt: number;
}

const emptyGeoJson = (): MapLibreGeoJsonSourceSpec => ({
  type: 'geojson', data: { type: 'FeatureCollection', features: [] },
});

/**
 * Builds a valid MapLibre GL v8 Style Specification in the Oasis Obsidian palette.
 * Uses `pmtiles://` vector source when `pmtilesUrl` is provided and `!offlineOnly`,
 * or a pure zero-network inline GeoJSON/background style when offline/headless.
 */
export function buildOasisMapLibreStyle(
  params: { pmtilesUrl?: string; offlineOnly?: boolean } = {},
): MapLibreStyleSpec {
  const rawUrl = params.pmtilesUrl?.trim();
  const usePmtiles = Boolean(rawUrl) && !params.offlineOnly;
  const normalizedUrl = rawUrl ? (rawUrl.startsWith('pmtiles://') ? rawUrl : `pmtiles://${rawUrl}`) : null;

  const sources: Record<string, MapLibreGeoJsonSourceSpec | MapLibreVectorSourceSpec> = {
    'oasis-routes': emptyGeoJson(),
    'oasis-pins': emptyGeoJson(),
  };
  const layers: MapLibreLayerSpec[] = [
    { id: 'oasis-background', type: 'background', paint: { 'background-color': OASIS_MAP_THEME.background } },
  ];

  if (usePmtiles && normalizedUrl) {
    sources['oasis-pmtiles'] = { type: 'vector', url: normalizedUrl };
    layers.push(
      { id: 'oasis-land', type: 'fill', source: 'oasis-pmtiles', 'source-layer': 'earth', paint: { 'fill-color': OASIS_MAP_THEME.land } },
      { id: 'oasis-water', type: 'fill', source: 'oasis-pmtiles', 'source-layer': 'water', paint: { 'fill-color': OASIS_MAP_THEME.water } },
      { id: 'oasis-roads', type: 'line', source: 'oasis-pmtiles', 'source-layer': 'roads', paint: { 'line-color': OASIS_MAP_THEME.roads, 'line-width': 1.25 } },
    );
  } else {
    sources['oasis-land-inline'] = emptyGeoJson();
    layers.push({
      id: 'oasis-land-inline-fill', type: 'fill', source: 'oasis-land-inline',
      paint: { 'fill-color': OASIS_MAP_THEME.land, 'fill-outline-color': OASIS_MAP_THEME.roadOutline },
    });
  }

  layers.push(
    {
      id: 'oasis-route-lines', type: 'line', source: 'oasis-routes',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': OASIS_MAP_THEME.route, 'line-width': 2.5, 'line-opacity': 0.9 },
    },
    {
      id: 'oasis-pin-points', type: 'circle', source: 'oasis-pins',
      paint: { 'circle-color': OASIS_MAP_THEME.pins, 'circle-radius': 6, 'circle-stroke-color': OASIS_MAP_THEME.pinStroke, 'circle-stroke-width': 2 },
    },
  );

  return {
    version: 8, name: 'Oasis Obsidian',
    metadata: { theme: 'oasis_obsidian', offlineOnly: !usePmtiles, pmtilesEnabled: usePmtiles },
    sources, layers,
  };
}

/** Creates deterministic offline map region pack metadata (bounding box + size estimate) for a trip corridor. */
export function createOfflineRegionPackMetadata(params: {
  tripId: string; centerLat: number; centerLng: number; radiusKm: number; pmtilesUrl?: string;
}): OfflineMapRegionPack {
  const safeRadius = Math.max(1, Math.min(500, params.radiusKm));
  const latDelta = safeRadius / 111.32;
  const lngDelta = safeRadius / (111.32 * Math.max(0.15, Math.cos((params.centerLat * Math.PI) / 180)));
  return {
    packId: `pack_${params.tripId.replace(/[^a-zA-Z0-9_-]/g, '')}_${Math.round(safeRadius)}km`,
    tripId: params.tripId, centerLat: params.centerLat, centerLng: params.centerLng, radiusKm: safeRadius,
    bbox: [
      Number(Math.max(-180, params.centerLng - lngDelta).toFixed(5)),
      Number(Math.max(-85, params.centerLat - latDelta).toFixed(5)),
      Number(Math.min(180, params.centerLng + lngDelta).toFixed(5)),
      Number(Math.min(85, params.centerLat + latDelta).toFixed(5)),
    ],
    zoomRange: [0, 14],
    estimatedSizeMb: Number(Math.max(4.5, Math.min(240, 4.5 + Math.PI * safeRadius * safeRadius * 0.012)).toFixed(1)),
    pmtilesUrl: params.pmtilesUrl?.trim() || null,
    offlineReady: true,
    createdAt: Date.now(),
  };
}

/** Safe browser/Electron/Node WebGL2 capability probe that never throws. */
export function detectWebGl2Support(): boolean {
  try {
    const g = globalThis as { document?: { createElement?: (tag: string) => unknown } };
    if (!g.document || typeof g.document.createElement !== 'function') return false;
    const canvas = g.document.createElement('canvas') as { getContext?: (id: string) => unknown } | null;
    return Boolean(canvas && typeof canvas.getContext === 'function' && canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}
