import React, { useMemo, useState } from 'react';
import {
  Car, Compass, Languages, Navigation, PhoneCall, QrCode, Receipt, ShieldAlert, Utensils, X,
} from 'lucide-react';
import {
  buildLocalLanguageTaxiCard, buildMultilingualAllergyCard, buildMvcVillaUtilityNote,
  computeOnTripTimelineState, generateDeterministicQrSvg,
  type AllergyLanguageCode, type MosaicItem,
} from '@oasis/shared';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const ALLERGY_LANGS: readonly AllergyLanguageCode[] = ['EN', 'JA', 'IT', 'FR', 'ES'];

export const LiveCountdownEtaRow = React.memo(function LiveCountdownEtaRow({
  item, nowMs,
}: { item: MosaicItem; nowMs?: number }) {
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const offsetMin = useLayer5Store((s) => s.contexts[activeTripId]?.onTripNowOffsetMin ?? 0);

  const segState = useMemo(() => {
    const effectiveNow = nowMs ?? Date.now() + offsetMin * 60_000;
    return computeOnTripTimelineState({ segments: tripSegments, catalog: items, nowMs: effectiveNow })
      .segments.find((s) => s.itemId === item.id) ?? null;
  }, [item.id, items, nowMs, offsetMin, tripSegments]);

  const badge = !segState
    ? { text: 'ON-TRIP READY', cls: 'bg-white/12 text-zinc-200 border-white/15' }
    : segState.status === 'active_now'
      ? { text: 'NOW', cls: 'bg-amber-400 text-[#090A0F] border-amber-300 font-bold' }
      : segState.status === 'delayed'
        ? { text: `DELAYED · IN ${segState.countdownMinutes}m`, cls: 'bg-rose-500/25 text-rose-200 border-rose-400/50' }
        : segState.status === 'completed'
          ? { text: 'COMPLETED', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35' }
          : { text: `IN ${Math.max(1, segState.countdownMinutes)}m`, cls: 'bg-amber-500/20 text-amber-200 border-amber-400/45' };

  return (
    <div data-testid="ontrip-countdown-row" className="flex items-center justify-between gap-1.5 rounded-lg bg-[#090A0F]/80 border border-white/12 px-2 py-1 text-[10px] font-mono-tabular">
      <span className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold ${badge.cls}`}>{badge.text}</span>
      <span className="truncate text-zinc-300">Walk {segState?.liveGpsWalkMin ?? item.miniMap.walkMin}m · Transit {segState?.liveGpsTransitMin ?? item.miniMap.transitMin}m</span>
    </div>
  );
});

export const ScannableQrPassWidget = React.memo(function ScannableQrPassWidget({
  item, sizePx = 88,
}: { item: MosaicItem; sizePx?: number }) {
  const qr = useMemo(() => generateDeterministicQrSvg(item.specs.qrPassCode, sizePx), [item.specs.qrPassCode, sizePx]);
  const label = item.ring === 1 || item.vertical === 'resort' || item.vertical === 'hotel' ? 'Villa Digital Key' : 'Boarding / Entry Pass';
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="scannable-qr-widget" className="flex items-center gap-2.5 rounded-xl bg-[#12141C]/90 border border-white/12 p-2 text-[11px]">
      <div className="shrink-0 overflow-hidden rounded-lg border border-white/15 bg-white p-1" dangerouslySetInnerHTML={{ __html: qr.svgMarkup }} />
      <div className="min-w-0 space-y-0.5">
        <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
          <QrCode className="h-3 w-3" /> {label}
        </div>
        <div className="truncate font-mono-tabular text-[12px] font-bold text-white">{qr.code}</div>
        <div className="truncate text-[10px] text-zinc-400">Offline SVG · Zero network required</div>
      </div>
    </div>
  );
});

export const LocalLanguageTaxiCard = React.memo(function LocalLanguageTaxiCard({ item }: { item: MosaicItem }) {
  const card = useMemo(() => buildLocalLanguageTaxiCard(item.location, item.title, item.specs.localTaxiAddress), [item.location, item.specs.localTaxiAddress, item.title]);
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="local-taxi-card" className="rounded-xl bg-[#12141C]/90 border border-white/12 p-2.5 space-y-1 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300"><Car className="h-3 w-3" /> Driver Show-Card · {card.localeCode}</span>
        <span className="text-[10px] text-zinc-400">{card.languageLabel}</span>
      </div>
      <div className="rounded-lg bg-[#090A0F] border border-white/10 px-2.5 py-1.5 text-[12.5px] font-semibold text-white leading-snug">{card.driverPromptLocal}</div>
      <div className="text-[11px] text-amber-200 font-medium">{card.localScriptAddress}</div>
      <div className="text-[10px] text-zinc-400 italic">“{card.phoneticPronunciation}” · {card.landmarkCue}</div>
    </div>
  );
});

export const MultilingualAllergyCard = React.memo(function MultilingualAllergyCard({
  allergens = ['Tree Nuts', 'Shellfish'],
}: { allergens?: readonly string[] }) {
  const [lang, setLang] = useState<AllergyLanguageCode>('EN');
  const active = useMemo(() => buildMultilingualAllergyCard(allergens), [allergens]).translations[lang];
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="multilingual-allergy-card" className="rounded-xl bg-rose-950/35 border border-rose-400/35 p-2.5 space-y-1.5 text-[11px]">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-200"><ShieldAlert className="h-3.5 w-3.5 text-rose-400" /> KITCHEN ALLERGY ALERT</span>
        <div className="flex items-center gap-0.5 rounded-full bg-black/50 p-0.5 border border-white/10">
          {ALLERGY_LANGS.map((code) => (
            <button key={code} type="button" onClick={() => setLang(code)}
              className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer ${lang === code ? 'bg-amber-400 text-[#090A0F]' : 'text-zinc-300 hover:text-white'}`}
            >{code}</button>
          ))}
        </div>
      </div>
      <div className="font-bold text-white text-[12px]">{active.headline}</div>
      <div className="text-[11px] text-rose-100 leading-snug">{active.chefNotice}</div>
    </div>
  );
});

