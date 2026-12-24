import React from 'react';
import { ChevronDown, Palmtree } from 'lucide-react';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useSpatialStore } from '../../state/useSpatialStore';

/** Left of the header: the trip you're in. Opens your trips in the side panel. */
export const HudWorkspacePod = React.memo(function HudWorkspacePod() {
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const open = useSpatialStore((s) => s.sidePanel === 'trips');
  const setSidePanel = useSpatialStore((s) => s.setSidePanel);

  void registryRevision;
  const rt = getActiveRuntime();
  const peers = rt.presence.listPeers();

  return (
    <button
      type="button"
      data-testid="workspace-switcher-btn"
      aria-expanded={open}
      title="Switch trip, invite people, change traveler"
      onClick={() => setSidePanel(open ? null : 'trips')}
      className="order-1 flex h-10 min-w-0 max-w-full items-center gap-2 rounded-full pl-0.5 pr-2.5 text-left hover:bg-sunk max-sm:flex-1 max-sm:basis-0 cursor-pointer"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-on text-coral">
        <Palmtree className="h-5 w-5" />
      </span>
      <span className="min-w-0 max-w-[110px] sm:max-w-[150px]">
        <span className="block truncate text-[14px] font-bold leading-tight">{rt.title}</span>
        <span className="block truncate text-[12px] leading-tight text-muted">
          {peers.length > 0 ? `${peers.length} planning with you` : `${rt.dates} · ${rt.getActiveBranch().name}`}
        </span>
      </span>
      <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
    </button>
  );
});
