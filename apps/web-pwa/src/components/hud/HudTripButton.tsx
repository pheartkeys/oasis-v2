import React from 'react';
import { Heart, Luggage, WifiOff } from 'lucide-react';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGestureStore } from '../../state/useGestureStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { HUD_BUTTON_IDLE, HUD_BUTTON_ON } from './HudMenu';

/** The one button for the side panel: the trip you're in, what's in it and what you've shortlisted. */
export const HudTripButton = React.memo(function HudTripButton() {
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const offline = useTripRegistryStore((s) => s.offlineSimMode);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripCount = useSpatialStore((s) => s.tripSegments.length);
  const open = useSpatialStore((s) => s.sidePanel !== null);
  const setSidePanel = useSpatialStore((s) => s.setSidePanel);
  const shortlistCount = useGestureStore((s) => s.shortlistByTrip[activeTripId]?.length ?? 0);

  void registryRevision;
  const rt = getActiveRuntime();
  const peers = rt.presence.listPeers();

  return (
    <button
      type="button"
      data-testid="hud-trip-btn"
      onClick={() => setSidePanel(open ? null : 'trip')}
      aria-expanded={open}
      title={`${rt.title} · ${rt.dates} · ${rt.getActiveBranch().name}. Trips, this trip, shortlist and tools${offline ? ' (working offline)' : ''}`}
      className={`inline-flex h-7 min-w-0 items-center gap-2 rounded-full border px-2.5 text-left text-[12px] cursor-pointer transition-colors ${open ? HUD_BUTTON_ON : HUD_BUTTON_IDLE}`}
    >
      {/* One line: the dates join the name where the header has room. Below 1280px they give way before the name does; above, a long name gives way to them. */}
      <span className="flex min-w-0 max-w-[7rem] sm:max-w-[11rem] md:max-w-[16rem] lg:max-w-[20rem] xl:max-w-[24rem]">
        <span className="max-w-full shrink-0 truncate font-bold xl:shrink">{rt.title}</span>
        <span className="min-w-0 truncate whitespace-pre max-md:sr-only xl:max-w-[65%] xl:shrink-0">
          {' · '}{peers.length > 0 ? `${peers.length} planning with you` : `${rt.dates} · ${rt.getActiveBranch().name}`}
        </span>
      </span>
      <span className="font-mono-tabular flex shrink-0 items-center gap-2 border-l border-current/25 pl-2 font-semibold">
        <span className="inline-flex items-center gap-1">
          {offline ? <WifiOff className="h-3.5 w-3.5" /> : <Luggage className="h-3.5 w-3.5" />}
          {tripCount}<span className="sr-only"> in this trip</span>
        </span>
        <span data-testid="hud-shortlist-pill" className="inline-flex items-center gap-1">
          <Heart className={`h-3.5 w-3.5 ${shortlistCount > 0 ? 'fill-coral text-coral' : ''}`} />
          <span className="sr-only">Shortlist </span>{shortlistCount}
        </span>
      </span>
    </button>
  );
});
