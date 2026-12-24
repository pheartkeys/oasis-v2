import React from 'react';
import { ArrowLeftRight, Pin, Star, X } from 'lucide-react';
import { type LayoutRect, type MosaicItem, type ViewMode } from '@oasis/shared';
import { MemberPill, PHOTO_BTN, ShortlistButton, StatusPill, VerticalPill } from './cardLabels';
import { DecodedGlassImage } from './DecodedGlassImage';
import { LiveCountdownEtaRow } from './OnTripCardWidgets';

export interface CardLod01CompactProps {
  item: MosaicItem;
  rect: LayoutRect;
  showLod1: boolean;
  widthPx: number;
  heightPx: number;
  viewMode?: ViewMode;
  effectiveCostMode: boolean;
  isPinned: boolean;
  isShortlisted?: boolean;
  isInCompareTray: boolean;
  onToggleCompare: (itemId: string) => void;
  onEliminate: (itemId: string) => void;
}

/** LOD 0 / LOD 1 card: the photo is the card; name, rating and price sit on a soft shade at its edge. */
export const CardLod01Compact = React.memo(function CardLod01Compact({
  item,
  rect,
  showLod1,
  widthPx,
  heightPx,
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
  const beside = widthPx >= 240 && widthPx / heightPx > 1.75;
  const roomy = widthPx >= 200 && heightPx >= 150;
  const showActions = showLod1 && widthPx >= 110;
  const labelByTitle = beside && heightPx >= 118;
  // The quick buttons share the top corner with the labels, so on narrower cards the labels step aside.
  const shareTop = showActions && !beside && widthPx < 250;

  return (
    <div className={`on-photo relative flex h-full w-full overflow-hidden ${beside ? 'flex-row-reverse' : 'flex-col'}`}>
      <DecodedGlassImage src={item.imageUrl} alt={item.title} fallbackGradient={item.fallbackGradient} widthPx={Math.max(widthPx, heightPx * 1.5)} />
      <div className={`relative z-10 ${beside ? 'w-[40%] shrink-0' : 'min-h-0 flex-1'}`}>

        <div className={`flex flex-wrap items-start gap-1 overflow-hidden p-2 ${beside ? 'justify-end' : ''} ${shareTop ? 'transition-opacity duration-150 pointer-fine:group-hover:opacity-0' : ''}`}>
          {isPinned && <StatusPill tone="bg-emerald-200 text-night"><Pin className="h-3 w-3" /> <span className={shareTop && (isShortlisted || isInCompareTray) ? 'sr-only' : ''}>In trip</span></StatusPill>}
          {isShortlisted && (
            <StatusPill testId="card-shortlisted-badge" tone="bg-chip text-ink">
              <Star className="h-3 w-3 fill-star text-star" /> {roomy && !shareTop ? 'Shortlisted' : <span className="sr-only">Shortlisted</span>}
            </StatusPill>
          )}
          {!labelByTitle && !(isPinned || isShortlisted) && (widthPx >= 130 || !showActions) && <VerticalPill vertical={item.vertical} />}
          {roomy && !beside && <MemberPill item={item} />}
        </div>

        {showActions && (
          <div
            className={`absolute right-2 z-10 flex gap-1 ${beside ? 'bottom-2' : 'pointer-fine:top-2 pointer-coarse:bottom-2'} transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 ${
              isInCompareTray || isShortlisted ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <ShortlistButton item={item} active={isShortlisted} />
            <button
              type="button"
              aria-label={isInCompareTray ? `Remove ${item.title} from compare` : `Add ${item.title} to compare`}
              title={isInCompareTray ? 'Remove from compare' : 'Compare'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleCompare(item.id);
              }}
              className={isInCompareTray ? 'flex h-7 w-7 items-center justify-center rounded-full bg-sky-300 text-night cursor-pointer' : PHOTO_BTN}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={`Dismiss ${item.title}`}
              title="Not for me"
              onClick={(e) => {
                e.stopPropagation();
                onEliminate(item.id);
              }}
              className={PHOTO_BTN}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className={`photo-fade min-w-0 px-2.5 pb-2 pt-1 ${beside ? 'photo-fade-side flex flex-1 flex-col justify-center gap-1' : 'shrink-0 space-y-0.5'}`}>
        {labelByTitle && <div className="flex gap-1 overflow-hidden"><VerticalPill vertical={item.vertical} /><MemberPill item={item} /></div>}
        {viewMode === 'on_trip' && roomy && <LiveCountdownEtaRow item={item} />}
        <div
          className={`text-[14px] font-semibold leading-tight text-ink ${
            beside || heightPx >= 190 ? 'line-clamp-2' : 'truncate'
          }`}
        >
          {item.title}
        </div>
        {showLod1 && roomy && <div className="truncate text-[13px] text-muted">{item.location}</div>}
        <div className="flex items-baseline justify-between gap-1.5 whitespace-nowrap">
          <span className="font-mono-tabular text-[15px] font-bold text-ink">
            ${displayPrice.toLocaleString()}
            {showLod1 && roomy && effectiveCostMode && savings > 80 && (
              <s className="ml-1.5 text-[13px] font-normal text-muted">
                <span className="sr-only">Before perks </span>${item.price.toLocaleString()}
              </s>
            )}
          </span>
          {widthPx >= 125 && (
            <span className="inline-flex items-center gap-1 font-mono-tabular text-[13px] font-medium text-ink-soft">
              <Star className="h-3 w-3 fill-star text-star" />
              {item.rating.toFixed(2)}
            </span>
          )}
        </div>
        {showLod1 && widthPx >= 230 && heightPx >= 210 && (
          <div className="truncate text-[13px] text-muted">
            {item.durationHours}h flight · {item.avgTempF}°F
            {rect.portfolioRole === 'pareto_contrast' && <span className="font-medium text-sky-800"> · Good trade-off</span>}
          </div>
        )}
      </div>
    </div>
  );
});
