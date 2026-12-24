import React, { useEffect, useMemo, useState } from 'react';
import { DownloadCloud, Layers, MapPin, Navigation, WifiOff } from 'lucide-react';
import { createOfflineRegionPackMetadata, type OfflineMapRegionPack, type PeerPresenceState } from '@oasis/shared';
import { defaultOfflineVault, type OfflineOnTripBundle } from '../../pwa/offlineVault';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';
import { MapLibreCanvas } from './MapLibreCanvas';

interface RouteNode {
  segmentId: string;
  itemId: string;
  title: string;
  location: string;
  lat: number;
  lng: number;
  walkMin: number;
  transitMin: number;
  x: number;
  y: number;
  isPinned: boolean;
}

export const OnTripVectorMap = React.memo(function OnTripVectorMap({ forceVisible = false }: { forceVisible?: boolean }) {
  const routeMapMode = useTripRegistryStore((s) => s.routeMapMode);
  const offlineSimMode = useTripRegistryStore((s) => s.offlineSimMode);
  const toggleRouteMapMode = useTripRegistryStore((s) => s.toggleRouteMapMode);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const focusedItemId = useSpatialStore((s) => s.focusedItemId);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);
  const setToast = useSpatialStore((s) => s.setToast);

  const [livePeers, setLivePeers] = useState<PeerPresenceState[]>([]);
  const [offlineBundle, setOfflineBundle] = useState<OfflineOnTripBundle | null>(null);
  const [cachedPack, setCachedPack] = useState<OfflineMapRegionPack | null>(null);

  useEffect(() => {
    if (!routeMapMode && !forceVisible) return;
    const rt = getActiveRuntime();
    const unsub = rt.presence.subscribe((next) => setLivePeers(next));
    void defaultOfflineVault.getOnTripBundle(activeTripId).then(setOfflineBundle);
    void defaultOfflineVault.getOfflineMapRegion(activeTripId).then(setCachedPack);
    return unsub;
  }, [activeTripId, forceVisible, getActiveRuntime, routeMapMode]);

  const nodes = useMemo<RouteNode[]>(() => {
    const byId = new Map(items.map((it) => [it.id, it]));
    const cachedCoords = new Map((offlineBundle?.vectorRouteCoords ?? []).map((c) => [c.segmentId, c]));
    const ordered = [...tripSegments].sort((a, b) => a.pinnedAt - b.pinnedAt);

    const raw: Array<Omit<RouteNode, 'x' | 'y'>> = ordered.map((seg, idx) => {
      const item = byId.get(seg.itemId);
      const cached = cachedCoords.get(seg.id);
      return {
        segmentId: seg.id, itemId: seg.itemId, title: seg.title, location: seg.location,
        lat: cached?.lat ?? item?.miniMap.lat ?? 20.918 + idx * 0.035,
        lng: cached?.lng ?? item?.miniMap.lng ?? -156.695 + idx * 0.042,
        walkMin: item?.miniMap.walkMin ?? 8, transitMin: item?.miniMap.transitMin ?? 12, isPinned: true,
      };
    });

    if (raw.length < 3) {
      const pinnedSet = new Set(raw.map((r) => r.itemId));
      const city = (raw[0]?.location ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
      const extras = items
        .filter((it) => !pinnedSet.has(it.id) && (!city || it.location.toLowerCase().includes(city)))
        .slice(0, 3 - raw.length);
      const pool = extras.length > 0 ? extras : items.filter((it) => !pinnedSet.has(it.id)).slice(0, 3 - raw.length);
      for (const it of pool) {
        raw.push({
          segmentId: `corridor-${it.id}`, itemId: it.id, title: it.title, location: it.location,
          lat: it.miniMap.lat, lng: it.miniMap.lng, walkMin: it.miniMap.walkMin, transitMin: it.miniMap.transitMin, isPinned: false,
        });
      }
    }

    if (raw.length === 0) return [];
    const lats = raw.map((r) => r.lat), lngs = raw.map((r) => r.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const latSpan = maxLat - minLat, lngSpan = maxLng - minLng;

    return raw.map((r, idx) => {
      const nx = lngSpan > 0.0005 ? (r.lng - minLng) / lngSpan : idx / Math.max(1, raw.length - 1);
      const ny = latSpan > 0.0005 ? 1 - (r.lat - minLat) / latSpan : 0.25 + (idx % 3) * 0.24;
      return { ...r, x: Math.round(140 + nx * 720), y: Math.round(115 + ny * 330) };
    });
  }, [items, offlineBundle, tripSegments]);

  if (!routeMapMode && !forceVisible) return null;

  const polylinePoints = nodes.map((n) => `${n.x},${n.y}`).join(' ');
  const sarahPeer = livePeers.find((p) => p.peerId === 'peer-sarah');
  const marcusPeer = livePeers.find((p) => p.peerId === 'peer-marcus');
  const anchorA = nodes[0] ?? { x: 260, y: 240, lat: 20.918, lng: -156.695 };
  const anchorB = nodes[Math.min(1, nodes.length - 1)] ?? anchorA;
  const coPlanners = [
    { id: 'peer-sarah', name: sarahPeer?.displayName ?? 'Sarah', color: sarahPeer?.avatarColor ?? '#38BDF8', x: anchorA.x + 44, y: anchorA.y - 34, status: sarahPeer ? 'online' : '4 min away' },
    { id: 'peer-marcus', name: marcusPeer?.displayName ?? 'Marcus', color: marcusPeer?.avatarColor ?? '#34D399', x: anchorB.x + 96, y: Math.max(54, anchorB.y - 44), status: marcusPeer ? 'online' : 'in the lobby' },
  ];

  const mapCenter: [number, number] = [anchorA.lng, anchorA.lat];
  const mapPins = nodes.map((n) => ({ id: n.itemId, title: n.title, lat: n.lat, lng: n.lng, isPinned: n.isPinned }));

  const handleCacheOfflineRegion = async () => {
    const pack = createOfflineRegionPackMetadata({
      tripId: activeTripId, centerLat: anchorA.lat, centerLng: anchorA.lng, radiusKm: 25,
    });
    await defaultOfflineVault.saveOfflineMapRegion(pack);
    setCachedPack(pack);
    setToast(`Saved the area within ${pack.radiusKm} km for offline use`);
  };

  const svgFallback = (
    <svg viewBox="0 0 1000 560" className="h-full w-full select-none overflow-visible">
      <defs>
        <filter id="oasisAmberGlow" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <pattern id="oasisVectorGrid" width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#dfe6ed" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="-1000" y="-1000" width="3000" height="2560" fill="#f1f5f8" />
      <rect x="-1000" y="-1000" width="3000" height="2560" fill="url(#oasisVectorGrid)" />
      {nodes.length > 1 && (
        <>
          <polyline points={polylinePoints} fill="none" stroke="rgba(255,122,98,0.28)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" filter="url(#oasisAmberGlow)" />
          <polyline points={polylinePoints} fill="none" stroke="#ff7a62" strokeWidth="2.8" strokeDasharray="8 5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {nodes.slice(0, -1).map((from, idx) => {
        const to = nodes[idx + 1];
        const mx = (from.x + to.x) * 0.5, my = (from.y + to.y) * 0.5 - 12;
        return (
          <g key={`leg-${from.segmentId}-${to.segmentId}`}>
            <rect x={mx - 88} y={my - 11} width="176" height="22" rx="11" fill="#ffffff" stroke="#d9533b" strokeWidth="1" />
            <text x={mx} y={my + 3.5} textAnchor="middle" fill="#14283a" fontSize="12">
              {to.transitMin} min transit · {to.walkMin} min walk
            </text>
          </g>
        );
      })}
      {coPlanners.map((peer) => (
        <g key={peer.id} data-testid={`gps-pin-${peer.id}`}>
          <circle cx={peer.x} cy={peer.y} r="15" fill={peer.color} fillOpacity="0.18" stroke={peer.color} strokeWidth="1.5" />
          <circle cx={peer.x} cy={peer.y} r="5.5" fill={peer.color} />
          <rect x={peer.x + 12} y={peer.y - 11} width="146" height="22" rx="11" fill="#ffffff" stroke={peer.color} strokeWidth="1" />
          <text x={peer.x + 85} y={peer.y + 3.5} textAnchor="middle" fill="#14283a" fontSize="12" fontWeight="600">
            {peer.name} · {peer.status}
          </text>
        </g>
      ))}
      {nodes.map((node, idx) => {
        const active = focusedItemId === node.itemId;
        return (
          <g key={node.segmentId} data-testid={`vector-pin-${node.itemId}`} onClick={() => setFocusedItem(node.itemId, 3)} className="cursor-pointer">
            <circle cx={node.x} cy={node.y} r={active ? 20 : 15} fill={node.isPinned ? 'rgba(255,122,98,0.28)' : '#ffffff'} stroke={node.isPinned ? '#d9533b' : '#52657a'} strokeWidth={active ? 2.5 : 1.6} />
            <circle cx={node.x} cy={node.y} r="8.5" fill={node.isPinned ? '#ff7a62' : '#52657a'} />
            <text x={node.x} y={node.y + 3.5} textAnchor="middle" fill={node.isPinned ? '#14283a' : '#ffffff'} fontSize="11" fontWeight="700">{idx + 1}</text>
            <rect x={node.x - 86} y={node.y + 18} width="172" height="24" rx="8" fill="#ffffff" stroke="#b4c0cd" strokeWidth="1" />
            <text x={node.x} y={node.y + 33.5} textAnchor="middle" fill="#14283a" fontSize="12" fontWeight="600">
              {node.title.length > 22 ? `${node.title.slice(0, 21)}…` : node.title}
            </text>
          </g>
        );
      })}
    </svg>
  );

  const glOverlay = (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {coPlanners.map((peer) => (
            <span key={peer.id} data-testid={`gps-pin-${peer.id}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface border border-line-strong px-2.5 py-1 text-[12px] font-semibold text-ink"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: peer.color }} />
              {peer.name} · {peer.status}
            </span>
          ))}
        </div>
        <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
          {nodes.map((node, idx) => (
            <button key={node.segmentId} type="button" data-testid={`vector-pin-${node.itemId}`}
              onClick={() => setFocusedItem(node.itemId, 3)}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface hover:bg-ink/10 border border-line-strong px-2.5 py-1 text-[12px] font-semibold text-ink cursor-pointer"
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-on text-[11px] font-bold text-on-ink">{idx + 1}</span>
              <span className="truncate max-w-[160px]">{node.title}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <section aria-label="On-Trip Live Vector Route Map" data-testid="ontrip-vector-map"
      className="fixed inset-0 z-20 flex flex-col bg-ground pt-[calc(var(--hud-top)+3.25rem)] pb-28 px-4 transition-opacity duration-300"
    >
      <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-2 pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface backdrop-blur-2xl border border-line-strong px-3 py-1 text-[13px] font-bold text-ink">
            <Navigation className="h-3.5 w-3.5" /> Your route ({nodes.length} {nodes.length === 1 ? 'stop' : 'stops'})
          </span>
          {offlineSimMode && (
            <span data-testid="vector-map-offline-badge" className="inline-flex items-center gap-1 rounded-full bg-ink/[0.07] border border-ink/50 px-3 py-1 text-[12px] font-semibold text-ink">
              <WifiOff className="h-3.5 w-3.5" /> Working offline
            </span>
          )}
          {cachedPack && (
            <span data-testid="offline-region-cached-badge" className="rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-1 font-mono-tabular text-[12px] text-emerald-800">
              Saved for offline · {cachedPack.estimatedSizeMb} MB
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-testid="cache-offline-region-btn" onClick={() => void handleCacheOfflineRegion()}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line-strong px-3 py-1.5 text-[12px] font-semibold text-ink cursor-pointer"
          >
            <DownloadCloud className="h-3.5 w-3.5 text-ink" /> Save for offline
          </button>
          <button type="button" onClick={toggleRouteMapMode}
            className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5" /> Back to the mosaic
          </button>
        </div>
      </div>

      <div className="relative mx-auto flex-1 w-full max-w-[1280px] overflow-hidden rounded-[22px] bg-surface border border-line shadow-panel">
        <MapLibreCanvas
          center={mapCenter}
          pmtilesUrl={cachedPack?.pmtilesUrl ?? undefined}
          offlineOnly={offlineSimMode}
          pins={mapPins}
          fallback={svgFallback}
          mapOverlay={glOverlay}
        />

        <div className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-surface backdrop-blur-2xl border border-line px-3 py-1 text-[12px] text-ink-soft flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-ink-soft" />
          <span>Click a stop for its booking and arrival details</span>
        </div>
      </div>
    </section>
  );
});