export const MvcVillaUtilityNote = React.memo(function MvcVillaUtilityNote({ item }: { item: MosaicItem }) {
  const note = useMemo(() => buildMvcVillaUtilityNote(item), [item]);
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="mvc-villa-utility-note" className="rounded-xl bg-[#12141C]/90 border border-white/12 p-2.5 space-y-1 text-[10.5px] text-zinc-200">
      <div className="inline-flex items-center gap-1 font-semibold text-amber-300 text-[10px] uppercase tracking-wider">
        <Utensils className="h-3 w-3" /> {note.isRing1Villa ? 'MVC Villa Logistics & Lock-Off' : 'Property Utility Brief'}
      </div>
      <div><strong className="text-white">Grocery:</strong> {note.groceryWindow}</div>
      <div><strong className="text-white">Laundry:</strong> {note.laundrySpec}</div>
      <div><strong className="text-white">Shuttle:</strong> {note.shuttleCadence}</div>
      <div className="text-zinc-400">{note.lockOffAccessNote}</div>
    </div>
  );
});

export const OnTripLod3TransitStrip = React.memo(function OnTripLod3TransitStrip({ item }: { item: MosaicItem }) {
  const setToast = useSpatialStore((s) => s.setToast);
  const steps = [
    `1. Depart current pin · ${item.miniMap.walkMin}m step-free walk toward ${item.miniMap.centerLabel}`,
    `2. Express transit / resort corridor (${item.miniMap.transitMin}m transit · ${item.miniMap.driveMin}m car)`,
    `3. Arrive ${item.title} Porte-Cochère (${item.traitPhysics.stepFreeDoorWidthIn}" entry clearance)`,
  ];
  return (
    <div data-testid="ontrip-lod3-transit-strip" className="rounded-xl bg-[#12141C]/90 border border-white/12 p-3 space-y-2 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-white"><Navigation className="h-3.5 w-3.5 text-amber-400" /> Live Turn-by-Turn Arrival Strip</span>
        <button type="button" onClick={() => setToast(`Rideshare hailed to ${item.title} (${item.miniMap.driveMin}m ETA · Driver show-card attached)`)}
          className="oasis-amber-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] cursor-pointer"
        ><Car className="h-3.5 w-3.5" /> Hail Rideshare</button>
      </div>
      <div className="space-y-1 text-zinc-300 font-mono-tabular text-[10.5px]">
        {steps.map((step) => <div key={step} className="rounded-lg bg-black/45 border border-white/10 px-2.5 py-1">{step}</div>)}
      </div>
    </div>
  );
});

