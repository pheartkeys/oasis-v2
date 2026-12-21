import React from 'react';
import { Pin, Trash2, X } from 'lucide-react';
import { VERTICAL_LABELS } from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';

export const CompactTripDockDrawer = React.memo(function CompactTripDockDrawer() {
  const open = useSpatialStore((s) => s.tripDockOpen);
  const segments = useSpatialStore((s) => s.tripSegments);
  const setTripDockOpen = useSpatialStore((s) => s.setTripDockOpen);
  const unpinTripSegment = useSpatialStore((s) => s.unpinTripSegment);

  if (!open) return null;

  const totalNet = segments.reduce((sum, s) => sum + s.effectiveCost, 0);

  return (
    <aside
      data-scroll-isolated="true"
      aria-label="TripDock pinned segments"
      className="oasis-glass fixed top-16 right-3 bottom-14 z-30 w-80 rounded-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-white/12 px-4 py-3">
        <div className="flex items-center gap-2">
          <Pin className="h-4 w-4 text-amber-400" />
          <span className="text-[13px] font-bold text-white">TripDock ({segments.length})</span>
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

      <div className="flex-1 overflow-y-auto oasis-scroll p-3 space-y-2">
        {segments.length === 0 ? (
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 text-center text-[12px] text-zinc-400">
            Pin any resort, villa, flight, or cruise from LOD 2B or LOD 3 to build your itinerary.
          </div>
        ) : (
          segments.map((seg) => (
            <div
              key={seg.id}
              className="rounded-xl bg-black/50 border border-white/12 p-3 space-y-1.5"
            >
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

      <div className="border-t border-white/12 px-4 py-3 flex items-center justify-between text-[12px]">
        <span className="text-zinc-400">Net Effective Total</span>
        <span className="font-mono-tabular text-[14px] font-bold text-amber-300">
          ${totalNet.toLocaleString()}
        </span>
      </div>
    </aside>
  );
});
