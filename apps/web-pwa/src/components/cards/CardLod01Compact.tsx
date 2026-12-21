import React from 'react';
import { ArrowLeftRight, MapPin, Pin, Plane, Star, Thermometer, X } from 'lucide-react';
import { VERTICAL_LABELS, type LayoutRect, type MosaicItem, type ViewMode } from '@oasis/shared';
import { DecodedGlassImage } from './DecodedGlassImage';
import { LiveCountdownEtaRow } from './OnTripCardWidgets';

export interface CardLod01CompactProps {
  item: MosaicItem;
  rect: LayoutRect;
  showLod1: boolean;
  viewMode?: ViewMode;
  effectiveCostMode: boolean;
  isPinned: boolean;
  isShortlisted?: boolean;
  isInCompareTray: boolean;
  onToggleCompare: (itemId: string) => void;
  onEliminate: (itemId: string) => void;
}

/**
 * Memoized LOD 0 / LOD 1 Compact Grid Card Shell.
 * Keeps macro pan/zoom frames ultra-lightweight with crisp 11px-16px Retina typography.
 */
export const CardLod01Compact = React.memo(function CardLod01Compact({
  item,
  rect,
  showLod1,
  viewMode,
  effectiveCostMode,
  isPinned,
  isShortlisted = false,
  isInCompareTray,
  onToggleCompare,
  onEliminate,
}: CardLod01CompactProps) {
  const displayPrice = effectiveCostMode ? item.effectiveCost : item.price;
  const savings = Math.max(0, item.price - item.effectiveCost);

  const ringBadge =
    item.ring === 1
      ? { label: 'Abound Villa', cls: 'bg-amber-400/90 text-[#090A0F]' }
      : item.ring === 2
        ? { label: 'Bonvoy Bridge', cls: 'bg-sky-400/85 text-[#090A0F]' }
        : { label: 'Open Market', cls: 'bg-white/12 text-zinc-200 border border-white/15' };

  return (
    <div className="relative h-full w-full overflow-hidden">
      <DecodedGlassImage
        src={item.imageUrl}
        alt={item.title}
        fallbackGradient={item.fallbackGradient}
      />

      <div className="relative z-10 flex h-full w-full flex-col justify-between p-2.5 gap-1.5 min-h-0">
        <div className="flex items-start justify-between gap-1 shrink-0">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            <span className="rounded-full bg-[#12141C]/80 px-2 py-0.5 text-[10px] font-medium text-zinc-200 border border-white/12 backdrop-blur-md">
              {VERTICAL_LABELS[item.vertical]}
            </span>
            {showLod1 && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ringBadge.cls}`}>
                {ringBadge.label}
              </span>
            )}
            {isShortlisted && (
              <span
                data-testid="card-shortlisted-badge"
                className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/25 border border-amber-400/65 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
              >
                ★ Shortlisted
              </span>
            )}
            {isPinned && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-semibold text-[#090A0F]">
                <Pin className="h-2.5 w-2.5" /> Pinned
              </span>
            )}
          </div>

          {showLod1 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label={isInCompareTray ? `Remove ${item.title} from compare` : `Add ${item.title} to compare`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCompare(item.id);
                }}
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold border transition cursor-pointer ${
                  isInCompareTray
                    ? 'bg-sky-400 text-[#090A0F] border-sky-300'
                    : 'bg-black/55 text-zinc-200 border-white/15 hover:border-sky-400/70'
                }`}
              >
                <ArrowLeftRight className="h-2.5 w-2.5" />
                <span>{isInCompareTray ? 'Queued' : '+Cmp'}</span>
              </button>
              <button
                type="button"
                aria-label={`Dismiss ${item.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onEliminate(item.id);
                }}
                className="rounded-full bg-black/55 p-1 text-zinc-300 border border-white/12 hover:border-rose-400/60 hover:text-rose-200 cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-1 shrink-0">
          {viewMode === 'on_trip' && <LiveCountdownEtaRow item={item} />}
          <div className="truncate text-[13px] font-semibold leading-tight text-white">
            {item.title}
          </div>
          {showLod1 && (
            <div className="flex items-center gap-2 text-[11px] text-zinc-300 truncate">
              <span className="inline-flex items-center gap-0.5 truncate">
                <MapPin className="h-2.5 w-2.5 text-amber-300 shrink-0" />
                <span className="truncate">{item.location}</span>
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-200 font-mono-tabular">
              <span className="inline-flex items-center gap-0.5 text-amber-300 font-semibold">
                <Star className="h-3 w-3 fill-amber-300" />
                {item.rating.toFixed(2)}
              </span>
              {showLod1 && (
                <>
                  <span className="inline-flex items-center gap-0.5 text-zinc-300">
                    <Plane className="h-2.5 w-2.5" />
                    {item.durationHours}h
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-zinc-300">
                    <Thermometer className="h-2.5 w-2.5" />
                    {item.avgTempF}°
                  </span>
                </>
              )}
            </div>
            <div className="text-right font-mono-tabular">
              <span className="text-[13px] font-bold text-white">
                ${displayPrice.toLocaleString()}
              </span>
              {showLod1 && effectiveCostMode && savings > 80 && (
                <span className="ml-1 text-[10px] text-emerald-300">-{Math.round((savings / item.price) * 100)}%</span>
              )}
            </div>
          </div>
          {rect.portfolioRole === 'pareto_contrast' && showLod1 && (
            <div className="text-[9.5px] uppercase tracking-wider text-sky-300/90 font-semibold">
              Pareto Contrast
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
