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
      className="flex items-center gap-1 rounded-lg bg-black/55 border border-white/10 px-2 py-1"
    >
      <span className="text-[10px] text-zinc-400 shrink-0">
        {activeIdx + 1}/{galleryUrls.length}
      </span>
      <div className="flex flex-1 items-center gap-1">
        {galleryUrls.map((url, idx) => (
          <button
            key={`${url}-${idx}`}
            type="button"
            aria-label={`Photo view ${idx + 1}`}
            onClick={() => onSelectIdx(idx)}
            className={`h-1.5 flex-1 rounded-full transition-colors cursor-pointer ${
              idx === activeIdx ? 'bg-amber-400' : 'bg-white/20 hover:bg-white/40'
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
      className="rounded-lg bg-black/55 border border-white/10 px-2 py-1.5 space-y-1"
    >
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-zinc-400">{active ? active.label : '14d Rate Flex'}</span>
        <span className="font-mono-tabular font-semibold text-emerald-300">
          {active
            ? `$${active.price.toLocaleString()}`
            : savings > 0
              ? `Save $${savings.toLocaleString()}`
              : `From $${minP.toLocaleString()}`}
        </span>
      </div>
      <svg viewBox="0 0 140 24" className="w-full h-6 overflow-visible">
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
              fill={isHover ? '#fbbf24' : isCheapest ? '#34d399' : 'rgba(255,255,255,0.28)'}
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
      className="rounded-lg bg-black/60 border border-white/10 p-1.5 space-y-1"
    >
      <div className="flex items-center justify-between gap-1 text-[10px]">
        <span className="truncate text-zinc-300">
          {map.centerLabel} · <strong className="font-mono-tabular text-amber-300">{activeMin}m</strong>
        </span>
        <div className="flex items-center gap-0.5 rounded-full bg-white/10 p-0.5">
          {(['walk', 'transit', 'drive'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-full px-1.5 py-0.5 text-[9px] capitalize cursor-pointer ${
                mode === m ? 'bg-amber-400 text-black font-semibold' : 'text-zinc-300'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <svg viewBox="0 0 100 38" className="w-full h-9 rounded bg-[#090d16] border border-white/5">
        <line x1="0" y1="13" x2="100" y2="13" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
        <line x1="0" y1="26" x2="100" y2="26" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
        <line x1="33" y1="0" x2="33" y2="38" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
        <line x1="66" y1="0" x2="66" y2="38" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
        <circle
          cx={map.anchorX}
          cy={map.anchorY * 0.38}
          r={radius * 0.48}
          fill="rgba(245,158,11,0.12)"
          stroke="rgba(245,158,11,0.55)"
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
              stroke="rgba(125,211,252,0.45)"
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
        <circle cx={map.anchorX} cy={map.anchorY * 0.38} r="3" fill="#F59E0B" />
      </svg>
    </div>
  );
}

export function DualValuationLedgerRow({ item }: { item: MosaicItem }) {
  const savings = Math.max(0, item.price - item.effectiveCost);
  if (item.ring === 1 && item.aboundVilla) {
    const sunThuDues = Math.round(item.aboundVilla.sunThuPtsPerNight * ABOUND_MAINTENANCE_COST_PER_PT);
    return (
      <div className="flex items-center justify-between rounded-lg bg-amber-500/12 border border-amber-400/25 px-2 py-1 text-[10px]">
        <span className="text-amber-200 font-medium">
          Sun–Thu {item.aboundVilla.sunThuPtsPerNight} pts · Fri–Sat {item.aboundVilla.friSatPtsPerNight} pts
        </span>
        <span className="font-mono-tabular text-emerald-300 font-semibold">
          ~${sunThuDues}/nt dues
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between rounded-lg bg-black/55 border border-white/10 px-2 py-1 text-[10px]">
      <span className="text-zinc-400">
        Retail <span className="line-through font-mono-tabular">${item.price.toLocaleString()}</span>
        {item.mandatoryLocalFee > 0 ? ` +$${item.mandatoryLocalFee} fee` : ''}
      </span>
      <span className="font-mono-tabular font-semibold text-emerald-300">
        Net ${item.effectiveCost.toLocaleString()} {savings > 0 ? `(-$${savings})` : ''}
      </span>
    </div>
  );
}

export function TraitPhysicsSpecRow({ item }: { item: MosaicItem }) {
  const tp = item.traitPhysics;
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-black/55 border border-white/10 px-2 py-1 text-[10px] text-zinc-200">
      <span className="inline-flex items-center gap-1 font-mono-tabular">
        <Wifi className="h-3 w-3 text-sky-300" />
        {tp.wifiMbps} Mbps
      </span>
      <span className="text-white/20">·</span>
      <span className="inline-flex items-center gap-1">
        <Accessibility className="h-3 w-3 text-emerald-300" />
        {tp.stepFreeDoorWidthIn}"{tp.rollInShower ? ' Roll-In' : ''}
      </span>
      {tp.cabinPetMaxLbs > 0 && (
        <>
          <span className="text-white/20">·</span>
          <span className="inline-flex items-center gap-1 text-amber-200">
            <PawPrint className="h-3 w-3" />
            ≤{tp.cabinPetMaxLbs}lb ({tp.cabinPetQuotaRemaining} left)
          </span>
        </>
      )}
    </div>
  );
}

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
      className="flex flex-wrap items-center gap-1"
    >
      {attributions.slice(0, 2).map((chip) => (
        <span
          key={chip.key}
          className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] border border-white/12 px-1.5 py-0.5 text-[9.5px] text-zinc-200"
        >
          <Sparkles className="h-2.5 w-2.5 text-amber-300" />
          <span className="truncate max-w-[96px]">{chip.label}</span>
          <button
            type="button"
            aria-label={`Boost ${chip.label}`}
            onClick={() => onNudge(chip.dimension, 0.2)}
            className="text-emerald-300 hover:text-emerald-200 cursor-pointer"
          >
            <Plus className="h-2.5 w-2.5" />
          </button>
          <button
            type="button"
            aria-label={`Lower ${chip.label}`}
            onClick={() => onNudge(chip.dimension, -0.2)}
            className="text-zinc-400 hover:text-rose-300 cursor-pointer"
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
            onClick={() => onSelectLayout(layoutName)}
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
  );
}
