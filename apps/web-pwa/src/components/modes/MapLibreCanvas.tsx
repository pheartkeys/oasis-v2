import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addProtocol,
  Map as MapLibreMap,
  setWorkerUrl,
  type AddProtocolAction,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { buildOasisMapLibreStyle, detectWebGl2Support } from '@oasis/shared';

export interface MapLibreRoutePin {
  id: string;
  title: string;
  lat: number;
  lng: number;
  isPinned?: boolean;
}

export interface MapLibreCanvasProps {
  center: [number, number];
  zoom?: number;
  pmtilesUrl?: string | null;
  offlineOnly?: boolean;
  pins?: readonly MapLibreRoutePin[];
  fallback: React.ReactNode;
  mapOverlay?: React.ReactNode;
}

let pmtilesProtocolRegistered = false;

function ensurePmtilesProtocolRegistered(): void {
  if (pmtilesProtocolRegistered) return;
  try {
    if (typeof maplibreWorkerUrl === 'string' && maplibreWorkerUrl.length > 0) {
      setWorkerUrl(maplibreWorkerUrl);
    }
    const protocol = new Protocol();
    addProtocol('pmtiles', protocol.tile as unknown as AddProtocolAction);
    pmtilesProtocolRegistered = true;
  } catch {
    // Guard against unsupported environments
  }
}

function canInitializeMapLibre(pmtilesUrl?: string | null): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location?.protocol === 'file:') return false;
  // No tiles, no map: the engine would paint an empty sheet. The labelled route drawing says more.
  if (!pmtilesUrl) return false;
  if (typeof Worker === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  return detectWebGl2Support();
}

function buildRouteGeoJson(pins: readonly MapLibreRoutePin[]) {
  const coords = pins.map((p) => [p.lng, p.lat]);
  return {
    type: 'FeatureCollection' as const,
    features:
      coords.length >= 2
        ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } }]
        : [],
  };
}

function buildPinsGeoJson(pins: readonly MapLibreRoutePin[]) {
  return {
    type: 'FeatureCollection' as const,
    features: pins.map((p, idx) => ({
      type: 'Feature' as const,
      properties: { id: p.id, title: p.title, order: idx + 1, isPinned: Boolean(p.isPinned) },
      geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
    })),
  };
}

export const MapLibreCanvas = React.memo(function MapLibreCanvas({
  center,
  zoom = 11,
  pmtilesUrl,
  offlineOnly = false,
  pins = [],
  fallback,
  mapOverlay,
}: MapLibreCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [runtimeFailed, setRuntimeFailed] = useState(false);

  const capable = useMemo(() => canInitializeMapLibre(pmtilesUrl), [pmtilesUrl]);
  const useFallback = !capable || runtimeFailed;

  useEffect(() => {
    setRuntimeFailed(false);
  }, [pmtilesUrl, offlineOnly]);

  useEffect(() => {
    if (useFallback || !containerRef.current) return;

    ensurePmtilesProtocolRegistered();
    const style = buildOasisMapLibreStyle({ pmtilesUrl: pmtilesUrl ?? undefined, offlineOnly });
    let map: MapLibreMap | null = null;
    let canvasEl: HTMLCanvasElement | null = null;

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      setRuntimeFailed(true);
    };

    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: style as unknown as StyleSpecification,
        center,
        zoom,
        ...(pins.length > 1 && {
          bounds: [
            [Math.min(...pins.map((p) => p.lng)), Math.min(...pins.map((p) => p.lat))],
            [Math.max(...pins.map((p) => p.lng)), Math.max(...pins.map((p) => p.lat))],
          ] as [[number, number], [number, number]],
          fitBoundsOptions: { padding: 90, maxZoom: 14 },
        }),
        attributionControl: false,
      });
      mapRef.current = map;

      canvasEl = map.getCanvas();
      canvasEl?.addEventListener('webglcontextlost', handleContextLost);

      map.on('error', () => {
        setRuntimeFailed(true);
      });

      map.on('load', () => {
        if (!map) return;
        try {
          const routeSrc = map.getSource('oasis-routes') as GeoJSONSource | undefined;
          routeSrc?.setData(buildRouteGeoJson(pins));
          const pinSrc = map.getSource('oasis-pins') as GeoJSONSource | undefined;
          pinSrc?.setData(buildPinsGeoJson(pins));
        } catch {
          // Ignore source update race during teardown
        }
      });
    } catch {
      setRuntimeFailed(true);
    }

    return () => {
      canvasEl?.removeEventListener('webglcontextlost', handleContextLost);
      try {
        map?.remove();
      } catch {
        // Ignore teardown errors
      }
      mapRef.current = null;
    };
  }, [center[0], center[1], offlineOnly, pmtilesUrl, useFallback, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || useFallback) return;
    try {
      if (!map.isStyleLoaded()) return;
      const routeSrc = map.getSource('oasis-routes') as GeoJSONSource | undefined;
      routeSrc?.setData(buildRouteGeoJson(pins));
      const pinSrc = map.getSource('oasis-pins') as GeoJSONSource | undefined;
      pinSrc?.setData(buildPinsGeoJson(pins));
    } catch {
      // Ignore transient style load timing
    }
  }, [pins, useFallback]);

  return (
    <div
      data-testid="maplibre-canvas"
      data-renderer={useFallback ? 'svg_fallback' : 'maplibre'}
      className="relative h-full w-full"
    >
      {useFallback ? (
        fallback
      ) : (
        <>
          <div ref={containerRef} className="h-full w-full" />
          {mapOverlay}
        </>
      )}
    </div>
  );
});
