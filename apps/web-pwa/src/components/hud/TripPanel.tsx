import React from 'react';
import { Download, GitMerge, PhoneCall } from 'lucide-react';
import { filterVisibleForViewer, VERTICAL_LABELS } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { PANEL_HEADING } from './HudMenu';
import { PhotoRow } from './PhotoRow';

const day = (iso: string) => new Date(`${iso}T00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** What's in the trip, its versions and its total. */
export const TripPanel = React.memo(function TripPanel() {
  const segments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const unpinTripSegment = useSpatialStore((s) => s.unpinTripSegment);
  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const activeUserId = useTripRegistryStore((s) => s.activeUserId);
  const registryRevision = useTripRegistryStore((s) => s.registryRevision);
  const surprises = useLayer5Store((s) => s.contexts[activeTripId]?.surprises);
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const branding = useLayer6Store((s) => s.branding);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const createBranch = useTripRegistryStore((s) => s.createBranch);
  const switchBranch = useTripRegistryStore((s) => s.switchBranch);
  const compareBranches = useTripRegistryStore((s) => s.compareBranches);
  const mergeBranch = useTripRegistryStore((s) => s.mergeBranch);

  void registryRevision;
  const rt = getActiveRuntime();
  const branches = rt.getBranches();
  const activeBranch = rt.getActiveBranch();
  const visible = surprises && surprises.length > 0 ? filterVisibleForViewer(segments, surprises, activeUserId) : segments;
  const total = visible.reduce((sum, s) => sum + s.effectiveCost, 0);
  const diff = activeBranch.branchId !== 'main' ? compareBranches(activeTripId, 'main', activeBranch.branchId) : null;

  return (
    <>
      <div className="oasis-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <div>
          <h2 className="text-[15px] font-semibold leading-tight">{rt.title}</h2>
          <p className="text-[13px] text-ink-soft">{rt.destination} · {rt.dates}</p>
          {clientFrontstagePreview && (
            <p data-testid="tripdock-frontstage-brand" className="mt-1 text-[12px] font-semibold">
              {branding.agencyName} · client view
            </p>
          )}
        </div>

        {visible.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface p-3 text-[13px] text-ink-soft">
            Nothing here yet. Choose "Add to trip" on any card, or drop a card here.
          </p>
        ) : (
          <ul className="space-y-2">
            {visible.map((seg) => (
              <PhotoRow
                key={seg.id}
                item={items.find((i) => i.id === seg.itemId)}
                title={seg.title}
                detail={`${VERTICAL_LABELS[seg.vertical]} · ${day(seg.checkIn)} to ${day(seg.checkOut)} · ${seg.location}`}
                price={seg.effectiveCost}
                onRemove={() => unpinTripSegment(seg.id)}
                removeLabel={`Remove ${seg.title}`}
              />
            ))}
          </ul>
        )}

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className={PANEL_HEADING}>Versions</h2>
            <button
              type="button"
              onClick={() => createBranch(activeTripId, `Version ${String.fromCharCode(65 + branches.length)}`)}
              className="text-[13px] font-medium underline underline-offset-4 cursor-pointer"
            >
              Try another version
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {branches.map((br) => (
              <button
                key={br.branchId}
                type="button"
                aria-pressed={br.branchId === activeBranch.branchId}
                onClick={() => switchBranch(activeTripId, br.branchId)}
                className={`min-h-6 rounded-full border px-2.5 text-[12px] cursor-pointer ${
                  br.branchId === activeBranch.branchId ? 'border-transparent bg-on text-on-ink' : 'border-line-strong hover:bg-white/15'
                }`}
              >
                {br.name} ({br.segments.length})
              </button>
            ))}
          </div>
          {diff && (
            <div className="mt-2 flex items-center justify-between text-[13px]">
              <span className="font-mono-tabular">
                {diff.costDelta >= 0 ? `$${diff.costDelta} more` : `$${Math.abs(diff.costDelta)} less`} than the main plan
              </span>
              <button
                type="button"
                onClick={() => mergeBranch(activeTripId, activeBranch.branchId, 'main')}
                className="btn-glass inline-flex h-8 items-center gap-1 px-3 cursor-pointer"
              >
                <GitMerge className="h-3.5 w-3.5" /> Use this one
              </button>
            </div>
          )}
        </section>
      </div>

      <div className="space-y-2.5 border-t border-line p-3">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] text-ink-soft">Total after perks</span>
          <span className="font-mono-tabular text-[16px] font-semibold">${total.toLocaleString()}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => useLayer5Store.getState().setCommsDrawerOpen(true)}
            className="btn-glass inline-flex h-7 items-center justify-center gap-1.5 text-[13px] cursor-pointer"
          >
            <PhoneCall className="h-3.5 w-3.5" /> Message
          </button>
          <button
            type="button"
            onClick={() => useLayer5Store.getState().setExportModalOpen(true)}
            className="btn-glass inline-flex h-7 items-center justify-center gap-1.5 text-[13px] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
        </div>
      </div>
    </>
  );
});