export const OnTripLod4ExecutionDeckTabs = React.memo(function OnTripLod4ExecutionDeckTabs({
  item, onClose,
}: { item: MosaicItem; onClose?: () => void }) {
  const [tab, setTab] = useState<'ar_hud' | 'vendor_call' | 'rebook_vault'>('ar_hud');
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const setToast = useSpatialStore((s) => s.setToast);
  const activeHoldCallId = useLayer5Store((s) => s.contexts[activeTripId]?.activeHoldCallId ?? null);

  return (
    <div data-testid="ontrip-lod4-execution-deck" className="rounded-2xl bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 p-4 space-y-3 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-2.5">
        <div className="flex flex-wrap items-center gap-1 rounded-full bg-white/[0.06] p-1 border border-white/12">
          {([
            ['ar_hud', '1. AR Walking Wayfinding HUD', Compass],
            ['vendor_call', '2. Live Vendor Chat & Call Takeover', PhoneCall],
            ['rebook_vault', '3. Instant Self-Service Rebooking & Receipt Vault', Receipt],
          ] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${tab === id ? 'bg-amber-400 text-[#090A0F]' : 'text-zinc-300 hover:text-white'}`}
            ><Icon className="h-3.5 w-3.5" /> {label}</button>
          ))}
        </div>
        {onClose && (
          <button type="button" aria-label="Close execution deck" onClick={onClose} className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {tab === 'ar_hud' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#090A0F] border border-amber-400/35 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-amber-300">
              <span>AR BEARING 068° ENE</span>
              <span>{item.miniMap.walkMin}m WALK · {item.distanceToCenterMi.toFixed(1)} mi</span>
            </div>
            <div className="text-[15px] font-bold text-white">Follow Coastal Promenade → {item.title}</div>
            <div className="text-[11px] text-zinc-300">Step-free ramp verified ({item.traitPhysics.stepFreeDoorWidthIn}&quot; doorway · {item.traitPhysics.elevatorWidthIn}&quot; lift) · Landmark: {item.miniMap.centerLabel}</div>
          </div>
          <LocalLanguageTaxiCard item={item} />
        </div>
      )}

      {tab === 'vendor_call' && (
        <div className="rounded-xl bg-[#090A0F] border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-white">{item.specs.conciergeName} · Direct Vendor Desk</div>
            <div className="text-[11px] font-mono-tabular text-zinc-400">{item.specs.conciergePhone} · Hold-Queue Sandbox Ready</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => {
              const entry = useLayer5Store.getState().startSandboxHoldCall('trattoria_booking', 'US-CA', 'US-HI');
              useLayer5Store.getState().simulateAgentAnswered(entry.id);
            }} className="rounded-full bg-white/10 hover:bg-white/15 border border-white/12 px-3 py-1 text-[11px] text-zinc-100 cursor-pointer">Dial Hold Sandbox</button>
            <button type="button" onClick={() => activeHoldCallId ? useLayer5Store.getState().takeOverSandboxCall(activeHoldCallId) : useLayer5Store.getState().setCommsDrawerOpen(true)}
              className="oasis-amber-btn rounded-full px-3 py-1 text-[11px] cursor-pointer"
            >Take Over Call</button>
            <button type="button" onClick={() => { useLayer5Store.getState().stageTemplateComm('sms_driver'); useLayer5Store.getState().setCommsDrawerOpen(true); }}
              className="rounded-full bg-sky-500/20 border border-sky-400/40 px-3 py-1 text-[11px] text-sky-200 cursor-pointer"
            ><Languages className="inline h-3 w-3 mr-1" /> SMS Driver ETA</button>
          </div>
        </div>
      )}

      {tab === 'rebook_vault' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
          <ScannableQrPassWidget item={item} sizePx={92} />
          <div className="rounded-xl bg-[#090A0F] border border-white/12 p-3 space-y-2">
            <div className="font-semibold text-white">Self-Service Slot Shift &amp; Receipt Vault</div>
            <div className="text-[11px] text-zinc-400 font-mono-tabular">Net ${item.effectiveCost.toLocaleString()} · {item.specs.refundable ? 'Zero-Fee Flexible Window' : 'Tier 3 Gate on Fare Delta'}</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => useLayer4Store.getState().openTier3Modal(item.id)} className="oasis-amber-btn rounded-full px-3 py-1 text-[11px] cursor-pointer">Instant Rebook / Shift</button>
              <button type="button" onClick={() => {
                useLayer4Store.getState().addSharedExpense({ title: `${item.title} On-Trip Receipt`, amount: item.effectiveCost, currency: 'USD', paidByUserId: 'user-maya', splitAmongUserIds: ['user-maya', 'user-alex', 'peer-sarah'] });
                setToast(`Logged $${item.effectiveCost.toLocaleString()} receipt to Shared FX Vault`);
              }} className="rounded-full bg-white/10 hover:bg-white/15 border border-white/12 px-3 py-1 text-[11px] text-zinc-200 cursor-pointer">Archive Receipt</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
