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
        className="flex items-center justify-between gap-2.5 rounded-xl bg-surface border border-line px-3 py-2"
      >
        <button
          type="button"
          onClick={() => setFocusedItem(item.id, 3)}
          className="min-w-0 flex-1 text-left cursor-pointer group"
        >
          <div className="truncate text-[13px] font-semibold text-ink group-hover:text-ink transition">
            {item.title}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted font-mono-tabular">
            <span>{item.location}</span>
            <span>·</span>
            <span className="text-emerald-800">${item.effectiveCost}</span>
            <span>·</span>
            <span>★ {item.rating.toFixed(2)}</span>
            <span>·</span>
            <span className="text-ink">{metaLabel}</span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => pinTripSegment(item)}
          data-testid={`solo-quick-pin-${item.id}`}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold shrink-0 cursor-pointer ${
            isPinned
              ? 'bg-emerald-100 border border-emerald-300 text-emerald-800'
              : 'btn-primary text-ink'
          }`}
        >
          {isPinned ? <Check className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
          {isPinned ? 'Pinned' : 'Quick Pin'}
        </button>
      </div>
    );
  };

  return (
    <div data-testid="solo-traveler-console" className="space-y-3.5 text-[13px]">
      {/* Express Posture & Personal Taste-Drift Pill */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink text-[14px]">
            <Compass className="h-4 w-4 text-ink-soft" /> Personal Velocity &amp; Taste Posture
          </span>
          <span
            data-testid="solo-express-posture-badge"
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-mono-tabular font-bold border ${
              state.expressModeRecommended
                ? 'bg-ink/[0.07] border-line-strong text-ink'
                : 'bg-sky-100 border-sky-300 text-sky-800'
            }`}
          >
            {state.expressModeRecommended ? 'EXPRESS <=4-NIGHT POSTURE' : 'CAMPAIGN SOLO POSTURE'}
          </span>
        </div>
        <div
          data-testid="solo-taste-drift-pill"
          className="rounded-xl bg-surface border border-line-strong px-3 py-2 text-[12px] text-ink leading-relaxed"
        >
          <Sparkles className="inline h-3.5 w-3.5 text-ink-soft mr-1.5 -mt-0.5" />
          {state.tasteDriftSummary}
        </div>
      </section>

      {/* 1-Tap Express Quick Pin Picks */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink text-[13px] flex items-center gap-1.5">
            <Pin className="h-3.5 w-3.5 text-ink-soft" /> 1-Tap Personal Quick-Pin Picks
          </span>
          <span className="text-[11px] font-mono-tabular text-muted">Zero clutter · Instant dock</span>
        </div>
        <div className="space-y-1.5">
          {state.quickPinPicks.map((item) =>
            renderPickRow(item, item.goalTags[0] ?? 'Personal Match'),
          )}
        </div>
      </section>

      {/* Single-Supplement Waiver Shortlist */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-emerald-800 text-[13px] flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-emerald-700" /> Single-Supplement Waiver Shortlist
          </span>
          <span className="text-[11px] font-mono-tabular text-emerald-800">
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
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sky-800 text-[13px] flex items-center gap-1.5">
            <Moon className="h-3.5 w-3.5 text-sky-700" /> Safe Late-Night Arrival Picks
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-sky-800">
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
