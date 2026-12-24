import React, { useRef, useState } from 'react';
import { Accessibility, ChevronLeft, ChevronRight, Compass, Layers, PawPrint, ShieldCheck, Wifi } from 'lucide-react';
import { ABOUND_MAINTENANCE_COST_PER_PT, type MosaicItem } from '@oasis/shared';
import { PHOTO_BTN } from './cardLabels';
import { DecodedGlassImage } from './DecodedGlassImage';

const clampPct = (v: number) => Math.max(0, Math.min(100, v));

/** Fills its card. The scene is larger than the view (180% by 140%), and its labels move with it as you drag. */
export function Panorama360TabView({ item }: { item: MosaicItem }) {
  const [view, setView] = useState({ x: 50, y: 50 });
  const [sceneIdx, setSceneIdx] = useState(0);
  const [activeId, setActiveId] = useState<string>(item.hotspots[0]?.id ?? '');
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const scenes = [item.panoramaUrl, ...item.galleryUrls.filter((url) => url !== item.panoramaUrl)];
  const activeHotspot = item.hotspots.find((h) => h.id === activeId) ?? item.hotspots[0] ?? null;
  const goTo = (idx: number) => {
    setSceneIdx((idx + scenes.length) % scenes.length);
    setView({ x: 50, y: 50 });
  };

  return (
    <div
      onPointerDown={(e) => {
        dragRef.current = { x: e.clientX, y: e.clientY };
        if (e.target === e.currentTarget) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const from = dragRef.current;
        if (!from) return;
        const box = e.currentTarget.getBoundingClientRect();
        const dx = ((e.clientX - from.x) / box.width) * 125;
        const dy = ((e.clientY - from.y) / box.height) * 250;
        dragRef.current = { x: e.clientX, y: e.clientY };
        setView((v) => ({ x: clampPct(v.x - dx), y: clampPct(v.y - dy) }));
      }}
      onPointerUp={() => { dragRef.current = null; }}
      onPointerCancel={() => { dragRef.current = null; }}
      onPointerLeave={() => { dragRef.current = null; }}
      className="absolute inset-0 z-0 touch-none select-none overflow-hidden cursor-grab active:cursor-grabbing"
    >
      <div
        className="pointer-events-none absolute h-[140%] w-[180%]"
        style={{ left: `${-0.8 * view.x}%`, top: `${-0.4 * view.y}%` }}
      >
        <DecodedGlassImage src={scenes[sceneIdx]} alt={`${item.title}, view ${sceneIdx + 1}`} fallbackGradient={item.fallbackGradient} widthPx={1600} />
        {sceneIdx === 0 && item.hotspots.map((hs) => {
          const active = activeHotspot?.id === hs.id;
          return (
            <button
              key={hs.id}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveId(hs.id)}
              style={{ left: `${(hs.xPct + 40) / 1.8}%`, top: `${(hs.yPct + 20) / 1.4}%` }}
              className="group/spot pointer-events-auto absolute flex -translate-x-1/2 -translate-y-4 flex-col items-center gap-1.5 cursor-pointer"
            >
              <span className={`h-8 w-8 rounded-full border-[6px] shadow-lift ${active ? 'border-white/45 bg-white' : 'border-white/80 bg-night/50 group-hover/spot:bg-white/60'}`} />
              <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold ${active ? 'bg-on text-on-ink' : 'border border-line bg-chip text-ink max-sm:sr-only'}`}>
                {hs.label}
              </span>
            </button>
          );
        })}
      </div>

      {([['Previous view', -1, 'left-3', ChevronLeft], ['Next view', 1, 'right-3', ChevronRight]] as const).map(([label, step, side, Icon]) => (
        <button key={label} type="button" aria-label={label} onClick={() => goTo(sceneIdx + step)} className={`${PHOTO_BTN} absolute top-1/2 h-11 w-11 -translate-y-1/2 ${side}`}>
          <Icon className="h-5 w-5" />
        </button>
      ))}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-stretch gap-3 p-4 *:pointer-events-auto md:flex-row md:items-end md:justify-between">
        {sceneIdx === 0 && activeHotspot ? (
          <div className="photo-glass space-y-1.5 rounded-[18px] p-4 md:w-80" aria-live="polite">
            <h3 className="text-[17px] font-medium text-ink">{activeHotspot.label}</h3>
            <p className="text-[13px] leading-relaxed text-ink-soft">{activeHotspot.detail}</p>
            <div className="flex items-start gap-1.5 border-t border-line pt-2 text-[12px] text-emerald-800">
              <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" />
              Checked: {activeHotspot.verifiedSpec}
            </div>
          </div>
        ) : <span />}
        <div className="photo-glass quiet-scroll flex gap-1.5 overflow-x-auto rounded-[18px] p-1.5">
          {scenes.map((url, idx) => (
            <button
              key={url}
              type="button"
              aria-label={idx === 0 ? 'Look around' : `Photo ${idx}`}
              aria-pressed={idx === sceneIdx}
              onClick={() => goTo(idx)}
              className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-xl border-2 cursor-pointer ${idx === sceneIdx ? 'border-ink' : 'border-transparent hover:border-line-strong'}`}
            >
              <DecodedGlassImage src={url} alt="" fallbackGradient={item.fallbackGradient} widthPx={96} />
            </button>
          ))}
        </div>
        <span className="photo-glass hidden h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] text-ink md:inline-flex">
          <Compass className="h-4 w-4 text-ink-soft" style={{ rotate: `${(view.x - 50) * 3.6}deg` }} />
          Drag to look around
        </span>
      </div>
    </div>
  );
}

