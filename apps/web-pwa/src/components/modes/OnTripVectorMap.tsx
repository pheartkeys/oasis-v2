import React, { useEffect, useMemo, useState } from 'react';
import { Layers, MapPin, Navigation, WifiOff } from 'lucide-react';
import type { PeerPresenceState } from '@oasis/shared';
import { defaultOfflineVault, type OfflineOnTripBundle } from '../../pwa/offlineVault';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';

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

  const [livePeers, setLivePeers] = useState<PeerPresenceState[]>([]);
  const [offlineBundle, setOfflineBundle] = useState<OfflineOnTripBundle | null>(null);

  useEffect(() => {
    if (!routeMapMode && !forceVisible) return;
    const rt = getActiveRuntime();
    const unsub = rt.presence.subscribe((next) => setLivePeers(next));
    void defaultOfflineVault.getOnTripBundle(activeTripId).then(setOfflineBundle);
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
        segmentId: seg.id,
        itemId: seg.itemId,
        title: seg.title,
        location: seg.location,
        lat: cached?.lat ?? item?.miniMap.lat ?? 20.918 + idx * 0.035,
        lng: cached?.lng ?? item?.miniMap.lng ?? -156.695 + idx * 0.042,
        walkMin: item?.miniMap.walkMin ?? 8,
        transitMin: item?.miniMap.transitMin ?? 12,
        isPinned: true,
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
    const lats = raw.map((r) => r.lat);
    const lngs = raw.map((r) => r.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const latSpan = maxLat - minLat;
    const lngSpan = maxLng - minLng;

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
  const anchorA = nodes[0] ?? { x: 260, y: 240 };
  const anchorB = nodes[Math.min(1, nodes.length - 1)] ?? anchorA;
  const coPlanners = [
    { id: 'peer-sarah', name: sarahPeer?.displayName ?? 'Sarah', color: sarahPeer?.avatarColor ?? '#38BDF8', x: anchorA.x + 44, y: anchorA.y - 34, status: sarahPeer?.currentLod ?? 'En Route · 4m' },
    { id: 'peer-marcus', name: marcusPeer?.displayName ?? 'Marcus', color: marcusPeer?.avatarColor ?? '#34D399', x: anchorB.x - 48, y: anchorB.y + 38, status: marcusPeer?.currentLod ?? 'At Lobby · GPS' },
  ];

  return (
    <section aria-label="On-Trip Live Vector Route Map" data-testid="ontrip-vector-map"
      className="fixed inset-0 z-20 flex flex-col bg-[#090A0F] pt-24 pb-20 px-4 transition-opacity duration-300"
    >
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-2 pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#12141C]/90 backdrop-blur-2xl border border-amber-400/40 px-3 py-1 text-[11.5px] font-bold text-amber-300">
            <Navigation className="h-3.5 w-3.5" /> Live Vector Route Corridor ({nodes.length} Stops)
          </span>
          {offlineSimMode && (
            <span data-testid="vector-map-offline-badge" className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/50 px-3 py-1 text-[11px] font-semibold text-amber-200">
              <WifiOff className="h-3.5 w-3.5" /> Offline Cached Vector Map · 0 Network Calls
            </span>
          )}
        </div>
        <button type="button" onClick={toggleRouteMapMode}
          className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] cursor-pointer"
        >
          <Layers className="h-3.5 w-3.5" /> Morph to Mosaic Grid
        </button>
      </div>

      <div className="relative mx-auto flex-1 w-full max-w-[1280px] overflow-hidden rounded-[22px] bg-[#090A0F] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.75)]">
        <svg viewBox="0 0 1000 560" className="h-full w-full select-none">
          <defs>
            <filter id="oasisAmberGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <pattern id="oasisVectorGrid" width="50" height="50" patternUnits="userSpaceOnUse">
              <path d="M 50 0 L 0 0 0 50" fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
            </pattern>
          </defs>

          <rect width="1000" height="560" fill="#090A0F" />
          <rect width="1000" height="560" fill="url(#oasisVectorGrid)" />

          {nodes.length > 1 && (
            <>
              <polyline points={polylinePoints} fill="none" stroke="rgba(245,158,11,0.28)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" filter="url(#oasisAmberGlow)" />
              <polyline points={polylinePoints} fill="none" stroke="#F59E0B" strokeWidth="2.8" strokeDasharray="8 5" strokeLinecap="round" strokeLinejoin="round" />
            </>
          )}

          {nodes.slice(0, -1).map((from, idx) => {
            const to = nodes[idx + 1];
            const mx = (from.x + to.x) * 0.5;
            const my = (from.y + to.y) * 0.5 - 12;
            const label = `${to.transitMin}m transit · ${to.walkMin}m walk`;
            return (
              <g key={`leg-${from.segmentId}-${to.segmentId}`}>
                <rect x={mx - 68} y={my - 11} width="136" height="22" rx="11" fill="#12141C" stroke="rgba(245,158,11,0.45)" strokeWidth="1" />
                <text x={mx} y={my + 3.5} textAnchor="middle" fill="#FDE68A" fontSize="10.5" fontFamily="JetBrains Mono, monospace">
                  {label}
                </text>
              </g>
            );
          })}

          {coPlanners.map((peer) => (
            <g key={peer.id} data-testid={`gps-pin-${peer.id}`}>
              <circle cx={peer.x} cy={peer.y} r="15" fill={peer.color} fillOpacity="0.18" stroke={peer.color} strokeWidth="1.5" />
              <circle cx={peer.x} cy={peer.y} r="5.5" fill={peer.color} />
              <rect x={peer.x + 12} y={peer.y - 11} width="118" height="22" rx="11" fill="#12141C" stroke={peer.color} strokeWidth="1" />
              <text x={peer.x + 71} y={peer.y + 3.5} textAnchor="middle" fill="#F4F4F5" fontSize="10.5" fontWeight="600">
                {peer.name} · {peer.status}
              </text>
            </g>
          ))}

          {nodes.map((node, idx) => {
            const active = focusedItemId === node.itemId;
            return (
              <g key={node.segmentId} data-testid={`vector-pin-${node.itemId}`} onClick={() => setFocusedItem(node.itemId, 3)} className="cursor-pointer">
                <circle cx={node.x} cy={node.y} r={active ? 20 : 15} fill={node.isPinned ? 'rgba(245,158,11,0.22)' : 'rgba(255,255,255,0.08)'} stroke={node.isPinned ? '#F59E0B' : 'rgba(255,255,255,0.35)'} strokeWidth={active ? 2.5 : 1.6} />
                <circle cx={node.x} cy={node.y} r="8.5" fill={node.isPinned ? '#F59E0B' : '#27272A'} />
                <text x={node.x} y={node.y + 3.5} textAnchor="middle" fill={node.isPinned ? '#090A0F' : '#F4F4F5'} fontSize="10" fontWeight="700">
                  {idx + 1}
                </text>
                <rect x={node.x - 86} y={node.y + 18} width="172" height="24" rx="8" fill="rgba(18,20,28,0.92)" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
                <text x={node.x} y={node.y + 33.5} textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
                  {node.title.length > 22 ? `${node.title.slice(0, 21)}…` : node.title}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 px-3 py-1 text-[11px] text-zinc-300 flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-amber-400" />
          <span>Click any route pin to inspect LOD 3 Reservation &amp; Arrival Workbench · Co-planner GPS live</span>
        </div>
      </div>
    </section>
  );
});
