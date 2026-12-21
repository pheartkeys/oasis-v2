import React, { useRef, useState } from 'react';
import { Accessibility, Compass, Layers, PawPrint, ShieldCheck, Wifi } from 'lucide-react';
import { ABOUND_MAINTENANCE_COST_PER_PT, type MosaicItem } from '@oasis/shared';

export function Panorama360TabView({ item }: { item: MosaicItem }) {
  const [yawPct, setYawPct] = useState(50);
  const [pitchPct, setPitchPct] = useState(50);
  const [activeId, setActiveId] = useState<string>(item.hotspots[0]?.id ?? '');
  const dragRef = useRef({ dragging: false, lastX: 0, lastY: 0 });

  const activeHotspot = item.hotspots.find((h) => h.id === activeId) ?? item.hotspots[0] ?? null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full">
      <div
        onPointerDown={(e) => {
          dragRef.current = { dragging: true, lastX: e.clientX, lastY: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.dragging) return;
          const dx = e.clientX - dragRef.current.lastX;
          const dy = e.clientY - dragRef.current.lastY;
          dragRef.current.lastX = e.clientX;
          dragRef.current.lastY = e.clientY;
          setYawPct((v) => Math.max(0, Math.min(100, v - dx * 0.18)));
          setPitchPct((v) => Math.max(15, Math.min(85, v - dy * 0.14)));
        }}
        onPointerUp={() => {
          dragRef.current.dragging = false;
        }}
        className="lg:col-span-8 relative min-h-[360px] overflow-hidden rounded-2xl border border-white/15 cursor-grab active:cursor-grabbing"
        style={{
          background: item.fallbackGradient,
          backgroundImage: `url(${item.panoramaUrl}), ${item.fallbackGradient}`,
          backgroundSize: '180% auto',
          backgroundPosition: `${yawPct}% ${pitchPct}%`,
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-[#090A0F]/80 via-transparent to-[#090A0F]/40" />
        <div className="relative z-10 flex items-center justify-between p-3 text-[11px]">
          <span className="rounded-full bg-[#090A0F]/80 border border-amber-400/40 px-3 py-1 text-amber-200 font-mono-tabular inline-flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5" />
            Drag to Pan 360° · Yaw {Math.round((yawPct - 50) * 3.6)}°
          </span>
          <span className="rounded-full bg-[#090A0F]/80 border border-white/12 px-2.5 py-1 text-zinc-300">
            {item.hotspots.length} Spec Hotspots
          </span>
        </div>

        {item.hotspots.map((hs) => (
          <button
            key={hs.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveId(hs.id);
            }}
            style={{ left: `${hs.xPct}%`, top: `${hs.yPct}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
              activeHotspot?.id === hs.id
                ? 'bg-amber-400 text-[#090A0F] shadow-[0_0_20px_rgba(245,158,11,0.65)] scale-105'
                : 'bg-[#12141C]/85 text-white border border-amber-400/50 hover:bg-amber-400/20'
            }`}
          >
            {hs.label}
          </button>
        ))}
      </div>

      <div className="lg:col-span-4 flex flex-col gap-3">
        {activeHotspot && (
          <div className="rounded-2xl bg-[#12141C]/85 border border-amber-400/35 p-4 space-y-2">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-amber-300">
              Active Hotspot Spec
            </div>
            <h3 className="text-[16px] font-bold text-white">{activeHotspot.label}</h3>
            <p className="text-[12px] text-zinc-300 leading-relaxed">{activeHotspot.detail}</p>
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1.5 text-[11px] font-mono-tabular text-emerald-200">
              Verified: {activeHotspot.verifiedSpec}
            </div>
          </div>
        )}
        <div className="rounded-2xl bg-black/50 border border-white/10 p-3 space-y-1.5">
          <div className="text-[11px] font-semibold text-zinc-300">All Inspection Points</div>
          {item.hotspots.map((hs) => (
            <button
              key={hs.id}
              type="button"
              onClick={() => setActiveId(hs.id)}
              className={`w-full rounded-xl px-3 py-2 text-left text-[12px] border cursor-pointer ${
                activeHotspot?.id === hs.id
                  ? 'bg-amber-400/15 border-amber-400/45 text-white'
                  : 'bg-white/[0.03] border-white/10 text-zinc-300 hover:border-white/25'
              }`}
            >
              <div className="font-semibold">{hs.label}</div>
              <div className="text-[10px] text-zinc-400">{hs.verifiedSpec}</div>
            </button>
          ))}
        </div>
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
      <div className="lg:col-span-8 rounded-2xl bg-[#0b0e17] border border-white/12 p-4 space-y-3">
        <div className="flex items-center justify-between text-[12px]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <Layers className="h-4 w-4 text-amber-400" />
            {item.floorplan.title}
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-amber-300 font-mono-tabular">
            2D SVG {item.floorplan.schemaKind.replace('_', ' ')}
          </span>
        </div>

        <svg viewBox={item.floorplan.viewBox} className="w-full h-72 rounded-xl bg-[#090A0F] border border-white/10">
          <defs>
            {item.floorplan.zones.map((zone) => (
              <clipPath key={`clip-${zone.id}`} id={`clip-${zone.id}`}>
                <rect x={zone.x + 3} y={zone.y + 3} width={Math.max(8, zone.width - 6)} height={Math.max(8, zone.height - 6)} rx={3} />
              </clipPath>
            ))}
          </defs>
          <path
            d={item.floorplan.outlinePath}
            fill="rgba(18,20,28,0.85)"
            stroke="rgba(255,255,255,0.28)"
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
                  fill={selected ? 'rgba(245,158,11,0.25)' : 'rgba(56,189,248,0.09)'}
                  stroke={selected ? '#F59E0B' : 'rgba(255,255,255,0.25)'}
                  strokeWidth={selected ? 1.8 : 1}
                />
                <text
                  x={zone.x + zone.width / 2}
                  y={zone.y + zone.height / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  clipPath={`url(#clip-${zone.id})`}
                  fill={selected ? '#FDE68A' : '#E4E4E7'}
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
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                activeZone?.id === zone.id
                  ? 'bg-amber-400 text-[#090A0F] border-amber-300 font-semibold'
                  : 'bg-white/[0.05] text-zinc-300 border-white/12 hover:border-white/25'
              }`}
            >
              {zone.label}
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-4 space-y-3">
        {activeZone && (
          <div className="rounded-2xl bg-[#12141C]/85 border border-amber-400/35 p-4 space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
              Selected Zone Blueprint
            </div>
            <h3 className="text-[16px] font-bold text-white">{activeZone.label}</h3>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular">
              <div className="rounded-lg bg-black/50 p-2 border border-white/10">
                <div className="text-zinc-400 text-[10px]">Area</div>
                <div className="text-white font-semibold">{activeZone.sqft} sq ft</div>
              </div>
              <div className="rounded-lg bg-black/50 p-2 border border-white/10">
                <div className="text-zinc-400 text-[10px]">Dimensions</div>
                <div className="text-white font-semibold">{activeZone.dimensions}</div>
              </div>
            </div>
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/30 p-2.5 text-[11px] text-emerald-200">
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
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
      <div className="rounded-2xl bg-[#12141C]/85 border border-white/12 p-4 space-y-3">
        <h3 className="text-[14px] font-bold text-white flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          Trait Physics & Physical Clearances
        </h3>
        <div className="space-y-2 text-zinc-200">
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="inline-flex items-center gap-1.5 text-zinc-400"><Wifi className="h-3.5 w-3.5 text-sky-400" /> Speed & Workspace</span>
            <span className="font-mono-tabular">{tp.wifiMbps} Mbps · {tp.workspaceType.replace('_', ' ')}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="inline-flex items-center gap-1.5 text-zinc-400"><Accessibility className="h-3.5 w-3.5 text-emerald-400" /> Step-Free Door / Lift</span>
            <span className="font-mono-tabular">{tp.stepFreeDoorWidthIn}" door · {tp.elevatorWidthIn}" lift</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-zinc-400">Roll-In Shower Clearance</span>
            <span className="font-mono-tabular">{tp.rollInShower ? `Verified ${tp.showerClearanceIn}"` : 'Curbed enclosure'}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="inline-flex items-center gap-1.5 text-zinc-400"><PawPrint className="h-3.5 w-3.5 text-amber-400" /> In-Cabin Pet Allowance</span>
            <span className="font-mono-tabular">{tp.cabinPetMaxLbs > 0 ? `≤ ${tp.cabinPetMaxLbs} lbs (${tp.cabinPetQuotaRemaining} spots)` : 'Not permitted'}</span>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#12141C]/85 border border-white/12 p-4 space-y-3">
        <h3 className="text-[14px] font-bold text-white">Valuation & Cancellation Terms</h3>
        <div className="space-y-2 font-mono-tabular text-zinc-200">
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-zinc-400 font-sans">Retail Cash Rate</span>
            <span>${item.price.toLocaleString()}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-zinc-400 font-sans">Net Effective Cost</span>
            <span className="text-emerald-300 font-semibold">${item.effectiveCost.toLocaleString()}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-zinc-400 font-sans">Mandatory Local / Resort Fee</span>
            <span>${item.mandatoryLocalFee}</span>
          </div>
          {item.aboundVilla && (
            <div className="flex justify-between py-1 border-b border-white/10">
              <span className="text-zinc-400 font-sans">Abound 1BR Dues Value (Sun–Thu)</span>
              <span className="text-amber-300">
                {item.aboundVilla.sunThuPtsPerNight} pts (~${Math.round(item.aboundVilla.sunThuPtsPerNight * ABOUND_MAINTENANCE_COST_PER_PT)})
              </span>
            </div>
          )}
          <div className="flex justify-between py-1">
            <span className="text-zinc-400 font-sans">Cancellation Policy</span>
            <span className={item.specs.refundable ? 'text-emerald-300' : 'text-amber-300'}>
              {item.specs.refundable ? 'Refundable (48h+)' : 'Restricted'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
