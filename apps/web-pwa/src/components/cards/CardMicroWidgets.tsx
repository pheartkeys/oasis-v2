import React, { useState } from 'react';
import { Accessibility, PawPrint, Plus, Sparkles, Wifi, X } from 'lucide-react';
import {
  ABOUND_MAINTENANCE_COST_PER_PT,
  type AttributionChip,
  type DateFlexPoint,
  type MiniMapAnchorData,
  type MosaicItem,
  type SalienceDimensionKey,
} from '@oasis/shared';

export function ScrubbablePhotoFilmstrip({
  galleryUrls,
  activeIdx,
  onSelectIdx,
}: {
  galleryUrls: string[];
  activeIdx: number;
  onSelectIdx: (idx: number) => void;
}) {
  if (galleryUrls.length < 2) return null;
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
        onSelectIdx(Math.floor(ratio * galleryUrls.length));
      }}
      className="flex h-[26px] items-center gap-1.5"
    >
      <span className="shrink-0 rounded-full bg-chip px-1.5 fine font-medium text-ink">
        {activeIdx + 1}/{galleryUrls.length}
      </span>
      <div className="flex flex-1 items-center gap-1">
        {galleryUrls.map((url, idx) => (
          <button
            key={`${url}-${idx}`}
            type="button"
            aria-label={`Photo view ${idx + 1}`}
            onClick={() => onSelectIdx(idx)}
            className={`h-1.5 flex-1 rounded-full shadow-lift transition-colors cursor-pointer ${
              idx === activeIdx ? 'bg-ink' : 'bg-ink/45 hover:bg-ink/80'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function Interactive14DaySparkline({
  curve,
  basePrice,
}: {
  curve: DateFlexPoint[];
  basePrice: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (curve.length < 2) return null;

  const minP = Math.min(...curve.map((c) => c.price));
  const maxP = Math.max(...curve.map((c) => c.price));
  const span = Math.max(1, maxP - minP);
  const active = hoveredIdx !== null ? curve[hoveredIdx] : null;
  const savings = active ? basePrice - active.price : basePrice - minP;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-lg bg-surface border border-line px-2 py-1.5 space-y-1"
    >
      <div className="flex items-center justify-between fine">
        <span className="text-muted">{active ? active.label : 'Price by start date'}</span>
        <span className="font-mono-tabular font-semibold text-emerald-800">
          {active
            ? `$${active.price.toLocaleString()}`
            : savings > 0
              ? `Up to $${savings.toLocaleString()} less`
              : `From $${minP.toLocaleString()}`}
        </span>
      </div>
      <svg viewBox="0 0 138 24" preserveAspectRatio="none" className="h-6 w-full text-ink">
        {curve.map((pt, idx) => {
          const h = 5 + ((pt.price - minP) / span) * 18;
          const isCheapest = pt.price === minP;
          const isHover = hoveredIdx === idx;
          return (
            <rect
              key={pt.offsetDays}
              x={idx * 10}
              y={24 - h}
              width={7.5}
              height={h}
              rx={1.5}
              fill={isCheapest && !isHover ? '#34d399' : 'currentColor'}
              fillOpacity={isHover || isCheapest ? 1 : 0.42}
              className="cursor-pointer transition-colors"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function WalkTransitDriveMiniMap({ map }: { map: MiniMapAnchorData }) {
  const [mode, setMode] = useState<'walk' | 'transit' | 'drive'>('walk');
  const activeMin = mode === 'walk' ? map.walkMin : mode === 'transit' ? map.transitMin : map.driveMin;
  const radius = mode === 'walk' ? 14 : mode === 'transit' ? 22 : 30;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-lg bg-surface border border-line p-1.5 space-y-1"
    >
      <div className="flex items-center justify-between gap-1 fine">
        <span className="truncate text-ink-soft">
          {map.centerLabel}, <strong className="font-mono-tabular text-ink">{activeMin} min</strong>
        </span>
        <div className="flex items-center gap-0.5 rounded-full bg-ink/[0.06] p-0.5">
          {(['walk', 'transit', 'drive'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-full px-1.5 py-0.5 fine capitalize cursor-pointer ${
                mode === m ? 'bg-on text-on-ink font-semibold' : 'text-ink-soft'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <svg viewBox="0 0 100 38" className="mini-map h-9 w-full rounded border border-line bg-sunk text-ink">
        <line x1="0" y1="13" x2="100" y2="13" stroke="currentColor" strokeOpacity="0.16" strokeWidth="0.6" />
        <line x1="0" y1="26" x2="100" y2="26" stroke="currentColor" strokeOpacity="0.16" strokeWidth="0.6" />
        <line x1="33" y1="0" x2="33" y2="38" stroke="currentColor" strokeOpacity="0.16" strokeWidth="0.6" />
        <line x1="66" y1="0" x2="66" y2="38" stroke="currentColor" strokeOpacity="0.16" strokeWidth="0.6" />
        <circle
          cx={map.anchorX}
          cy={map.anchorY * 0.38}
          r={radius * 0.48}
          fill="currentColor"
          fillOpacity="0.12"
          stroke="currentColor"
          strokeDasharray="2 2"
          strokeWidth="0.7"
        />
        {map.pois.map((poi) => (
          <g key={poi.name}>
            <line
              x1={map.anchorX}
              y1={map.anchorY * 0.38}
              x2={poi.x}
              y2={poi.y * 0.38}
              stroke="#7dabc8"
              strokeWidth="0.7"
            />
            <circle
              cx={poi.x}
              cy={poi.y * 0.38}
              r="2"
              fill={poi.kind === 'transit' ? '#38bdf8' : poi.kind === 'dining' ? '#34d399' : '#c084fc'}
            />
          </g>
        ))}
        <circle cx={map.anchorX} cy={map.anchorY * 0.38} r="3" fill="currentColor" />
      </svg>
    </div>
  );
}

export function DualValuationLedgerRow({ item }: { item: MosaicItem }) {
  const savings = Math.max(0, item.price - item.effectiveCost);
  if (item.ring === 1 && item.aboundVilla) {
    const sunThuDues = Math.round(item.aboundVilla.sunThuPtsPerNight * ABOUND_MAINTENANCE_COST_PER_PT);
    return (
      <div className="flex items-center justify-between gap-x-2 rounded-lg bg-ink/[0.05] border border-line-strong px-2 py-1 fine in-[[role=dialog]]:flex-wrap">
        <span className="text-ink font-medium">
          Sun–Thu {item.aboundVilla.sunThuPtsPerNight} pts · Fri–Sat {item.aboundVilla.friSatPtsPerNight} pts
        </span>
        <span className="font-mono-tabular whitespace-nowrap text-emerald-800 font-semibold">
          ≈ ${sunThuDues} a night
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface border border-line px-2 py-1 fine">
      <span className="text-muted">
        Was <span className="line-through font-mono-tabular">${item.price.toLocaleString()}</span>
        {item.mandatoryLocalFee > 0 ? ` +$${item.mandatoryLocalFee} fee` : ''}
      </span>
      <span className="font-mono-tabular font-semibold text-emerald-800">
        ${item.effectiveCost.toLocaleString()} after perks
      </span>
    </div>
  );
}

export function TraitPhysicsSpecRow({ item }: { item: MosaicItem }) {
  const tp = item.traitPhysics;
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-surface border border-line px-2 py-1 fine text-ink">
      <span className="inline-flex items-center gap-1 font-mono-tabular">
        <Wifi className="h-3 w-3 text-sky-800" />
        {tp.wifiMbps} Mbps
      </span>
      <span aria-hidden="true" className="text-muted">·</span>
      <span className="inline-flex items-center gap-1">
        <Accessibility className="h-3 w-3 text-emerald-800" />
        {tp.stepFreeDoorWidthIn}"{tp.rollInShower ? ' Roll-In' : ''}
      </span>
      {tp.cabinPetMaxLbs > 0 && (
        <>
          <span aria-hidden="true" className="text-muted">·</span>
          <span className="inline-flex items-center gap-1 text-ink">
            <PawPrint className="h-3 w-3" />
            ≤{tp.cabinPetMaxLbs}lb ({tp.cabinPetQuotaRemaining} left)
          </span>
        </>
      )}
    </div>
  );
}

/** Looks the same on touch, with 28px to tap around each sign. */
const STEPPER = 'flex items-center justify-center text-muted cursor-pointer pointer-coarse:-my-1.5 pointer-coarse:size-7';

export function AttributionSteeringRow({
  attributions,
  onNudge,
}: {
  attributions: AttributionChip[];
  onNudge: (dim: SalienceDimensionKey, delta: number) => void;
}) {
  if (attributions.length === 0) return null;
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex h-[23px] shrink-0 flex-wrap items-center gap-1 overflow-hidden pointer-coarse:-my-[2.5px] pointer-coarse:h-7 pointer-coarse:gap-y-2 pointer-coarse:py-[2.5px]"
    >
      {attributions.slice(0, 2).map((chip) => (
        <span
          key={chip.key}
          className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] border border-line px-1.5 py-0.5 fine text-ink"
        >
          <Sparkles className="h-2.5 w-2.5 text-ink" />
          <span className="truncate max-w-[96px]">{chip.label}</span>
          <button
            type="button"
            aria-label={`Boost ${chip.label}`}
            onClick={() => onNudge(chip.dimension, 0.2)}
            className={`${STEPPER} hover:text-emerald-800`}
          >
            <Plus className="h-2.5 w-2.5" />
          </button>
          <button
            type="button"
            aria-label={`Lower ${chip.label}`}
            onClick={() => onNudge(chip.dimension, -0.2)}
            className={`${STEPPER} pointer-coarse:-ml-1 hover:text-rose-800`}
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </span>
      ))}
    </div>
  );
}

export function AboundVillaSchedulePanel({
  item,
  villaLayout,
  onSelectLayout,
}: {
  item: MosaicItem;
  villaLayout: 'Studio' | '1BR' | '2BR Lock-Off';
  onSelectLayout: (layout: 'Studio' | '1BR' | '2BR Lock-Off') => void;
}) {
  const villaSchedule = item.aboundVilla?.unitSchedules[villaLayout];
  if (!item.aboundVilla || !villaSchedule) return null;
  return (
    <section className="photo-glass space-y-2.5 rounded-3xl p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-[12px]">
        <h3 className="cap">Club points · {item.aboundVilla.homeResortBrand}</h3>
        <span className="font-mono-tabular text-muted">$0.8148/pt baseline</span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {item.aboundVilla.villaLayouts.map((layoutName) => (
          <button
            key={layoutName}
            type="button"
            onClick={() => onSelectLayout(layoutName)}
            aria-pressed={villaLayout === layoutName}
            className={`rounded-full px-2 py-1.5 text-[12px] font-semibold border cursor-pointer ${
              villaLayout === layoutName
                ? 'bg-on text-on-ink border-transparent'
                : 'bg-surface text-ink border-line'
            }`}
          >
            {layoutName}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 text-[12px] font-mono-tabular">
        <div className="rounded-lg bg-surface p-2 border border-line">
          <div className="text-muted fine">Sun–Thu / night</div>
          <div className="text-emerald-800 font-bold">
            {villaSchedule.sunThuPts} pts (~${Math.round(villaSchedule.sunThuPts * ABOUND_MAINTENANCE_COST_PER_PT)})
          </div>
        </div>
        <div className="rounded-lg bg-surface p-2 border border-line">
          <div className="text-muted fine">Fri–Sat / night</div>
          <div className="text-ink font-bold">
            {villaSchedule.friSatPts} pts (~${Math.round(villaSchedule.friSatPts * ABOUND_MAINTENANCE_COST_PER_PT)})
          </div>
        </div>
      </div>
    </section>
  );
}
