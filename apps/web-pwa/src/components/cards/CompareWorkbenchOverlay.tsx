import React, { useEffect, useMemo, useRef } from 'react';
import { ArrowLeftRight, Compass, Pin, Star, X } from 'lucide-react';
import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  type MosaicItem,
} from '@oasis/shared';
import { useSpatialStore } from '../../state/useSpatialStore';
import { cardTint, MemberPill, PHOTO_BTN, VerticalPill } from './cardLabels';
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
  const two = compared.length === 2;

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
      label: 'What you pay',
      render: (it) => ({
        text: `$${it.effectiveCost.toLocaleString()} after perks`,
        sub: `List $${it.price.toLocaleString()} · Fee $${it.mandatoryLocalFee}`,
        winner: it.effectiveCost === bestNetCost,
      }),
    },
    {
      label: 'With points',
      render: (it) =>
        it.ring === 1 && it.aboundVilla
          ? {
              text: `${it.aboundVilla.sunThuPtsPerNight} / ${it.aboundVilla.friSatPtsPerNight} pts`,
              sub: `Club points, about $${Math.round(it.aboundVilla.sunThuPtsPerNight * ABOUND_MAINTENANCE_COST_PER_PT)} a night`,
              winner: true,
            }
          : it.ring === 2 && it.bonvoyBridge
            ? {
                text: `${Math.round(it.bonvoyBridge.pointsPerNight / 1000)}k Bonvoy pts`,
                sub: '5th night free',
              }
            : {
                text: 'Cash only',
                sub: it.perkBadges.slice(0, 2).join(' · '),
              },
    },
    {
      label: 'Best date and refunds',
      render: (it) => {
        const minCurve = Math.min(...it.dateFlexCurve.map((p) => p.price));
        return {
          text: `From $${minCurve.toLocaleString()}`,
          sub: it.specs.refundable ? 'Refundable' : 'Not refundable',
          winner: minCurve === bestFlexMin,
        };
      },
    },
    {
      label: 'Getting around',
      render: (it) => ({
        text: `${it.miniMap.walkMin}min walk · ${it.miniMap.transitMin}min transit`,
        sub: `${it.miniMap.driveMin}min drive · ${it.durationHours}h flight`,
        winner: it.miniMap.walkMin === bestWalk,
      }),
    },
    {
      label: 'Access and Wi-Fi',
      render: (it) => ({
        text: `${it.traitPhysics.wifiMbps} Mbps · ${it.traitPhysics.stepFreeDoorWidthIn}" door`,
        sub: `${it.traitPhysics.rollInShower ? 'Roll-in shower' : 'Step into bath'} · ${it.traitPhysics.cabinPetMaxLbs > 0 ? `Pet ≤${it.traitPhysics.cabinPetMaxLbs}lb` : 'No pets'}`,
        winner: it.traitPhysics.wifiMbps === bestWifi,
      }),
    },
    {
      label: 'Rating and fit',
      render: (it) => {
        const rect = layout.rectsById[it.id];
        return {
          text: `${it.rating.toFixed(2)}★ · fit ${(rect?.priorityScore ?? it.basePriority).toFixed(2)}`,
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
      aria-label="Compare side by side"
      data-testid="compare-workbench"
      className="fixed inset-0 z-40 flex items-center justify-center bg-night/45 p-4 pb-[calc(1rem+var(--reply))] backdrop-blur-sm sm:p-6 sm:pb-[calc(1.5rem+var(--reply))]"
      onClick={onExitToGrid}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className={`on-photo quiet-scroll grid max-h-full w-full max-w-[max(1240px,64vw)] gap-3 overflow-y-auto rounded-3xl ${
          two ? 'grid-cols-2 lg:grid-cols-[minmax(0,1fr)_25rem_minmax(0,1fr)]' : 'grid-cols-3'
        }`}
      >
        {compared.map((item, slotIdx) => (
          <article
            key={item.id}
            style={cardTint(item.vertical)}
            className={`photo-card relative isolate flex min-h-80 flex-col justify-between overflow-hidden rounded-3xl ${slotIdx > 0 ? 'lg:order-3' : ''}`}
          >
            <DecodedGlassImage src={item.imageUrl} alt={item.title} fallbackGradient={item.fallbackGradient} widthPx={two ? 900 : 640} className="-z-10" />
            <div className="flex flex-wrap items-center gap-1.5 p-3">
              <VerticalPill vertical={item.vertical} />
              <MemberPill item={item} />
              <span className="inline-flex items-center gap-1 rounded-full bg-chip px-2 py-px text-[12px] font-semibold text-ink">
                <Star className="h-3 w-3 fill-star text-star" />
                {item.rating.toFixed(2)}
              </span>
              <SponsoredCardBadge itemId={item.id} compact />
            </div>

            <div className="photo-fade space-y-2 p-2.5 pt-1 sm:p-4 sm:pt-1">
              <h3 className="text-[15px] font-medium leading-tight text-ink [overflow-wrap:anywhere] sm:text-[21px]">{item.title}</h3>
              <p className="text-[13px] text-ink-soft">{item.location}</p>
              <p className="hidden text-[13px] leading-relaxed text-ink-soft lg:line-clamp-3">{item.summary}</p>
              {!isOverrideMode && (
                <select
                  aria-label={`Swap candidate ${slotIdx + 1}`}
                  value={item.id}
                  onChange={(e) => swapCompareItem(slotIdx, e.target.value)}
                  className="photo-field text-[12px]!"
                >
                  <option value={item.id}>Keep: {item.title}</option>
                  {swapCandidates
                    .filter((c) => !compareItemIds.includes(c.id))
                    .map((cand) => (
                      <option key={cand.id} value={cand.id}>
                        Swap for {cand.title}
                      </option>
                    ))}
                </select>
              )}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onInspect360(item.id)}
                  className="btn-glass inline-flex h-9 flex-1 items-center justify-center gap-1.5 px-2 text-[13px] cursor-pointer"
                >
                  <Compass className="h-3.5 w-3.5" /> 360°
                </button>
                <button
                  type="button"
                  onClick={() => (isOverrideMode && onSelectOverrideWinner ? onSelectOverrideWinner(item) : onPinWinner(item))}
                  className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-[13px] cursor-pointer"
                >
                  <Pin className="h-3.5 w-3.5 max-sm:hidden" /> {isOverrideMode ? 'Use this plan' : 'Add to trip'}
                </button>
              </div>
            </div>
          </article>
        ))}

        {/* With two cards the answers sit between them; otherwise they run underneath. */}
        <div
          className={`photo-glass col-span-full rounded-3xl bg-[rgb(15_22_29/0.72)]! p-3 sm:p-4 ${two ? 'lg:order-2 lg:col-span-1' : 'order-last'}`}
        >
          <div className="sticky top-0 z-10 -mx-3 -mt-3 flex items-center justify-between gap-2 rounded-t-[26px] bg-[rgb(15_22_29/0.92)] px-3 py-3 sm:-mx-4 sm:-mt-4 sm:px-4">
            <h2 className="inline-flex items-center gap-2 text-[17px] font-medium text-ink">
              <ArrowLeftRight className="h-4 w-4" strokeWidth={1.5} />
              {overrideTitle ?? `Compare ${compared.length}`}
            </h2>
            <button
              type="button"
              onClick={onExitToGrid}
              aria-label="Exit compare matrix"
              title="Back to the cards (Esc)"
              className={PHOTO_BTN}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {rows.map((row) => (
            <div key={row.label} role="group" aria-label={row.label} className="mt-2 border-t border-line pt-2">
              <div className="cap text-center">{row.label}</div>
              <div className="mt-1 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${compared.length}, minmax(0, 1fr))` }}>
                {compared.map((item) => {
                  const cell = row.render(item);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border px-2 py-1 text-center ${cell.winner ? 'border-emerald-700/60 bg-emerald-50' : 'border-transparent'}`}
                    >
                      <span className="sr-only">{item.title}: </span>
                      <div className="font-mono-tabular text-[13px] font-semibold text-ink">
                        {cell.text}
                        {cell.winner && <span className="sr-only"> (best)</span>}
                      </div>
                      {cell.sub && <div className="text-[12px] leading-snug text-muted">{cell.sub}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
