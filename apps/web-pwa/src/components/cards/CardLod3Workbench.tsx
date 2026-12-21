import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Pin,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  VERTICAL_LABELS,
  type LayoutRect,
  type MosaicItem,
  type VillaLayoutType,
} from '@oasis/shared';
import {
  DualValuationLedgerRow,
  Interactive14DaySparkline,
  TraitPhysicsSpecRow,
  WalkTransitDriveMiniMap,
} from './CardMicroWidgets';
import { DecodedGlassImage } from './DecodedGlassImage';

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
  const [checkIn, setCheckIn] = useState('2026-07-12');
  const [checkOut, setCheckOut] = useState('2026-07-17');
  const [refundable, setRefundable] = useState(item.specs.refundable);
  const [photoIdx, setPhotoIdx] = useState(0);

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
  const villaSchedule = item.aboundVilla?.unitSchedules[villaLayout];

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} LOD 3 Workbench`}
      data-testid="lod3-workbench"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090A0F]/75 backdrop-blur-xl p-4 sm:p-6"
      onClick={onClose}
    >
      {prevNeighbor && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShiftNeighbor(prevNeighbor.id);
          }}
          className="hidden xl:flex items-center gap-1.5 fixed left-4 top-1/2 -translate-y-1/2 z-50 oasis-glass rounded-full px-3 py-2 text-xs text-zinc-200 hover:border-amber-400/50 cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4 text-amber-400" />
          <span className="max-w-[120px] truncate">{prevNeighbor.title}</span>
        </button>
      )}
      {nextNeighbor && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShiftNeighbor(nextNeighbor.id);
          }}
          className="hidden xl:flex items-center gap-1.5 fixed right-4 top-1/2 -translate-y-1/2 z-50 oasis-glass rounded-full px-3 py-2 text-xs text-zinc-200 hover:border-amber-400/50 cursor-pointer"
        >
          <span className="max-w-[120px] truncate">{nextNeighbor.title}</span>
          <ChevronRight className="h-4 w-4 text-amber-400" />
        </button>
      )}

      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass relative grid max-h-[88vh] w-full max-w-[1040px] grid-cols-1 lg:grid-cols-12 overflow-hidden rounded-[22px]"
      >
        {/* LEFT COLUMN: GALLERY + TRAIT PHYSICS + SPARKLINE */}
        <div className="lg:col-span-6 flex flex-col gap-3 p-5 overflow-y-auto oasis-scroll border-b lg:border-b-0 lg:border-r border-white/10">
          <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-white/12">
            <DecodedGlassImage
              src={item.galleryUrls[photoIdx] ?? item.imageUrl}
              alt={item.title}
              fallbackGradient={item.fallbackGradient}
            />
            <div className="relative z-10 flex h-full flex-col justify-between p-3">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-[#090A0F]/80 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-400/35">
                  LOD 3 · {VERTICAL_LABELS[item.vertical]} · Ring {item.ring}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#090A0F]/80 px-2.5 py-0.5 text-[11px] font-mono-tabular text-amber-300 border border-white/12">
                  <Star className="h-3 w-3 fill-amber-300" />
                  {item.rating.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {item.galleryUrls.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setPhotoIdx(idx)}
                    className={`h-1.5 flex-1 rounded-full cursor-pointer ${
                      idx === photoIdx ? 'bg-amber-400' : 'bg-white/30'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-[20px] font-bold text-white leading-tight">{item.title}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-[12px] text-zinc-300">
              <MapPin className="h-3.5 w-3.5 text-amber-400" />
              {item.location} · {item.specs.sqft.toLocaleString()} sq ft · Up to {item.specs.maxGuests} guests
            </p>
            <p className="mt-2 text-[12px] leading-relaxed text-zinc-300">{item.summary}</p>
          </div>

          <DualValuationLedgerRow item={item} />
          <TraitPhysicsSpecRow item={item} />
          <Interactive14DaySparkline curve={item.dateFlexCurve} basePrice={item.price} />
          <WalkTransitDriveMiniMap map={item.miniMap} />
        </div>

        {/* RIGHT COLUMN: TIER / VILLA SCHEDULE + PIN & LOD 4 */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-4 p-5 overflow-y-auto oasis-scroll">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
                Live Selection & Configuration
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close workbench"
                className="rounded-full bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {item.aboundVilla && villaSchedule && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-amber-200">
                    MVC Abound Club Point Schedule ({item.aboundVilla.homeResortBrand})
                  </span>
                  <span className="font-mono-tabular text-amber-300">$0.8148/pt baseline</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {item.aboundVilla.villaLayouts.map((layoutName) => (
                    <button
                      key={layoutName}
                      type="button"
                      onClick={() => setVillaLayout(layoutName)}
                      className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold border cursor-pointer ${
                        villaLayout === layoutName
                          ? 'bg-amber-400 text-[#090A0F] border-amber-300'
                          : 'bg-black/45 text-zinc-200 border-white/12'
                      }`}
                    >
                      {layoutName}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                  <div className="rounded-lg bg-black/50 p-2 border border-white/10">
                    <div className="text-zinc-400 text-[10px]">Sun–Thu / night</div>
                    <div className="text-emerald-300 font-bold">
                      {villaSchedule.sunThuPts} pts (~${Math.round(villaSchedule.sunThuPts * ABOUND_MAINTENANCE_COST_PER_PT)})
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/50 p-2 border border-white/10">
                    <div className="text-zinc-400 text-[10px]">Fri–Sat / night</div>
                    <div className="text-amber-300 font-bold">
                      {villaSchedule.friSatPts} pts (~${Math.round(villaSchedule.friSatPts * ABOUND_MAINTENANCE_COST_PER_PT)})
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-zinc-300">Room / Suite Tier</div>
              {item.specs.tiers.map((tier, idx) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setSelectedTierIdx(idx)}
                  className={`w-full rounded-xl p-3 text-left border transition cursor-pointer ${
                    idx === selectedTierIdx
                      ? 'bg-amber-400/12 border-amber-400/55'
                      : 'bg-black/45 border-white/12 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-white">{tier.name}</span>
                    <span className="font-mono-tabular text-[12px] text-amber-300">
                      {tier.priceDelta >= 0 ? `+$${tier.priceDelta}` : `-$${Math.abs(tier.priceDelta)}`}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-zinc-300">
                    {tier.perks.map((p) => (
                      <span key={p} className="rounded-full bg-white/10 px-2 py-0.5">{p}</span>
                    ))}
                    <span className="ml-auto text-emerald-300">{tier.remaining} left</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <label className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                <span className="text-zinc-400 text-[10px]">Check-In</span>
                <input
                  type="date"
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="bg-transparent text-white font-mono-tabular outline-none"
                />
              </label>
              <label className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                <span className="text-zinc-400 text-[10px]">Check-Out</span>
                <input
                  type="date"
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="bg-transparent text-white font-mono-tabular outline-none"
                />
              </label>
              <div className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col justify-between">
                <span className="text-zinc-400 text-[10px] inline-flex items-center gap-1">
                  <Users className="h-3 w-3" /> Guests
                </span>
                <div className="flex items-center justify-between font-mono-tabular text-white">
                  <button
                    type="button"
                    onClick={() => setGuests((g) => Math.max(1, g - 1))}
                    className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                  >
                    -
                  </button>
                  <span>{guests}</span>
                  <button
                    type="button"
                    onClick={() => setGuests((g) => Math.min(item.specs.maxGuests, g + 1))}
                    className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl bg-black/45 border border-white/12 px-3 py-2 text-[12px] cursor-pointer">
              <span className="inline-flex items-center gap-2 text-zinc-200">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Flexible Refundable Rate
              </span>
              <input
                type="checkbox"
                checked={refundable}
                onChange={(e) => setRefundable(e.target.checked)}
                className="accent-amber-400 h-4 w-4"
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-white/10">
            <div className="flex items-baseline justify-between">
              <span className="text-[12px] text-zinc-400">
                {effectiveCostMode ? 'Estimated Net Effective Rate' : 'Retail Rate'}
              </span>
              <span className="font-mono-tabular text-[20px] font-bold text-white">
                ${computedTotal.toLocaleString()}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenLod4}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-2.5 text-[12px] font-semibold text-white cursor-pointer"
              >
                <Compass className="h-4 w-4 text-amber-400" />
                360° & Floorplan (LOD 4)
              </button>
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
                className="oasis-amber-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] cursor-pointer"
              >
                <Pin className="h-4 w-4" />
                Pin to TripDock
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
