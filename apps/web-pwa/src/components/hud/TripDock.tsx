import React from 'react';
import { Download, GitBranch, GitMerge, PhoneCall, Pin, Star, Trash2, X } from 'lucide-react';
import { filterVisibleForViewer, VERTICAL_LABELS } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGestureStore } from '../../state/useGestureStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  dropTokenToTripDock,
  OASIS_CARD_MIME,
  OASIS_TOKEN_MIME,
} from '../composer/cardChatBridge';

/**
 * Right-edge collapsible TripDock strictly scoped to active `tripId` and `activeBranchId`,
 * with Scenario Branch switching, live cost diff vs. Main Plan, and Merge Winner CTA.
 */
export const TripDock = React.memo(function TripDock() {
  const open = useSpatialStore((s) => s.tripDockOpen);
  const segments = useSpatialStore((s) => s.tripSegments);
  const setTripDockOpen = useSpatialStore((s) => s.setTripDockOpen);
  const unpinTripSegment = useSpatialStore((s) => s.unpinTripSegment);

  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const activeUserId = useTripRegistryStore((s) => s.activeUserId);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const surprises = useLayer5Store((s) => s.contexts[activeTripId]?.surprises);
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const branding = useLayer6Store((s) => s.branding);
  const shortlistIds = useGestureStore((s) => s.shortlistByTrip[activeTripId]);
  const setShortlistDrawerOpen = useGestureStore((s) => s.setShortlistDrawerOpen);
  const shortlistCount = shortlistIds?.length ?? 0;
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const createBranch = useTripRegistryStore((s) => s.createBranch);
  const switchBranch = useTripRegistryStore((s) => s.switchBranch);
  const compareBranches = useTripRegistryStore((s) => s.compareBranches);
  const mergeBranch = useTripRegistryStore((s) => s.mergeBranch);

  void registryRevision;
  if (!open) return null;

  const rt = getActiveRuntime();
  const branches = rt.getBranches();
  const activeBranch = rt.getActiveBranch();
  const visibleSegments = surprises && surprises.length > 0 ? filterVisibleForViewer(segments, surprises, activeUserId) : segments;
  const totalNet = visibleSegments.reduce((sum, s) => sum + s.effectiveCost, 0);
  const diffVsMain =
    activeBranch.branchId !== 'main'
      ? compareBranches(activeTripId, 'main', activeBranch.branchId)
      : null;

  return (
    <aside
      data-scroll-isolated="true"
      aria-label="TripDock pinned segments"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(OASIS_TOKEN_MIME) || e.dataTransfer.types.includes(OASIS_CARD_MIME)) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(OASIS_TOKEN_MIME) || e.dataTransfer.getData(OASIS_CARD_MIME);
        if (!raw) return;
        e.preventDefault();
        try {
          const parsed = JSON.parse(raw) as { itemId?: string };
          if (parsed.itemId) dropTokenToTripDock(parsed.itemId);
        } catch {
          // Ignore malformed drop
        }
      }}
      className="oasis-glass fixed top-16 right-3 bottom-14 z-30 w-80 rounded-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-white/12 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Pin className="h-3.5 w-3.5 text-amber-400" />
            <span className="truncate text-[13px] font-bold text-white">
              {rt.title}
            </span>
          </div>
          <div className="text-[10px] text-zinc-400 font-mono-tabular">
            {activeBranch.name} · {segments.length} segments
          </div>
          {clientFrontstagePreview && (
            <div
              data-testid="tripdock-frontstage-brand"
              className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200"
            >
              {branding.agencyName} · Client Frontstage
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setTripDockOpen(false)}
          aria-label="Close TripDock"
          className="rounded-full bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scenario Branch Strip */}
      <div className="border-b border-white/10 px-3 py-2 space-y-1.5 bg-black/25">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-400 uppercase tracking-wider font-semibold inline-flex items-center gap-1">
            <GitBranch className="h-3 w-3 text-amber-400" /> Branches
          </span>
          <button
            type="button"
            onClick={() => createBranch(activeTripId, `Branch ${String.fromCharCode(65 + branches.length)}`)}
            className="text-amber-300 hover:text-amber-200 font-semibold cursor-pointer"
          >
            + Fork
          </button>
        </div>
        <button
          type="button"
          data-testid="tripdock-shortlist-pill"
          onClick={() => setShortlistDrawerOpen(true)}
          className="w-full inline-flex items-center justify-between rounded-lg bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/35 px-2.5 py-1 text-[10.5px] font-semibold text-amber-200 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            Trip Shortlist
          </span>
          <span className="font-mono-tabular">({shortlistCount})</span>
        </button>
        <div className="flex flex-wrap gap-1">
          {branches.map((br) => (
            <button
              key={br.branchId}
              type="button"
              onClick={() => switchBranch(activeTripId, br.branchId)}
              className={`rounded-full px-2 py-0.5 text-[10px] border cursor-pointer ${
                br.branchId === activeBranch.branchId
                  ? 'bg-amber-400 text-[#090A0F] border-amber-300 font-semibold'
                  : 'bg-white/[0.05] text-zinc-300 border-white/12'
              }`}
            >
              {br.name}
            </button>
          ))}
        </div>
        {diffVsMain && (
          <div className="flex items-center justify-between rounded-lg bg-amber-400/10 border border-amber-400/30 px-2 py-1 text-[10.5px]">
            <span className="font-mono-tabular text-amber-200">
              vs Main: {diffVsMain.costDelta >= 0 ? `+$${diffVsMain.costDelta}` : `-$${Math.abs(diffVsMain.costDelta)}`}
            </span>
            <button
              type="button"
              onClick={() => mergeBranch(activeTripId, activeBranch.branchId, 'main')}
              className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-[#090A0F] cursor-pointer"
            >
              <GitMerge className="h-3 w-3" /> Merge
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-3 space-y-2">
        {visibleSegments.length === 0 ? (
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 text-center text-[12px] text-zinc-400">
            Pin any resort, villa, flight, or cruise to stage this scenario branch.
          </div>
        ) : (
          visibleSegments.map((seg) => (
            <div key={seg.id} className="rounded-xl bg-black/50 border border-white/12 p-3 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-white">{seg.title}</div>
                  <div className="text-[10.5px] text-zinc-400">
                    {VERTICAL_LABELS[seg.vertical]} · {seg.location}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => unpinTripSegment(seg.id)}
                  aria-label={`Remove ${seg.title}`}
                  className="rounded-lg bg-white/[0.06] p-1 text-zinc-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                <span className="text-zinc-400">
                  {seg.checkIn} → {seg.checkOut}
                </span>
                <span className="text-emerald-300 font-semibold">
                  ${seg.effectiveCost.toLocaleString()}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-white/12 px-4 py-3 space-y-2 text-[12px]">
        <div className="flex items-center justify-between">
          <span className="text-zinc-400">Net Effective Total</span>
          <span className="font-mono-tabular text-[14px] font-bold text-amber-300">
            ${totalNet.toLocaleString()}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => useLayer5Store.getState().setCommsDrawerOpen(true)}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/12 py-1.5 text-[11px] font-semibold text-zinc-200 cursor-pointer"
          >
            <PhoneCall className="h-3 w-3 text-amber-400" /> Comms
          </button>
          <button
            type="button"
            onClick={() => useLayer5Store.getState().setExportModalOpen(true)}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 py-1.5 text-[11px] font-semibold text-amber-200 cursor-pointer"
          >
            <Download className="h-3 w-3" /> Export
          </button>
        </div>
      </div>
    </aside>
  );
});
