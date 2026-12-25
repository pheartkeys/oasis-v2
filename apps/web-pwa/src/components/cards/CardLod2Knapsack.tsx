import React, { useMemo, useState } from 'react';
import { Pin, ShieldCheck, Star, Zap } from 'lucide-react';
import {
  allocateCardWidgets,
  computeCardFrame,
  computeMembershipPerkAdjustment,
  deriveAdvisorFinancialsForItem,
  sanitizeAttributionChipsForFrontstage,
  unwrapBackstageOnly,
  type EnclaveSanitizedPolicy,
  type LayoutRect,
  type LodStage,
  type MosaicItem,
  type SalienceDimensionKey,
  type SubTriggerId,
  type UserArchetypeId,
  type ViewMode,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { reasonToShow } from '../../state/attentionSignals';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useLayer8Store } from '../../state/useLayer8Store';
import { useLayer10Store } from '../../state/useLayer10Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  AttributionSteeringRow,
  DualValuationLedgerRow,
  Interactive14DaySparkline,
  ScrubbablePhotoFilmstrip,
  TraitPhysicsSpecRow,
  WalkTransitDriveMiniMap,
} from './CardMicroWidgets';
import { actionRowsPx, CardActionIcons, CardActionRow, iconsThatFit, useCardActions } from './CardActionRow';
import { fadePx, LABEL_ROW, MemberPill, priceWidth, StatusPill, VerticalPill } from './cardLabels';
import { DecodedGlassImage } from './DecodedGlassImage';
import { SponsoredCardBadge } from '../marketplace/SponsoredCardBadge';
import {
  LocalLanguageTaxiCard,
  MultilingualAllergyCard,
  MvcVillaUtilityNote,
  ScannableQrPassWidget,
} from './OnTripCardWidgets';

export interface CardLod2KnapsackProps {
  item: MosaicItem;
  rect: LayoutRect;
  cardStage: LodStage;
  widthPx: number;
  heightPx: number;
  effectiveCostMode: boolean;
  saliencePolicy: EnclaveSanitizedPolicy;
  archetypeId?: UserArchetypeId;
  viewMode?: ViewMode;
  subTriggers?: readonly SubTriggerId[];
  convergenceBadge?: string | null;
  isPinned: boolean;
  isShortlisted?: boolean;
  isInCompareTray: boolean;
  onToggleCompare: (itemId: string) => void;
  onEliminate: (itemId: string) => void;
  onNudgeSalience: (dim: SalienceDimensionKey, delta: number) => void;
  onQuickPin: (item: MosaicItem) => void;
}

/**
 * Memoized LOD 2A / LOD 2B Pixel-Knapsack Card Shell.
 * Dynamically packs micro-widgets strictly inside `usableHeightPx` (zero vertical overflow).
 */
