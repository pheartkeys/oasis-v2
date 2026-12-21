import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, MapPin, Pin, ShieldCheck, Star, X } from 'lucide-react';
import {
  allocateCardWidgets,
  computeMembershipPerkAdjustment,
  deriveAdvisorFinancialsForItem,
  sanitizeAttributionChipsForFrontstage,
  unwrapBackstageOnly,
  VERTICAL_LABELS,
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
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer6Store } from '../../state/useLayer6Store';
import { useLayer8Store } from '../../state/useLayer8Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import {
  AttributionSteeringRow,
  DualValuationLedgerRow,
  Interactive14DaySparkline,
  ScrubbablePhotoFilmstrip,
  TraitPhysicsSpecRow,
  WalkTransitDriveMiniMap,
} from './CardMicroWidgets';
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

  const allocation = useMemo(
    () => allocateCardWidgets(widthPx, heightPx, cardStage, item, saliencePolicy, { archetypeId, viewMode, subTriggers }),
    [widthPx, heightPx, cardStage, item, saliencePolicy, archetypeId, viewMode, subTriggers],
  );

  const displayPrice = effectiveCostMode ? item.effectiveCost : item.price;
  const ringLabel =
    item.ring === 1 ? 'Ring 1 · Abound Villa' : item.ring === 2 ? 'Ring 2 · Bonvoy Bridge' : 'Ring 3 · Open Market';

  return (
    <div className="relative h-full w-full overflow-hidden">
      <DecodedGlassImage
        src={activePhoto}
        alt={item.title}
        fallbackGradient={item.fallbackGradient}
      />

      <div className="relative z-10 flex h-full w-full flex-col justify-between p-2.5 gap-1.5 overflow-hidden">
        {/* TOP BADGES & ACTIONS */}
        <div className="flex items-start justify-between gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            <span className="rounded-full bg-[#12141C]/85 px-2 py-0.5 text-[10px] font-medium text-zinc-200 border border-white/12">
              {VERTICAL_LABELS[item.vertical]}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                item.ring === 1
                  ? 'bg-amber-400 text-[#090A0F]'
                  : item.ring === 2
                    ? 'bg-sky-400 text-[#090A0F]'
                    : 'bg-white/12 text-zinc-200 border border-white/12'
              }`}
            >
              {ringLabel}
            </span>
            {isShortlisted && (
              <span
                data-testid="card-shortlisted-badge"
                className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/25 border border-amber-400/65 px-2 py-0.5 text-[10px] font-semibold text-amber-200"
              >
                ★ Shortlisted
              </span>
            )}
            {scoutFinding && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/45 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                <ShieldCheck className="h-2.5 w-2.5" />
                Scout Verified
              </span>
            )}
            {cardStage === 'LOD 2B' && convergenceBadge && (
              <span className="rounded-full bg-sky-400/20 border border-sky-400/40 px-2 py-0.5 text-[9.5px] font-mono-tabular font-semibold text-sky-200">
                {convergenceBadge}
              </span>
            )}
            {showBackstageMargin && advisorFin && (
              <span
                data-testid="advisor-backstage-pill"
                className="rounded-full bg-fuchsia-500/20 border border-fuchsia-400/45 px-2 py-0.5 text-[9.5px] font-mono-tabular font-semibold text-fuchsia-200"
              >
                {advisorFin.commissionPercent}% comm · Net ${advisorFin.netRate.toLocaleString()}
              </span>
            )}
            {isFrontstageLocked && advisorFin && advisorFin.clientConsortiumPerks[0] && (
              <span
                data-testid="frontstage-perk-pill"
                className="rounded-full bg-amber-400/20 border border-amber-400/45 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200"
              >
                {advisorFin.clientConsortiumPerks[0]}
              </span>
            )}
            {membershipPerkPills.map((pill) => (
              <span
                key={pill}
                data-testid="card-membership-perk-pill"
                className="rounded-full bg-emerald-500/18 border border-emerald-400/40 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-200"
              >
                {pill}
              </span>
            ))}
            <SponsoredCardBadge itemId={item.id} compact />
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCompare(item.id);
              }}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border cursor-pointer ${
                isInCompareTray
                  ? 'bg-sky-400 text-[#090A0F] border-sky-300'
                  : 'bg-[#12141C]/80 text-zinc-200 border-white/15 hover:border-sky-400/70'
              }`}
            >
              <ArrowLeftRight className="h-2.5 w-2.5" />
              {isInCompareTray ? 'Comparing' : '+ Compare'}
            </button>
            <button
              type="button"
              aria-label={`Dismiss ${item.title}`}
              onClick={(e) => {
                e.stopPropagation();
                onEliminate(item.id);
              }}
              className="rounded-full bg-[#12141C]/80 p-1 text-zinc-300 border border-white/12 hover:text-rose-300 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* KNAPSACK MICRO-WIDGET STACK (strictly bounded within usableHeightPx) */}
        <div
          data-testid="knapsack-widget-stack"
          data-used-height={allocation.usedHeightPx}
          data-usable-height={allocation.usableHeightPx}
          className="flex flex-col gap-1.5 overflow-hidden min-h-0"
        >
          {allocation.widgetIds.has('OnTripQrPass') && <ScannableQrPassWidget item={item} sizePx={56} />}
          {allocation.widgetIds.has('LocalLanguageTaxiCard') && <LocalLanguageTaxiCard item={item} />}
          {allocation.widgetIds.has('MultilingualAllergyCard') && <MultilingualAllergyCard />}
          {allocation.widgetIds.has('MvcVillaUtilityNote') && <MvcVillaUtilityNote item={item} />}
          {allocation.widgetIds.has('ScrubbablePhotoStrip') && (
            <ScrubbablePhotoFilmstrip
              galleryUrls={item.galleryUrls}
              activeIdx={photoIdx}
              onSelectIdx={setPhotoIdx}
            />
          )}
          {allocation.widgetIds.has('AttributionSteeringBar') && (
            <AttributionSteeringRow
              attributions={safeAttributions}
              onNudge={onNudgeSalience}
            />
          )}
          {allocation.widgetIds.has('MvcSplitStayPill') && item.aboundVilla && (
            <div className="rounded-lg bg-amber-400/15 border border-amber-400/35 px-2 py-1 text-[10px] text-amber-200 flex items-center justify-between">
              <span className="truncate font-semibold">
                Sun–Thu {item.aboundVilla.sunThuPtsPerNight}pts · Lock-Off Ready
              </span>
              <span className="font-mono-tabular text-amber-300 shrink-0 ml-1">
                {item.aboundVilla.villaLayouts.length} layouts
              </span>
            </div>
          )}
          {allocation.widgetIds.has('DateFlexSparkline') && (
            <Interactive14DaySparkline curve={item.dateFlexCurve} basePrice={item.price} />
          )}
          {allocation.widgetIds.has('DualValuationLedger') && (
            <DualValuationLedgerRow item={item} />
          )}
          {allocation.widgetIds.has('TraitPhysicsRow') && (
            <TraitPhysicsSpecRow item={item} />
          )}
          {allocation.widgetIds.has('MiniNeighborhoodMap') && (
            <WalkTransitDriveMiniMap map={item.miniMap} />
          )}
        </div>

        {/* FOOTER TITLE, RATING, PRICE & PIN CTA */}
        <div className="shrink-0 space-y-1 pt-0.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="truncate text-[14px] font-semibold text-white leading-tight">
              {item.title}
            </h3>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-mono-tabular font-semibold text-amber-300 shrink-0">
              <Star className="h-3 w-3 fill-amber-300" />
              {item.rating.toFixed(2)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 truncate text-[11px] text-zinc-300">
              <MapPin className="h-3 w-3 text-amber-300 shrink-0" />
              <span className="truncate">{item.location}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono-tabular text-[14px] font-bold text-white">
                ${displayPrice.toLocaleString()}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickPin(item);
                }}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                  isPinned ? 'bg-emerald-400 text-[#090A0F]' : 'oasis-amber-btn'
                }`}
              >
                <Pin className="h-2.5 w-2.5" />
                {isPinned ? 'Pinned' : 'Pin'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
