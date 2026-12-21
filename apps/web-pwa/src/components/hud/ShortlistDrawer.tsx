import React, { useMemo } from 'react';
import { ArrowLeftRight, Eye, Filter, Pin, Star, Trash2, X } from 'lucide-react';
import { cameraReturnStack, VERTICAL_LABELS } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGestureStore } from '../../state/useGestureStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { runViewTransition } from '../canvas/viewTransitions';

/**
 * Per-trip Shortlist Drawer opened from the `★ Shortlist (N)` pill in HudWorkspacePod / TripDock.
 * Lets travelers filter the mosaic to shortlisted cards, launch head-to-head Compare, focus LOD 3,
 * pin to TripDock, or remove items (all shortlist edits reversible via Cmd+Z).
 */
export const ShortlistDrawer = React.memo(function ShortlistDrawer() {
  const open = useGestureStore((s) => s.shortlistDrawerOpen);
  const setOpen = useGestureStore((s) => s.setShortlistDrawerOpen);
  const removeFromShortlist = useGestureStore((s) => s.removeFromShortlist);
  const toggleShortlistFilter = useGestureStore((s) => s.toggleShortlistFilter);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const pinTripSegment = useSpatialStore((s) => s.pinTripSegment);
  const openCompareOverlay = useSpatialStore((s) => s.openCompareOverlay);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);

  const rawShortlist = useGestureStore((s) => s.shortlistByTrip[activeTripId]);
  const filterOnly = useGestureStore((s) => s.shortlistFilterOnlyByTrip[activeTripId] ?? false);
  const activeTripTitle = useTripRegistryStore((s) => s.getActiveRuntime().title);

  const shortlistedItems = useMemo(() => {
    const ids = rawShortlist ?? [];
    if (ids.length === 0) return [];
    const byId = new Map(items.map((it) => [it.id, it]));
    return ids.map((id) => byId.get(id)).filter((it): it is NonNullable<typeof it> => Boolean(it));
  }, [items, rawShortlist]);

  if (!open) return null;

  const pushCurrentCamera = (sourceItemId: string | null) => {
    const sp = useSpatialStore.getState();
    cameraReturnStack.pushOnEntry(
      sp.activeTripId,
      {
        x: sp.camera.x,
        y: sp.camera.y,
        scale: sp.camera.scale,
        committedScale: sp.committedScale,
        lodStage: sp.lodStage,
        sourceItemId,
        capturedAt: Date.now(),
      },
      Boolean(sp.focusedItemId || sp.compareOverlayOpen),
    );
  };

  const handleCompareShortlisted = () => {
    if (shortlistedItems.length < 2) return;
    const ids = shortlistedItems.slice(0, 3).map((i) => i.id);
    pushCurrentCamera(ids[0]);
    setOpen(false);
    runViewTransition(() => openCompareOverlay(ids));
  };

  return (
    <aside
      aria-label="Trip Shortlist Drawer"
      data-testid="shortlist-drawer"
      data-scroll-isolated="true"
      className="oasis-glass fixed top-16 left-3 bottom-16 z-40 w-[min(92vw,360px)] rounded-2xl flex flex-col overflow-hidden border border-amber-400/35"
    >
      <div className="flex items-center justify-between border-b border-white/12 px-4 py-3 bg-black/30">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-white">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />
            <span className="truncate">Shortlist ({shortlistedItems.length})</span>
          </div>
          <div className="truncate text-[10px] text-zinc-400">
            {activeTripTitle} · Hold + Swipe Right to add · Cmd+Z reversible
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close shortlist drawer"
          className="rounded-full bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Filter & Compare Controls */}
      <div className="grid grid-cols-2 gap-1.5 border-b border-white/10 px-3 py-2 bg-black/20">
        <button
          type="button"
          data-testid="shortlist-filter-toggle"
          disabled={shortlistedItems.length === 0 && !filterOnly}
          onClick={() => toggleShortlistFilter(activeTripId)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer disabled:opacity-40 ${
            filterOnly
              ? 'bg-amber-400 text-[#090A0F] border-amber-300'
              : 'bg-white/[0.06] text-zinc-200 border-white/12 hover:border-amber-400/50'
          }`}
        >
          <Filter className="h-3 w-3" />
          {filterOnly ? 'Filtering Grid' : 'Filter Grid'}
        </button>

        <button
          type="button"
          data-testid="shortlist-compare-btn"
          disabled={shortlistedItems.length < 2}
          onClick={handleCompareShortlisted}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-400/20 hover:bg-sky-400/30 border border-sky-400/45 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeftRight className="h-3 w-3" />
          Compare ({Math.min(3, shortlistedItems.length)})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-3 space-y-2">
        {shortlistedItems.length === 0 ? (
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 text-center text-[12px] text-zinc-400">
            Hold any mosaic card (`&gt;= 180ms`) and swipe right to shortlist it for this trip.
          </div>
        ) : (
          shortlistedItems.map((item) => (
            <div
              key={item.id}
              data-testid={`shortlist-item-${item.id}`}
              className="rounded-xl bg-black/50 border border-amber-400/25 p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-semibold text-white">{item.title}</div>
                  <div className="truncate text-[10.5px] text-zinc-400">
                    {VERTICAL_LABELS[item.vertical]} · {item.location}
                  </div>
                </div>
                <span className="font-mono-tabular text-[12px] font-bold text-amber-300 shrink-0">
                  ${item.effectiveCost.toLocaleString()}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    pushCurrentCamera(item.id);
                    setOpen(false);
                    runViewTransition(() => setFocusedItem(item.id, 3));
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 py-1 text-[10.5px] font-semibold text-zinc-100 cursor-pointer"
                >
                  <Eye className="h-3 w-3 text-amber-300" /> Focus
                </button>
                <button
                  type="button"
                  onClick={() => pinTripSegment(item)}
                  className="oasis-amber-btn inline-flex flex-1 items-center justify-center gap-1 rounded-lg py-1 text-[10.5px] cursor-pointer"
                >
                  <Pin className="h-3 w-3" /> Pin
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${item.title} from shortlist`}
                  onClick={() => removeFromShortlist(item.id)}
                  className="rounded-lg bg-white/[0.06] hover:bg-rose-500/20 p-1.5 text-zinc-400 hover:text-rose-200 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
});