export function FloorplanSvgTabView({ item }: { item: MosaicItem }) {
  const [selectedZoneId, setSelectedZoneId] = useState<string>(item.floorplan.zones[0]?.id ?? '');
  const activeZone =
    item.floorplan.zones.find((z) => z.id === selectedZoneId) ?? item.floorplan.zones[0] ?? null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="photo-glass lg:col-span-8 rounded-[18px] p-4 space-y-3">
        <div className="flex items-center justify-between text-[13px]">
          <span className="cap inline-flex items-center gap-1.5">
            <Layers className="h-4 w-4" strokeWidth={1.5} />
            {item.floorplan.title}
          </span>
          <span className="text-[12px] capitalize text-muted">
            {item.floorplan.schemaKind.replace('_', ' ')}
          </span>
        </div>

        <svg viewBox={item.floorplan.viewBox} className="h-72 w-full rounded-xl border border-line bg-sunk text-ink">
          <defs>
            {item.floorplan.zones.map((zone) => (
              <clipPath key={`clip-${zone.id}`} id={`clip-${zone.id}`}>
                <rect x={zone.x + 3} y={zone.y + 3} width={Math.max(8, zone.width - 6)} height={Math.max(8, zone.height - 6)} rx={3} />
              </clipPath>
            ))}
          </defs>
          <path
            d={item.floorplan.outlinePath}
            fill="currentColor"
            fillOpacity="0.05"
            stroke="currentColor"
            strokeOpacity="0.5"
            strokeWidth="1.5"
          />
          {item.floorplan.zones.map((zone) => {
            const selected = activeZone?.id === zone.id;
            const shortLabel = zone.label.split(' / ')[0].replace(' & ', ' · ');
            return (
              <g
                key={zone.id}
                onClick={() => setSelectedZoneId(zone.id)}
                className="cursor-pointer"
              >
                <rect
                  x={zone.x}
                  y={zone.y}
                  width={zone.width}
                  height={zone.height}
                  rx={5}
                  fill="currentColor"
                  fillOpacity={selected ? 0.94 : 0.09}
                  stroke="currentColor"
                  strokeOpacity={selected ? 1 : 0.4}
                  strokeWidth={1}
                />
                <text
                  x={zone.x + zone.width / 2}
                  y={zone.y + zone.height / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  clipPath={`url(#clip-${zone.id})`}
                  fill={selected ? '#14283a' : 'currentColor'}
                  fontSize="6.2"
                  fontWeight="600"
                  style={{ pointerEvents: 'none' }}
                >
                  {shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
        <div className="flex flex-wrap gap-1.5">
          {item.floorplan.zones.map((zone) => (
            <button
              key={`btn-${zone.id}`}
              type="button"
              onClick={() => setSelectedZoneId(zone.id)}
              className={`rounded-full px-2.5 py-1 text-[12px] font-medium border cursor-pointer ${
                activeZone?.id === zone.id
                  ? 'bg-on text-on-ink border-transparent font-semibold'
                  : 'bg-surface text-ink-soft border-line hover:border-line-strong'
              }`}
            >
              {zone.label}
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-4 space-y-3">
        {activeZone && (
          <div className="photo-glass rounded-[18px] p-4 space-y-2">
            <div className="cap">This room</div>
            <h3 className="text-[17px] font-medium text-ink">{activeZone.label}</h3>
            <div className="grid grid-cols-2 gap-2 text-[12px] font-mono-tabular">
              <div className="rounded-lg bg-surface p-2 border border-line">
                <div className="text-muted fine">Area</div>
                <div className="text-ink font-semibold">{activeZone.sqft} sq ft</div>
              </div>
              <div className="rounded-lg bg-surface p-2 border border-line">
                <div className="text-muted fine">Dimensions</div>
                <div className="text-ink font-semibold">{activeZone.dimensions}</div>
              </div>
            </div>
            <div className="border-t border-line pt-2 text-[12px] leading-relaxed text-emerald-800">
              {activeZone.accessibilityNote}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SpecPolicyDossierTabView({ item }: { item: MosaicItem }) {
  const tp = item.traitPhysics;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
      <div className="photo-glass rounded-[18px] p-4 space-y-3">
        <h3 className="cap">Size, access and speed</h3>
        <div className="space-y-2 text-ink">
          <div className="flex justify-between py-1 border-b border-line">
            <span className="inline-flex items-center gap-1.5 text-muted"><Wifi className="h-3.5 w-3.5 text-sky-700" /> Wi-Fi</span>
            <span className="font-mono-tabular">{tp.wifiMbps} Mbps · {tp.workspaceType.replace('_', ' ')}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-line">
            <span className="inline-flex items-center gap-1.5 text-muted"><Accessibility className="h-3.5 w-3.5 text-emerald-700" /> Doors and lift</span>
            <span className="font-mono-tabular">{tp.stepFreeDoorWidthIn}" door · {tp.elevatorWidthIn}" lift</span>
          </div>
          <div className="flex justify-between py-1 border-b border-line">
            <span className="text-muted">Shower</span>
            <span className="font-mono-tabular">{tp.rollInShower ? `Roll-in, ${tp.showerClearanceIn}" clear` : 'Has a step'}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="inline-flex items-center gap-1.5 text-muted"><PawPrint className="h-3.5 w-3.5 text-ink-soft" /> Pets</span>
            <span className="font-mono-tabular">{tp.cabinPetMaxLbs > 0 ? `≤ ${tp.cabinPetMaxLbs} lbs (${tp.cabinPetQuotaRemaining} spots)` : 'Not permitted'}</span>
          </div>
        </div>
      </div>

      <div className="photo-glass rounded-[18px] p-4 space-y-3">
        <h3 className="cap">Price and cancellation</h3>
        <div className="space-y-2 font-mono-tabular text-ink">
          <div className="flex justify-between py-1 border-b border-line">
            <span className="text-muted font-sans">List price</span>
            <span>${item.price.toLocaleString()}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-line">
            <span className="text-muted font-sans">After perks</span>
            <span className="text-emerald-800 font-semibold">${item.effectiveCost.toLocaleString()}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-line">
            <span className="text-muted font-sans">Local or resort fee</span>
            <span>${item.mandatoryLocalFee}</span>
          </div>
          {item.aboundVilla && (
            <div className="flex justify-between py-1 border-b border-line">
              <span className="text-muted font-sans">Club points, 1 bedroom, Sun–Thu</span>
              <span className="text-ink">
                {item.aboundVilla.sunThuPtsPerNight} pts (~${Math.round(item.aboundVilla.sunThuPtsPerNight * ABOUND_MAINTENANCE_COST_PER_PT)})
              </span>
            </div>
          )}
          <div className="flex justify-between py-1">
            <span className="text-muted font-sans">Cancellation</span>
            <span className={item.specs.refundable ? 'text-emerald-800' : 'text-ink'}>
              {item.specs.refundable ? 'Free until 48 hours before' : 'Not refundable'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