export const CardLod2Knapsack = React.memo(function CardLod2Knapsack({
  item,
  rect,
  cardStage,
  widthPx,
  heightPx,
  effectiveCostMode,
  saliencePolicy,
  archetypeId,
  viewMode,
  subTriggers,
  convergenceBadge,
  isPinned,
  isShortlisted = false,
  isInCompareTray,
  onToggleCompare,
  onEliminate,
  onNudgeSalience,
  onQuickPin,
}: CardLod2KnapsackProps) {
  const [photoIdx, setPhotoIdx] = useState(0);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const scoutFinding = useLayer4Store((s) => s.contexts[activeTripId]?.scoutFindings[item.id]);
  const clientFrontstagePreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const hostSplitPercent = useLayer6Store((s) => s.hostSplitPercent);
  const memberships = useLayer8Store((s) => s.memberships);
  const activeUserRole = useTripRegistryStore((s) => s.getActiveUser().role);
  const activePhoto = item.galleryUrls[photoIdx % item.galleryUrls.length] ?? item.imageUrl;

  const membershipPerkPills = useMemo(
    () => computeMembershipPerkAdjustment(memberships, item).activePerkPills.slice(0, 2),
    [item, memberships],
  );

  const isFrontstageLocked = clientFrontstagePreview || activeUserRole === 'Viewer';
  const showBackstageMargin =
    viewMode === 'advisor_pro' && !isFrontstageLocked && archetypeId === 'travel_agent' && activeUserRole === 'Organizer';

  const advisorFin = useMemo(() => {
    if (!showBackstageMargin && !clientFrontstagePreview && viewMode !== 'advisor_pro') return null;
    const wrapped = deriveAdvisorFinancialsForItem(item, hostSplitPercent);
    return unwrapBackstageOnly(wrapped, 'advisor_backstage');
  }, [clientFrontstagePreview, hostSplitPercent, item, showBackstageMargin, viewMode]);

  const safeAttributions = useMemo(
    () => (isFrontstageLocked ? sanitizeAttributionChipsForFrontstage(rect.attributions) : rect.attributions),
    [isFrontstageLocked, rect.attributions],
  );

  const frame = computeCardFrame(widthPx, heightPx);
  const reason = reasonToShow(rect.attention);
  const paid = useLayer10Store((s) => s.sponsoredEntries.some((e) => e.item.id === item.id));
  const extraLinesPx = (reason ? 26 : 0) + (paid ? 30 : 0);
  const actions = useCardActions(
    item, rect.attention, frame.panelWidthPx - 26, frame.panelHeightPx - (frame.photoBeside ? 140 : 84) - extraLinesPx,
  );
  const addInRow = actions.labelled.includes('add_to_trip');
  const handlers = { item, isPinned, isShortlisted, isInCompareTray, onToggleCompare, onEliminate, onQuickPin };
  // The details pack into what the reason and the action row leave. Under a photo, height is shared with that photo.
  const reserved = (actionRowsPx(actions.rows) + extraLinesPx) / (frame.photoBeside ? 1 : 0.62);
  const packH = heightPx - reserved;
  const packW = frame.photoBeside ? widthPx : Math.min(widthPx, packH * 1.59);
  const allocation = useMemo(
    () => allocateCardWidgets(packW, packH, cardStage, item, saliencePolicy, { archetypeId, viewMode, subTriggers }),
    [packW, packH, cardStage, item, saliencePolicy, archetypeId, viewMode, subTriggers],
  );

  const priceText = `$${Math.max(0, (effectiveCostMode ? item.effectiveCost : item.price) - (actions.previewed?.saving ?? 0)).toLocaleString()}`;
  // What a long price leaves on its line. The day and the rating show whole or not at all.
  const besidePrice = frame.panelWidthPx - 26 - (addInRow ? 0 : 105) - priceWidth(priceText) * 16;
  const showDay = actions.previewed !== null && besidePrice >= 68;
  const showCompareText = widthPx >= (frame.photoBeside ? 480 : 380);
  const icons = actions.icons.filter((id) => id !== 'add_to_trip')
    .slice(0, iconsThatFit((frame.photoBeside ? frame.photoPx : widthPx) - 20 - (showCompareText ? 60 : 0)));
  const kindPills = (
    <>
      <VerticalPill vertical={item.vertical} />
      <MemberPill item={item} />
    </>
  );
  const rating = (
    <span className="inline-flex shrink-0 items-center gap-1 font-mono-tabular text-[13px] font-medium text-ink-soft">
      <Star className="h-3 w-3 fill-star text-star" />
      {item.rating.toFixed(2)}
    </span>
  );
  const price = (
    <span className="whitespace-nowrap font-mono-tabular text-[16px] font-bold text-ink">
      {priceText}
      {showDay && <span className="ml-1 text-[12px] font-medium text-ink-soft">on {actions.previewed!.label}</span>}
    </span>
  );
  const why = reason && (
    <div className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-ink"><Zap className="h-3 w-3 shrink-0" /><span className="truncate">{reason}</span></div>
  );
  const actionRow = <CardActionRow handlers={handlers} actions={actions} main={rect.attention?.lead ?? false} />;
  const addToTrip = !addInRow && (
    <button
      type="button"
      aria-label={`${isPinned ? 'In trip' : 'Add to trip'}: ${item.title}`}
      onClick={(e) => {
        e.stopPropagation();
        onQuickPin(item);
      }}
      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${
        isPinned ? 'bg-emerald-300 text-night' : 'btn-glass'
      }`}
    >
      <Pin className="h-3 w-3" />
      {isPinned ? 'In trip' : 'Add to trip'}
    </button>
  );
  return (
    <div className={`on-photo relative flex h-full w-full overflow-hidden ${frame.photoBeside ? 'flex-row-reverse' : 'flex-col'}`}
      style={fadePx(frame.photoBeside ? frame.photoPx * 0.55 : heightPx * 0.3)}
    >
      <DecodedGlassImage src={activePhoto} alt={item.title} fallbackGradient={item.fallbackGradient} widthPx={Math.max(widthPx, heightPx * 1.5)} first={rect.attention?.lead} />
      <div
        className="relative z-10 flex shrink-0 flex-col justify-between gap-1.5 overflow-hidden"
        style={frame.photoBeside ? { width: frame.photoPx } : { flex: `1 0 ${frame.photoPx}px`, minHeight: 0 }}
      >
        <div className={`flex gap-1.5 p-2.5 ${frame.photoBeside ? 'flex-col-reverse items-end' : 'items-start justify-between'}`}>
          <div className={`${LABEL_ROW} ${frame.photoBeside ? 'justify-end' : ''}`}>
            {!frame.photoBeside && kindPills}
            {isShortlisted && (
              <StatusPill testId="card-shortlisted-badge" tone="bg-chip text-ink">
                <Star className="h-3 w-3 fill-star text-star" /> Shortlisted
              </StatusPill>
            )}
            {scoutFinding && (
              <StatusPill tone="bg-chip text-emerald-900"><ShieldCheck className="h-3 w-3" /> Checked by Scout</StatusPill>
            )}
            {cardStage === 'LOD 2B' && convergenceBadge && (
              <StatusPill tone="bg-chip text-sky-900">{convergenceBadge}</StatusPill>
            )}
            {showBackstageMargin && advisorFin && (
              <StatusPill testId="advisor-backstage-pill" tone="bg-chip text-fuchsia-900">
                {advisorFin.commissionPercent}% comm · Net ${advisorFin.netRate.toLocaleString()}
              </StatusPill>
            )}
            {isFrontstageLocked && advisorFin && advisorFin.clientConsortiumPerks[0] && (
              <StatusPill testId="frontstage-perk-pill" tone="bg-chip text-ink">
                {advisorFin.clientConsortiumPerks[0]}
              </StatusPill>
            )}
            {membershipPerkPills.map((pill) => (
              <StatusPill key={pill} testId="card-membership-perk-pill" tone="bg-chip text-emerald-900">{pill}</StatusPill>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <CardActionIcons
              handlers={handlers}
              actions={{ ...actions, icons }}
              compareText={showCompareText}
            />
          </div>
        </div>

        {allocation.widgetIds.has('ScrubbablePhotoStrip') && (
          <div className="p-2.5 pt-0">
            <ScrubbablePhotoFilmstrip galleryUrls={item.galleryUrls} activeIdx={photoIdx} onSelectIdx={setPhotoIdx} />
          </div>
        )}
      </div>

      <div className={`photo-fade flex min-w-0 flex-col gap-2 p-3 ${frame.photoBeside ? 'photo-fade-side flex-1' : 'shrink-0 pt-2'}`}>
        {paid && <div className="shrink-0"><SponsoredCardBadge itemId={item.id} compact /></div>}
        {frame.photoBeside && <div className={`${LABEL_ROW} shrink-0`}>{kindPills}</div>}
        {frame.photoBeside ? (
          <div className="shrink-0">
            <h3 className="truncate text-[17px] font-semibold leading-tight text-ink">{item.title}</h3>
            <div className="truncate text-[13px] leading-snug text-muted">{item.location}</div>
          </div>
        ) : (
          <div className="shrink-0 space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="truncate text-[16px] font-semibold leading-tight text-ink">{item.title}</h3>
              {rating}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] text-muted">{item.location}</span>
              <div className="flex shrink-0 items-center gap-2">{price}{addToTrip}</div>
            </div>
          </div>
        )}

        {/* Details that fit: packed by usefulness per pixel, never overflowing the card */}
        <div
          data-testid="knapsack-widget-stack"
          data-used-height={allocation.usedHeightPx}
          data-usable-height={allocation.usableHeightPx}
          className="flex min-h-0 flex-col gap-1.5 overflow-hidden empty:hidden pointer-coarse:-my-[3px] pointer-coarse:py-[3px]"
        >
          {allocation.widgetIds.has('OnTripQrPass') && <ScannableQrPassWidget item={item} sizePx={56} />}
          {allocation.widgetIds.has('LocalLanguageTaxiCard') && <LocalLanguageTaxiCard item={item} />}
          {allocation.widgetIds.has('MultilingualAllergyCard') && <MultilingualAllergyCard />}
          {allocation.widgetIds.has('MvcVillaUtilityNote') && <MvcVillaUtilityNote item={item} />}
          {allocation.widgetIds.has('AttributionSteeringBar') && (
            <AttributionSteeringRow attributions={safeAttributions} onNudge={onNudgeSalience} />
          )}
          {allocation.widgetIds.has('MvcSplitStayPill') && item.aboundVilla && (
            <div className="flex items-center justify-between rounded-lg border border-line-strong bg-ink/[0.05] px-2 py-1 text-[12px] text-ink">
              <span className="truncate font-semibold">Sun–Thu {item.aboundVilla.sunThuPtsPerNight} pts a night, can split</span>
              <span className="ml-1 shrink-0 font-mono-tabular">{item.aboundVilla.villaLayouts.length} layouts</span>
            </div>
          )}
          {allocation.widgetIds.has('DateFlexSparkline') && (
            <Interactive14DaySparkline curve={item.dateFlexCurve} basePrice={item.price} />
          )}
          {allocation.widgetIds.has('DualValuationLedger') && <DualValuationLedgerRow item={item} />}
          {allocation.widgetIds.has('TraitPhysicsRow') && <TraitPhysicsSpecRow item={item} />}
          {allocation.widgetIds.has('MiniNeighborhoodMap') && <WalkTransitDriveMiniMap map={item.miniMap} />}
        </div>
        {frame.photoBeside ? (
          <div className="mt-auto flex shrink-0 flex-col gap-2">
            {why}
            <div className="flex items-center gap-2.5">
              {addToTrip}
              {price}
              {besidePrice - (showDay ? 68 : 0) >= 56 && rating}
            </div>
            {actionRow}
          </div>
        ) : (
          <>
            {why}
            {actionRow}
          </>
        )}
      </div>
    </div>
  );
});
