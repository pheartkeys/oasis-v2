import React, { useEffect, useRef, useState } from 'react';
import {
  Check, ChevronLeft, ChevronRight, Compass, Images, Lock, MapPin, Maximize2, Minus, Pin, Plus, Star, Users, Wifi, X,
} from 'lucide-react';
import {
  type CardAttention,
  type LayoutRect,
  type MosaicItem,
  type VillaLayoutType,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useGestureStore } from '../../state/useGestureStore';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { actionRowsPx, CardActionIcons, CardActionRow, useCardActions } from './CardActionRow';
import { CardCommentsBridgePanel } from './CardCommentsBridgePanel';
import {
  AboundVillaSchedulePanel,
  DualValuationLedgerRow,
  Interactive14DaySparkline,
  TraitPhysicsSpecRow,
  WalkTransitDriveMiniMap,
} from './CardMicroWidgets';
import { cardTint, MemberPill, PHOTO_BTN, VerticalPill } from './cardLabels';
import { DecodedGlassImage } from './DecodedGlassImage';
import { Lod3CheckoutPanel } from './Lod3CheckoutPanel';
import { SponsoredCardBadge } from '../marketplace/SponsoredCardBadge';
import { OnTripLod3TransitStrip } from './OnTripCardWidgets';

export interface CardLod3WorkbenchProps {
  item: MosaicItem;
  rect: LayoutRect | null;
  effectiveCostMode: boolean;
  prevNeighbor: MosaicItem | null;
  nextNeighbor: MosaicItem | null;
  onShiftNeighbor: (itemId: string) => void;
  onOpenLod4: () => void;
  onPinSegment: (opts: {
    checkIn: string;
    checkOut: string;
    guests: number;
    selectedTierName: string;
    selectedVillaLayout?: VillaLayoutType;
    refundable: boolean;
    price: number;
  }) => void;
  onClose: () => void;
}

/** Every quick action a card in the mosaic can have. "Add to trip" and the days have their own places here. */
const QUICK_ACTIONS: Pick<CardAttention, 'actions' | 'rank'> = { actions: ['compare', 'ask_group', 'ask_oasis', 'shortlist', 'dismiss'], rank: 1 };

/**
 * Memoized LOD 3-Focus Liquid-Glass Reservation Workbench with lateral neighbor shifting,
 * Ring 1 Studio/1BR/2BR Lock-Off Sun-Thu vs. Fri-Sat schedules, and 1-notch clean wheel exit.
 */
