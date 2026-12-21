import React, { useEffect, useMemo, useRef } from 'react';
import { ArrowLeftRight, Compass, Pin, Star, X } from 'lucide-react';
import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  VERTICAL_LABELS,
  type MosaicItem,
} from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import { DecodedGlassImage } from './DecodedGlassImage';
import { SponsoredCardBadge } from '../marketplace/SponsoredCardBadge';

export interface CompareWorkbenchOverlayProps {
  swapCandidates: MosaicItem[];
  overrideItems?: MosaicItem[] | null;
  overrideTitle?: string;
  onSelectOverrideWinner?: (item: MosaicItem) => void;
  onExitToGrid: () => void;
  onInspect360: (itemId: string) => void;
  onPinWinner: (item: MosaicItem) => void;
}

/**
 * Memoized LOD 3-Compare 2-3 Column Head-to-Head Compare Matrix (6 rows)
 * with Swap Candidate pickers, Audible A/B virtual-item comparison, and 1-notch clean outward wheel / Esc exit.
 */
export const CompareWorkbenchOverlay = React.memo(function CompareWorkbenchOverlay({
  swapCandidates,
  overrideItems,
  overrideTitle,
  onSelectOverrideWinner,
  onExitToGrid,
  onInspect360,
  onPinWinner,
}: CompareWorkbenchOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const compareItemIds = useSpatialStore((s) => s.compareItemIds);
  const items = useSpatialStore((s) => s.items);
  const layout = useSpatialStore((s) => s.layout);
  const swapCompareItem = useSpatialStore((s) => s.swapCompareItem);

  const isOverrideMode = Boolean(overrideItems && overrideItems.length >= 2);
  const compared = useMemo(() => {
    if (overrideItems && overrideItems.length >= 2) return overrideItems.slice(0, 3);
    const byId = new Map(items.map((it) => [it.id, it]));
    return compareItemIds
      .map((id) => byId.get(id))
      .filter((it): it is MosaicItem => Boolean(it))
      .slice(0, 3);
  }, [compareItemIds, items, overrideItems]);

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.deltaY > 4) {
        e.preventDefault();
        e.stopPropagation();
        onExitToGrid();
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [onExitToGrid]);

  if (compared.length < 2) return null;

  const bestNetCost = Math.min(...compared.map((c) => c.effectiveCost));
  const bestRating = Math.max(...compared.map((c) => c.rating));
  const bestWifi = Math.max(...compared.map((c) => c.traitPhysics.wifiMbps));
  const bestWalk = Math.min(...compared.map((c) => c.miniMap.walkMin));
  const bestFlexMin = Math.min(...compared.map((c) => Math.min(...c.dateFlexCurve.map((p) => p.price))));

  const rows: Array<{
    label: string;
    render: (item: MosaicItem) => { text: string; sub?: string; winner?: boolean };
  }> = [
    {
      label: '1. Net Effective Cost & Fees',
      render: (it) => ({
        text: `$${it.effectiveCost.toLocaleString()} net`,
        sub: `Retail $${it.price.toLocaleString()} · Fee $${it.mandatoryLocalFee}`,
        winner: it.effectiveCost === bestNetCost,
      }),
    },
    {
      label: '2. Three-Ring / Point Valuation',
      render: (it) =>
        it.ring === 1 && it.aboundVilla
          ? {
              text: `${it.aboundVilla.sunThuPtsPerNight} / ${it.aboundVilla.friSatPtsPerNight} pts`,
              sub: `Ring 1 Abound (~$${Math.round(it.aboundVilla.sunThuPtsPerNight * ABOUND_MAINTENANCE_COST_PER_PT)}/nt)`,
              winner: true,
            }
          : it.ring === 2 && it.bonvoyBridge
            ? {
                text: `${Math.round(it.bonvoyBridge.pointsPerNight / 1000)}k Bonvoy pts`,
                sub: 'Ring 2 · 5th Night Free + Linked Elite',
              }
            : {
                text: 'Open-Market Cash',
                sub: it.perkBadges.slice(0, 2).join(' · '),
              },
    },
    {
      label: '3. 14d Date-Flex & Refundability',
      render: (it) => {
        const minCurve = Math.min(...it.dateFlexCurve.map((p) => p.price));
        return {
          text: `Floor $${minCurve.toLocaleString()}`,
          sub: it.specs.refundable ? 'Refundable flexible rate' : 'Restricted fare',
          winner: minCurve === bestFlexMin,
        };
      },
    },
    {
      label: '4. Location Isochrone & Transit',
      render: (it) => ({
        text: `${it.miniMap.walkMin}m walk · ${it.miniMap.transitMin}m transit`,
        sub: `${it.miniMap.driveMin}m drive · ${it.durationHours}h flight`,
        winner: it.miniMap.walkMin === bestWalk,
      }),
    },
    {
      label: '5. Trait Physics & Clearances',
      render: (it) => ({
        text: `${it.traitPhysics.wifiMbps} Mbps · ${it.traitPhysics.stepFreeDoorWidthIn}" door`,
        sub: `${it.traitPhysics.rollInShower ? 'Roll-in shower' : 'Curbed bath'} · ${it.traitPhysics.cabinPetMaxLbs > 0 ? `Pet ≤${it.traitPhysics.cabinPetMaxLbs}lb` : 'No pets'}`,
        winner: it.traitPhysics.wifiMbps === bestWifi,
      }),
    },
    {
      label: '6. Rating & Salience Fit',
      render: (it) => {
        const rect = layout.rectsById[it.id];
        return {
          text: `${it.rating.toFixed(2)}★ · Score ${(rect?.priorityScore ?? it.basePriority).toFixed(2)}`,
          sub: rect?.attributions.slice(0, 2).map((a) => a.label).join(' · ') || it.specs.style,
          winner: it.rating === bestRating,
        };
      },
    },
  ];

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="LOD 3 Compare Workbench Matrix"
      data-testid="compare-workbench"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4 sm:p-6"
      onClick={onExitToGrid}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex max-h-[90vh] w-full max-w-[1160px] flex-col overflow-hidden rounded-[22px]"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5 bg-[#090A0F]/65">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400 px-2.5 py-0.5 text-[11px] font-bold text-[#090A0F]">
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {overrideTitle ?? `LOD 3 · Compare Matrix (${compared.length})`}
            </span>
            <span className="text-[12px] text-zinc-400">
              Zoom out 1 notch or press Esc to return to LOD 2B Grid
            </span>
          </div>
          <button
            type="button"
            onClick={onExitToGrid}
            aria-label="Exit compare matrix"
            className="rounded-full bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* MATRIX BODY */}
        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: `200px repeat(${compared.length}, minmax(0, 1fr))` }}
          >
            <div className="flex flex-col justify-end pb-2 text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              Candidates
            </div>
            {compared.map((item, slotIdx) => (
              <div
                key={item.id}
                className="rounded-2xl overflow-hidden border border-white/12 bg-black/50 flex flex-col"
              >
                <div className="relative h-28 w-full">
                  <DecodedGlassImage
                    src={item.imageUrl}
                    alt={item.title}
                    fallbackGradient={item.fallbackGradient}
                  />
                  <div className="relative z-10 flex h-full flex-col justify-between p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-[#090A0F]/80 px-2 py-0.5 text-[10px] text-zinc-200 border border-white/12">
                        {VERTICAL_LABELS[item.vertical]} · R{item.ring}
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#090A0F]/80 px-2 py-0.5 text-[10px] font-mono-tabular text-amber-300">
                        <Star className="h-2.5 w-2.5 fill-amber-300" />
                        {item.rating.toFixed(2)}
                      </span>
                    </div>
                    <div className="truncate text-[13px] font-bold text-white">{item.title}</div>
                  </div>
                </div>
                <div className="p-2.5 space-y-2">
                  <SponsoredCardBadge itemId={item.id} compact />
                  {!isOverrideMode && (
                    <select
                      aria-label={`Swap candidate ${slotIdx + 1}`}
                      value={item.id}
                      onChange={(e) => swapCompareItem(slotIdx, e.target.value)}
                      className="w-full rounded-lg bg-[#090A0F] border border-white/12 px-2 py-1 text-[11px] text-zinc-200 outline-none"
                    >
                      <option value={item.id}>Keep: {item.title}</option>
                      {swapCandidates
                        .filter((c) => !compareItemIds.includes(c.id))
                        .map((cand) => (
                          <option key={cand.id} value={cand.id}>
                            Swap → {cand.title}
                          </option>
                        ))}
                    </select>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onInspect360(item.id)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 py-1.5 text-[11px] text-zinc-100 cursor-pointer"
                    >
                      <Compass className="h-3 w-3 text-amber-400" /> 360°
                    </button>
                    <button
                      type="button"
                      onClick={() => (isOverrideMode && onSelectOverrideWinner ? onSelectOverrideWinner(item) : onPinWinner(item))}
                      className="oasis-amber-btn inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] cursor-pointer"
                    >
                      <Pin className="h-3 w-3" /> {isOverrideMode ? 'Apply Audible' : 'Pin Winner'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* 6 COMPARISON ROWS */}
          <div className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.label}
                className="grid gap-3 items-stretch"
                style={{ gridTemplateColumns: `200px repeat(${compared.length}, minmax(0, 1fr))` }}
              >
                <div className="flex items-center rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 text-[11px] font-semibold text-zinc-300">
                  {row.label}
                </div>
                {compared.map((item) => {
                  const cell = row.render(item);
                  return (
                    <div
                      key={`${row.label}-${item.id}`}
                      className={`rounded-xl px-3 py-2 border ${
                        cell.winner
                          ? 'bg-emerald-500/12 border-emerald-400/40'
                          : 'bg-black/40 border-white/10'
                      }`}
                    >
                      <div className="text-[12px] font-semibold font-mono-tabular text-white">
                        {cell.text}
                      </div>
                      {cell.sub && (
                        <div className="mt-0.5 text-[10.5px] text-zinc-400 truncate">{cell.sub}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});
