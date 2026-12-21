import React, { useMemo } from 'react';
import { Check, Compass, Moon, Pin, ShieldCheck, Sparkles, Tag } from 'lucide-react';
import { computeSoloTravelerConsoleState, type MosaicItem } from '@oasis/shared';
import { useSpatialStore } from '../../../state/useSpatialStore';

export const SoloTravelerConsole = React.memo(function SoloTravelerConsole() {
  const items = useSpatialStore((s) => s.items);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const tripDna = useSpatialStore((s) => s.tripDna);
  const pinTripSegment = useSpatialStore((s) => s.pinTripSegment);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);

  const state = useMemo(
    () => computeSoloTravelerConsoleState(items, tripSegments, tripDna),
    [items, tripSegments, tripDna],
  );

  const pinnedItemIds = useMemo(() => new Set(tripSegments.map((seg) => seg.itemId)), [tripSegments]);

  const renderPickRow = (item: MosaicItem, metaLabel: string) => {
    const isPinned = pinnedItemIds.has(item.id);
    return (
      <div
        key={item.id}
        className="flex items-center justify-between gap-2.5 rounded-xl bg-[#090A0F]/85 border border-white/12 px-3 py-2"
      >
        <button
          type="button"
          onClick={() => setFocusedItem(item.id, 3)}
          className="min-w-0 flex-1 text-left cursor-pointer group"
        >
          <div className="truncate text-[12px] font-semibold text-white group-hover:text-amber-300 transition">
            {item.title}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-zinc-400 font-mono-tabular">
            <span>{item.location}</span>
            <span>·</span>
            <span className="text-emerald-300">${item.effectiveCost}</span>
            <span>·</span>
            <span>★ {item.rating.toFixed(2)}</span>
            <span>·</span>
            <span className="text-amber-200">{metaLabel}</span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => pinTripSegment(item)}
          data-testid={`solo-quick-pin-${item.id}`}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold shrink-0 cursor-pointer ${
            isPinned
              ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
              : 'oasis-amber-btn text-[#090A0F]'
          }`}
        >
          {isPinned ? <Check className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
          {isPinned ? 'Pinned' : 'Quick Pin'}
        </button>
      </div>
    );
  };

  return (
    <div data-testid="solo-traveler-console" className="space-y-3.5 text-[11.5px]">
      {/* Express Posture & Personal Taste-Drift Pill */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white text-[12.5px]">
            <Compass className="h-4 w-4 text-amber-400" /> Personal Velocity &amp; Taste Posture
          </span>
          <span
            data-testid="solo-express-posture-badge"
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-mono-tabular font-bold border ${
              state.expressModeRecommended
                ? 'bg-amber-400/20 border-amber-400/45 text-amber-200'
                : 'bg-sky-500/20 border-sky-400/40 text-sky-200'
            }`}
          >
            {state.expressModeRecommended ? 'EXPRESS <=4-NIGHT POSTURE' : 'CAMPAIGN SOLO POSTURE'}
          </span>
        </div>
        <div
          data-testid="solo-taste-drift-pill"
          className="rounded-xl bg-[#090A0F]/90 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-100 leading-relaxed"
        >
          <Sparkles className="inline h-3.5 w-3.5 text-amber-400 mr-1.5 -mt-0.5" />
          {state.tasteDriftSummary}
        </div>
      </section>

      {/* 1-Tap Express Quick Pin Picks */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-white text-[12px] flex items-center gap-1.5">
            <Pin className="h-3.5 w-3.5 text-amber-400" /> 1-Tap Personal Quick-Pin Picks
          </span>
          <span className="text-[10px] font-mono-tabular text-zinc-400">Zero clutter · Instant dock</span>
        </div>
        <div className="space-y-1.5">
          {state.quickPinPicks.map((item) =>
            renderPickRow(item, item.goalTags[0] ?? 'Personal Match'),
          )}
        </div>
      </section>

      {/* Single-Supplement Waiver Shortlist */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-emerald-200 text-[12px] flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-emerald-400" /> Single-Supplement Waiver Shortlist
          </span>
          <span className="text-[10px] font-mono-tabular text-emerald-300">
            {state.singleSupplementWaiverItems.length} stays/cruises
          </span>
        </div>
        <div className="space-y-1.5">
          {state.singleSupplementWaiverItems.slice(0, 3).map((item) => {
            const saved = Math.max(0, item.price - item.effectiveCost);
            return renderPickRow(item, saved > 0 ? `Save $${saved} solo` : '0% solo penalty');
          })}
        </div>
      </section>

      {/* Safe Late-Night Arrival Picks */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sky-200 text-[12px] flex items-center gap-1.5">
            <Moon className="h-3.5 w-3.5 text-sky-400" /> Safe Late-Night Arrival Picks
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-sky-300">
            <ShieldCheck className="h-3 w-3" /> 24/7 Concierge · &lt;=22m
          </span>
        </div>
        <div className="space-y-1.5">
          {state.safeLateArrivalItems.slice(0, 3).map((item) =>
            renderPickRow(item, `${item.miniMap.transitMin}m transit · 24/7 desk`),
          )}
        </div>
      </section>
    </div>
  );
});