export const CardLod3Workbench = React.memo(function CardLod3Workbench({
  item,
  effectiveCostMode,
  prevNeighbor,
  nextNeighbor,
  onShiftNeighbor,
  onOpenLod4,
  onPinSegment,
  onClose,
}: CardLod3WorkbenchProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [selectedTierIdx, setSelectedTierIdx] = useState(0);
  const [villaLayout, setVillaLayout] = useState<VillaLayoutType>('1BR');
  const [guests, setGuests] = useState(Math.min(4, item.specs.maxGuests));
  const [checkIn, setCheckIn] = useState(() => useSpatialStore.getState().tripDates.checkIn);
  const [checkOut, setCheckOut] = useState(() => useSpatialStore.getState().tripDates.checkOut);
  const [refundable, setRefundable] = useState(item.specs.refundable);
  const [photoIdx, setPhotoIdx] = useState(0);
  const onTrip = useTripRegistryStore((s) => s.viewMode) === 'on_trip';
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const convergence = useLayer5Store((s) => s.contexts[activeTripId]?.convergence);
  const actions = useCardActions(item, QUICK_ACTIONS, Infinity, actionRowsPx(1));
  const handlers = {
    item, isPinned: false, onQuickPin: () => {}, onAsk: onClose,
    isShortlisted: useGestureStore((s) => s.shortlistByTrip[activeTripId]?.includes(item.id) ?? false),
    isInCompareTray: useSpatialStore((s) => s.compareTrayIds.includes(item.id)),
    onToggleCompare: useSpatialStore((s) => s.toggleCompareTrayItem),
    onEliminate: () => {
      onClose();
      useLayer4Store.getState().eliminateItemScoped(item);
    },
  };

  useEffect(() => {
    setSelectedTierIdx(0);
    setPhotoIdx(0);
    setGuests(Math.min(4, item.specs.maxGuests));
  }, [item.id, item.specs.maxGuests]);

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.deltaY > 4) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [onClose]);

  const activeTier = item.specs.tiers[selectedTierIdx] ?? item.specs.tiers[0];
  const baseRate = effectiveCostMode ? item.effectiveCost : item.price;
  const computedTotal = Math.max(
    90,
    baseRate + (activeTier?.priceDelta ?? 0) + (refundable ? Math.round(baseRate * 0.06) : 0),
  );

  const glass = 'photo-glass rounded-3xl p-4';
  const nav = 'smoke fixed top-1/2 z-50 hidden h-11 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 text-[13px] text-ink hover:border-line-strong cursor-pointer xl:flex';

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title}: details and booking`}
      data-testid="lod3-workbench"
      className="fixed inset-0 z-40 flex items-center justify-center bg-night/45 p-4 pb-[calc(1rem+var(--reply))] backdrop-blur-sm sm:p-6 sm:pb-[calc(1.5rem+var(--reply))] lg:pb-[calc(92px+var(--message)+var(--reply))]"
      onClick={onClose}
    >
      {prevNeighbor && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShiftNeighbor(prevNeighbor.id);
          }}
          aria-label={`Previous: ${prevNeighbor.title}`}
          className={`${nav} left-3`}
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden max-w-[120px] truncate min-[1800px]:inline">{prevNeighbor.title}</span>
        </button>
      )}
      {nextNeighbor && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShiftNeighbor(nextNeighbor.id);
          }}
          aria-label={`Next: ${nextNeighbor.title}`}
          className={`${nav} right-3`}
        >
          <span className="hidden max-w-[120px] truncate min-[1800px]:inline">{nextNeighbor.title}</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        style={cardTint(item.vertical)}
        className="on-photo photo-card relative isolate flex max-h-full w-full max-w-[max(1180px,62vw)] flex-col overflow-hidden rounded-3xl lg:h-full lg:max-h-[max(52rem,78vh)]"
      >
        <DecodedGlassImage
          src={item.galleryUrls[photoIdx] ?? item.imageUrl}
          alt={item.title}
          fallbackGradient={item.fallbackGradient}
          widthPx={1160}
          className="-z-20"
        />
        <div aria-hidden="true" className="photo-shade pointer-events-none absolute inset-0 -z-10" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close workbench"
          className={`${PHOTO_BTN} absolute right-4 top-4 z-20 h-9 w-9 lg:right-[24.75rem]`}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="quiet-scroll flex min-h-0 flex-1 flex-col overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_23.5rem] lg:overflow-hidden">
          {/* THE PLACE: name at the top left, photo controls at the bottom, the photo clear in between */}
          <div className="flex shrink-0 flex-col justify-between gap-8 p-5 [text-shadow:0_1px_3px_rgb(0_0_0/0.5)] max-lg:min-h-[44vh] lg:min-h-0 lg:p-7 lg:pr-16">
            <div className="max-w-[33rem] pr-10 lg:pr-0">
              <div className="flex flex-wrap items-center gap-1.5 [text-shadow:none]">
                <VerticalPill vertical={item.vertical} />
                <MemberPill item={item} />
                <span className="inline-flex items-center gap-1 rounded-full bg-chip px-2 py-px text-[12px] font-semibold text-ink">
                  <Star className="h-3 w-3 fill-star text-star" />
                  {item.rating.toFixed(2)}
                </span>
                <SponsoredCardBadge itemId={item.id} compact={false} />
              </div>
              <h2 className="mt-3 text-[26px] font-medium leading-[1.12] tracking-[-0.01em] text-ink sm:text-[32px]">{item.title}</h2>
              <p className="mt-2 flex items-center gap-1.5 text-[14px] text-ink-soft">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {item.location}
              </p>
              <p className="mt-3 max-w-[30rem] text-[14px] leading-relaxed text-ink-soft">{item.summary}</p>
              <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-ink">
                <li className="inline-flex items-center gap-2"><Users className="h-[18px] w-[18px]" strokeWidth={1.5} />Up to {item.specs.maxGuests} guests</li>
                <li className="inline-flex items-center gap-2"><Maximize2 className="h-[18px] w-[18px]" strokeWidth={1.5} />{item.specs.sqft.toLocaleString()} sq ft</li>
                <li className="inline-flex items-center gap-2"><Wifi className="h-[18px] w-[18px]" strokeWidth={1.5} />{item.traitPhysics.wifiMbps} Mbps</li>
              </ul>
            </div>

            <div className="space-y-3 [text-shadow:none]">
              <div className="flex flex-wrap gap-1.5">
                {item.perkBadges.map((perk) => (
                  <span key={perk} className="rounded-full border border-line bg-chip px-2.5 py-0.5 text-[12px] text-ink">{perk}</span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pointer-coarse:gap-y-3" role="group" aria-label="Quick actions">
                <CardActionRow handlers={handlers} actions={actions} main={false} />
                <CardActionIcons handlers={handlers} actions={actions} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="photo-glass flex h-10 items-center gap-1 rounded-full px-3" role="group" aria-label="Photos">
                  <Images className="mr-1.5 h-4 w-4" strokeWidth={1.5} />
                  {item.galleryUrls.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      aria-label={`Photo ${idx + 1} of ${item.galleryUrls.length}`}
                      aria-pressed={idx === photoIdx}
                      onClick={() => setPhotoIdx(idx)}
                      className="group/dot flex h-10 w-7 cursor-pointer items-center"
                    >
                      <span className={`block h-1 w-full rounded-full ${idx === photoIdx ? 'bg-ink' : 'bg-ink/35 group-hover/dot:bg-ink/70'}`} />
                    </button>
                  ))}
                </div>
                <button type="button" onClick={onOpenLod4} className="photo-glass inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-ink hover:border-line-strong cursor-pointer">
                  <Compass className="h-4 w-4" strokeWidth={1.5} />
                  Look around in 360°
                </button>
              </div>
            </div>
          </div>

          {/* PANELS: separate sheets of glass inside the card's edge. The stack scrolls; total and actions stay put. */}
          <div className="flex min-h-0 flex-col gap-2.5 p-3 lg:pl-0">
            <div className={`quiet-scroll flex flex-col gap-2.5 rounded-3xl lg:min-h-0 lg:flex-1 lg:overflow-y-auto ${onTrip ? '*:order-2' : ''}`}>
              <section aria-label="Your stay" className={`${glass} order-none! space-y-3`}>
                <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-muted">
                  From
                  <span className="font-mono-tabular text-[28px] font-medium leading-none text-ink">${baseRate.toLocaleString()}</span>
                  {effectiveCostMode && item.price > baseRate && <s className="font-mono-tabular">${item.price.toLocaleString()}</s>}
                  <span className="lg:ml-auto">{effectiveCostMode ? 'after perks' : 'list price'}</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="cap block">Check in</span>
                    <input
                      type="date"
                      value={checkIn}
                      onChange={(e) => {
                        setCheckIn(e.target.value);
                        if (e.target.value > checkOut) setCheckOut(e.target.value);
                      }}
                      className="photo-field font-mono-tabular"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="cap block">Check out</span>
                    <input type="date" value={checkOut} min={checkIn} onChange={(e) => setCheckOut(e.target.value)} className="photo-field font-mono-tabular" />
                  </label>
                  <div className="space-y-1">
                    <span className="cap block">Guests</span>
                    <div className="photo-field justify-between font-mono-tabular">
                      <button type="button" aria-label="Fewer guests" onClick={() => setGuests((g) => Math.max(1, g - 1))} className="-ml-1.5 rounded-full p-1.5 hover:bg-ink/10 cursor-pointer">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span>{guests}</span>
                      <button type="button" aria-label="More guests" onClick={() => setGuests((g) => Math.min(item.specs.maxGuests, g + 1))} className="-mr-1.5 rounded-full p-1.5 hover:bg-ink/10 cursor-pointer">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <label className="space-y-1">
                    <span className="cap block">Cancellation</span>
                    <span className="photo-field cursor-pointer gap-2">
                      <input type="checkbox" checked={refundable} onChange={(e) => setRefundable(e.target.checked)} className="h-3.5 w-3.5 accent-white" />
                      Free to cancel
                    </span>
                  </label>
                </div>
                <div className="space-y-1">
                  <span className="cap block">Room</span>
                  {item.specs.tiers.map((tier, idx) => (
                    <button
                      key={tier.id}
                      type="button"
                      aria-pressed={idx === selectedTierIdx}
                      title={tier.perks.join(', ')}
                      onClick={() => setSelectedTierIdx(idx)}
                      className={`photo-field cursor-pointer gap-2 text-left ${idx === selectedTierIdx ? 'border-ink/70! bg-ink/15!' : ''}`}
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{tier.name}</span>
                      <span className="shrink-0 text-[12px] text-ink-soft">{tier.remaining} left</span>
                      <span className="w-12 shrink-0 text-right font-mono-tabular">
                        {tier.priceDelta >= 0 ? `+$${tier.priceDelta}` : `-$${Math.abs(tier.priceDelta)}`}
                      </span>
                    </button>
                  ))}
                  {activeTier && activeTier.perks.length > 0 && (
                    <p className="flex items-center gap-1.5 pt-0.5 text-[12px] text-ink-soft">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{activeTier.perks.join(' · ')}</span>
                    </p>
                  )}
                </div>
              </section>

              <Lod3CheckoutPanel item={item} villaLayout={villaLayout} onSelectVillaLayout={setVillaLayout}>
                <DualValuationLedgerRow item={item} />
                <Interactive14DaySparkline curve={item.dateFlexCurve} basePrice={item.price} />
              </Lod3CheckoutPanel>

              <section className={`${glass} space-y-2 ${onTrip ? 'order-1!' : ''}`}>
                <h3 className="cap">Getting around</h3>
                {onTrip && <OnTripLod3TransitStrip item={item} />}
                <WalkTransitDriveMiniMap map={item.miniMap} />
                <TraitPhysicsSpecRow item={item} />
                {convergence && convergence.legs.length > 1 && (
                  <p className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink-soft">
                    <span className="block font-semibold text-sky-800">Everyone's flights: {convergence.lod2bBadgeLabel}</span>
                    <span className="font-mono-tabular">{convergence.legs.map((l) => `${l.originIata} to ${l.destIata}`).join(' · ')}</span>
                  </p>
                )}
              </section>

              <AboundVillaSchedulePanel item={item} villaLayout={villaLayout} onSelectLayout={setVillaLayout} />
              <CardCommentsBridgePanel item={item} />
            </div>

            <div className="photo-glass sticky z-10 shrink-0 space-y-2.5 rounded-3xl p-3.5 max-lg:bottom-0 max-lg:-mx-3 max-lg:-mb-3 max-lg:rounded-b-none lg:static">
              <div className="flex items-baseline justify-between px-0.5">
                <span className="text-[13px] text-muted">{effectiveCostMode ? 'Total after perks' : 'Total'}</span>
                <span className="font-mono-tabular text-[22px] font-semibold leading-none text-ink">${computedTotal.toLocaleString()}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPinSegment({
                      checkIn,
                      checkOut,
                      guests,
                      selectedTierName: activeTier?.name ?? 'Standard Rate',
                      selectedVillaLayout: item.aboundVilla ? villaLayout : undefined,
                      refundable,
                      price: computedTotal,
                    })
                  }
                  className="btn-glass inline-flex h-10 items-center justify-center gap-1.5 text-[13px] cursor-pointer"
                >
                  <Pin className="h-4 w-4" strokeWidth={1.5} />
                  Add to trip
                </button>
                <button type="button" onClick={() => useLayer4Store.getState().openTier3Modal(item.id)} className="btn-primary inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap text-[13px] cursor-pointer">
                  Review and book
                  <Lock className="h-3.5 w-3.5 opacity-80" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
