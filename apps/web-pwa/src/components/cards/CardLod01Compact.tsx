import React from 'react';
import { Pin, Star, Zap } from 'lucide-react';
import { type LayoutRect, type MosaicItem, type ViewMode } from '@oasis/shared';
import { reasonToShow } from '../../state/attentionSignals';
import { useLayer10Store } from '../../state/useLayer10Store';
import { SponsoredCardBadge } from '../marketplace/SponsoredCardBadge';
import { actionRowsPx, CardActionIcons, CardActionRow, iconsThatFit, TOUCH, useCardActions } from './CardActionRow';
import { fadePx, LABEL_ROW, MemberPill, StatusPill, VerticalPill } from './cardLabels';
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
  onQuickPin: (item: MosaicItem) => void;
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
  onQuickPin,
}: CardLod01CompactProps) {
  const savings = Math.max(0, item.price - item.effectiveCost);
  const beside = widthPx >= 240 && widthPx / heightPx > 1.75;
  const roomy = widthPx >= 200 && heightPx >= 150;
  const { rank = Infinity, lead = false } = rect.attention ?? {};
  const featured = rank <= 9;
  const paid = useLayer10Store((s) => s.sponsoredEntries.some((e) => e.item.id === item.id));
  const reason = roomy ? reasonToShow(rect.attention) : null;
  // What is left under a photo tall enough to enjoy, once the name, place, price and reason have their lines.
  const spare = heightPx - (beside ? 150 : 185) - (reason ? 20 : 0);
  const actions = useCardActions(item, rect.attention, (beside ? widthPx * (featured ? 0.66 : 0.6) : widthPx) - 24, spare);
  const handlers = { item, isPinned, isShortlisted, isInCompareTray, onToggleCompare, onEliminate, onQuickPin };
  const displayPrice = Math.max(0, (effectiveCostMode ? item.effectiveCost : item.price) - (actions.previewed?.saving ?? 0));
  const labelByTitle = beside && heightPx >= 118;
  const longCard = showLod1 && widthPx >= 230 && heightPx >= 210;
  const twoLineTitle = heightPx >= (beside ? 100 : 190);
  // The part of the photo that the words leave free. Buttons stay inside it, in one row.
  const photoW = beside ? Math.floor(widthPx * (featured ? 0.34 : 0.4)) : widthPx;
  const textW = widthPx - (beside ? photoW : 0);
  const photoH = beside ? heightPx : heightPx - 55 - actionRowsPx(actions.rows)
    - (twoLineTitle ? 18 : 0) - (showLod1 && roomy ? 22 : 0) - (longCard ? 22 : 0) - (reason ? 20 : 0) - (paid ? 24 : 0) - (viewMode === 'on_trip' && roomy ? 26 : 0);
  const showActions = (showLod1 || featured) && widthPx >= 110 && photoH >= (TOUCH ? 48 : 40);
  const buttonsStay = TOUCH || lead || isInCompareTray || isShortlisted;
  const badges = Number(isPinned) + Number(isShortlisted);
  const fits = iconsThatFit(photoW - 16);
  // Buttons that share the labels' line fade the labels out on hover. Buttons that always show leave room for the small ones only.
  const shareTop = showActions && !((beside || TOUCH) && photoH >= 72) && (beside || widthPx < 190 + 32 * Math.min(fits, actions.icons.length) + (badges > 1 ? 68 : 0));
  const icons = actions.icons.slice(0, shareTop && buttonsStay ? iconsThatFit(photoW - 16 - 34 * badges) : fits);

  return (
    <div className={`on-photo relative flex h-full w-full overflow-hidden ${beside ? 'flex-row-reverse' : 'flex-col'}`}
      style={beside ? undefined : fadePx(photoH / 2)}
    >
      <DecodedGlassImage src={item.imageUrl} alt={item.title} fallbackGradient={item.fallbackGradient} widthPx={Math.max(widthPx, heightPx * 1.5)} first={lead} />
      <div className={`relative z-10 ${beside ? 'shrink-0' : 'min-h-0 flex-1'}`} style={beside ? { width: photoW } : undefined}>

        {photoH >= 30 && <div className={`${LABEL_ROW} m-2 ${beside ? 'justify-end' : ''} ${shareTop ? 'transition-opacity duration-150 pointer-fine:group-hover:opacity-0' : ''}`}>
          {isPinned && <StatusPill tone="bg-emerald-300 text-night"><Pin className="h-3 w-3" /> <span className={shareTop && buttonsStay ? 'sr-only' : ''}>In trip</span></StatusPill>}
          {isShortlisted && (
            <StatusPill testId="card-shortlisted-badge" tone="bg-chip text-ink">
              <Star className="h-3 w-3 fill-star text-star" /> {roomy && !shareTop && photoW >= 108 ? 'Shortlisted' : <span className="sr-only">Shortlisted</span>}
            </StatusPill>
          )}
          {!labelByTitle && !badges && !(shareTop && buttonsStay) && (widthPx >= 130 || !showActions) && <VerticalPill vertical={item.vertical} />}
          {roomy && !beside && !(shareTop && buttonsStay) && <MemberPill item={item} />}
        </div>}

        {showActions && (
          <div
            className={`absolute right-2 z-10 flex gap-1 ${beside ? 'bottom-2' : 'pointer-fine:top-2 pointer-coarse:bottom-2'} transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 ${
              buttonsStay ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <CardActionIcons handlers={handlers} actions={{ ...actions, icons }} />
          </div>
        )}
      </div>

      <div className={`photo-fade min-w-0 px-2.5 pb-2 pt-1 ${beside ? 'photo-fade-side flex flex-1 flex-col justify-center gap-1' : 'shrink-0 space-y-0.5'}`}>
        {paid && <SponsoredCardBadge itemId={item.id} labelOnlyPx={textW - 20} />}
        {labelByTitle && !paid && <div className={LABEL_ROW}><VerticalPill vertical={item.vertical} /><MemberPill item={item} /></div>}
        {viewMode === 'on_trip' && roomy && <LiveCountdownEtaRow item={item} />}
        <div
          className={`text-[14px] font-semibold leading-tight text-ink ${
            twoLineTitle ? 'line-clamp-2' : 'truncate'
          }`}
        >
          {item.title}
        </div>
        {showLod1 && roomy && <div className="truncate text-[13px] text-muted">{item.location}</div>}
        <div className="flex items-baseline justify-between gap-1.5 whitespace-nowrap">
          <span className="font-mono-tabular text-[15px] font-bold text-ink">
            ${displayPrice.toLocaleString()}
            {actions.previewed && <span className="ml-1 text-[12px] font-medium text-ink-soft">on {actions.previewed.label}</span>}
            {showLod1 && roomy && textW >= 200 && effectiveCostMode && savings > 80 && !actions.previewed && (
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
        {longCard && (
          <div className="truncate text-[13px] text-muted">
            {item.durationHours}h flight · {item.avgTempF}°F
            {rect.portfolioRole === 'pareto_contrast' && <span className="font-medium text-sky-800"> · Good trade-off</span>}
          </div>
        )}
        {reason && <div className="flex items-center gap-1 text-[12px] font-semibold text-ink"><Zap className="h-3 w-3 shrink-0" /><span className="truncate">{reason}</span></div>}
        <CardActionRow handlers={handlers} actions={actions} main={lead} />
      </div>
    </div>
  );
});
