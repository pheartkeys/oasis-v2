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
    ? null
    : segState.status === 'active_now'
      ? { text: 'Now', cls: 'bg-on text-on-ink border-transparent font-bold' }
      : segState.status === 'delayed'
        ? { text: `Delayed, in ${segState.countdownMinutes}m`, cls: 'bg-rose-100 text-rose-800 border-rose-500' }
        : segState.status === 'completed'
          ? { text: 'Done', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
          : { text: `In ${Math.max(1, segState.countdownMinutes)}m`, cls: 'bg-ink/[0.07] text-ink border-line-strong' };

  return (
    <div data-testid="ontrip-countdown-row" className="flex items-center gap-1.5 text-[13px] text-ink-soft">
      {badge && <span className={`shrink-0 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[12px] font-semibold ${badge.cls}`}>{badge.text}</span>}
      <span className="truncate">{segState?.liveGpsWalkMin ?? item.miniMap.walkMin} min walk · {segState?.liveGpsTransitMin ?? item.miniMap.transitMin} min transit</span>
    </div>
  );
});

export const ScannableQrPassWidget = React.memo(function ScannableQrPassWidget({
  item, sizePx = 88,
}: { item: MosaicItem; sizePx?: number }) {
  const qr = useMemo(() => generateDeterministicQrSvg(item.specs.qrPassCode, sizePx), [item.specs.qrPassCode, sizePx]);
  const label = item.ring === 1 || item.vertical === 'resort' || item.vertical === 'hotel' ? 'Villa Digital Key' : 'Boarding / Entry Pass';
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="scannable-qr-widget" className="flex items-center gap-2.5 rounded-xl bg-surface border border-line p-2 text-[12px]">
      <div className="shrink-0 overflow-hidden rounded-lg border border-line-strong bg-white p-1" dangerouslySetInnerHTML={{ __html: qr.svgMarkup }} />
      <div className="min-w-0 space-y-0.5">
        <div className="inline-flex items-center gap-1 fine font-semibold text-ink">
          <QrCode className="h-3 w-3" /> {label}
        </div>
        <div className="truncate font-mono-tabular text-[13px] font-bold text-ink">{qr.code}</div>
        <div className="truncate fine text-muted">Works without a connection</div>
      </div>
    </div>
  );
});

export const LocalLanguageTaxiCard = React.memo(function LocalLanguageTaxiCard({ item }: { item: MosaicItem }) {
  const card = useMemo(() => buildLocalLanguageTaxiCard(item.location, item.title, item.specs.localTaxiAddress), [item.location, item.specs.localTaxiAddress, item.title]);
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="local-taxi-card" className="rounded-xl bg-surface border border-line p-2.5 space-y-1 text-[12px]">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 fine font-semibold text-ink"><Car className="h-3 w-3" /> Show your driver · {card.localeCode}</span>
        <span className="fine text-muted">{card.languageLabel}</span>
      </div>
      <div className="rounded-lg bg-surface border border-line px-2.5 py-1.5 text-[14px] font-semibold text-ink leading-snug">{card.driverPromptLocal}</div>
      <div className="text-[12px] text-ink font-medium">{card.localScriptAddress}</div>
      <div className="truncate fine text-muted italic">“{card.phoneticPronunciation}” · {card.landmarkCue}</div>
    </div>
  );
});

export const MultilingualAllergyCard = React.memo(function MultilingualAllergyCard({
  allergens = ['Tree Nuts', 'Shellfish'],
}: { allergens?: readonly string[] }) {
  const [lang, setLang] = useState<AllergyLanguageCode>('EN');
  const active = useMemo(() => buildMultilingualAllergyCard(allergens), [allergens]).translations[lang];
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="multilingual-allergy-card" className="rounded-xl bg-rose-50 border border-rose-300 p-2.5 space-y-1.5 text-[12px]">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 fine font-bold text-rose-800"><ShieldAlert className="h-3.5 w-3.5 text-rose-700" /> Allergy card for the kitchen</span>
        <div className="flex items-center gap-0.5 rounded-full bg-surface p-0.5 border border-line">
          {ALLERGY_LANGS.map((code) => (
            <button key={code} type="button" onClick={() => setLang(code)}
              className={`rounded-full px-1.5 py-0.5 fine font-bold cursor-pointer ${lang === code ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'}`}
            >{code}</button>
          ))}
        </div>
      </div>
      <div className="font-bold text-ink text-[13px]">{active.headline}</div>
      <div className="text-[12px] text-rose-800 leading-snug">{active.chefNotice}</div>
    </div>
  );
});

export const MvcVillaUtilityNote = React.memo(function MvcVillaUtilityNote({ item }: { item: MosaicItem }) {
  const note = useMemo(() => buildMvcVillaUtilityNote(item), [item]);
  return (
    <div onClick={(e) => e.stopPropagation()} data-testid="mvc-villa-utility-note" className="rounded-xl bg-surface border border-line p-2.5 space-y-1 text-[12px] text-ink">
      <div className="inline-flex items-center gap-1 font-semibold text-ink fine">
        <Utensils className="h-3 w-3" /> {note.isRing1Villa ? 'Your villa' : 'Good to know'}
      </div>
      <div className="truncate" title={note.groceryWindow}><strong className="text-ink">Groceries:</strong> {note.groceryWindow}</div>
      <div className="truncate" title={note.laundrySpec}><strong className="text-ink">Laundry:</strong> {note.laundrySpec}</div>
      <div className="truncate" title={note.shuttleCadence}><strong className="text-ink">Shuttle:</strong> {note.shuttleCadence}</div>
      <div className="truncate text-muted" title={note.lockOffAccessNote}>{note.lockOffAccessNote}</div>
    </div>
  );
});

export const OnTripLod3TransitStrip = React.memo(function OnTripLod3TransitStrip({ item }: { item: MosaicItem }) {
  const setToast = useSpatialStore((s) => s.setToast);
  const steps = [
    `1. Walk ${item.miniMap.walkMin} min toward ${item.miniMap.centerLabel}`,
    `2. ${item.miniMap.transitMin} min by transit, or ${item.miniMap.driveMin} min by car`,
    `3. Arrive at ${item.title} (door ${item.traitPhysics.stepFreeDoorWidthIn}" wide)`,
  ];
  return (
    <div data-testid="ontrip-lod3-transit-strip" className="rounded-xl bg-surface border border-line p-3 space-y-2 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink"><Navigation className="h-3.5 w-3.5 text-ink-soft" /> Getting there</span>
        <button type="button" onClick={() => setToast(`Sample ride to ${item.title}, about ${item.miniMap.driveMin} min. No car was ordered.`)}
          className="btn-glass inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] cursor-pointer"
        ><Car className="h-3.5 w-3.5" /> Get a ride</button>
      </div>
      <div className="space-y-1 text-ink-soft font-mono-tabular text-[12px]">
        {steps.map((step) => <div key={step} className="border-t border-line pt-1">{step}</div>)}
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
    <div data-testid="ontrip-lod4-execution-deck" className="photo-glass rounded-[18px] p-4 space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <div className="flex flex-wrap items-center gap-1 rounded-full bg-sunk p-1 border border-line">
          {([
            ['ar_hud', 'Walk there', Compass],
            ['vendor_call', 'Call them', PhoneCall],
            ['rebook_vault', 'Change or receipts', Receipt],
          ] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${tab === id ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'}`}
            ><Icon className="h-3.5 w-3.5" /> {label}</button>
          ))}
        </div>
        {onClose && (
          <button type="button" aria-label="Close execution deck" onClick={onClose} className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {tab === 'ar_hud' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl bg-surface border border-line-strong p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[12px] font-mono-tabular text-ink">
              <span>Head east-northeast</span>
              <span>{item.miniMap.walkMin} min walk · {item.distanceToCenterMi.toFixed(1)} mi</span>
            </div>
            <div className="text-[15px] font-bold text-ink">Follow the coastal path to {item.title}</div>
            <div className="text-[12px] text-ink-soft">Step-free: {item.traitPhysics.stepFreeDoorWidthIn}&quot; door, {item.traitPhysics.elevatorWidthIn}&quot; lift. Look for {item.miniMap.centerLabel}.</div>
          </div>
          <LocalLanguageTaxiCard item={item} />
        </div>
      )}

      {tab === 'vendor_call' && (
        <div className="rounded-xl bg-surface border border-line p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-ink">{item.specs.conciergeName} · front desk</div>
            <div className="text-[12px] font-mono-tabular text-muted">{item.specs.conciergePhone} · practice calls only</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => {
              const entry = useLayer5Store.getState().startSandboxHoldCall('trattoria_booking', 'US-CA', 'US-HI');
              useLayer5Store.getState().simulateAgentAnswered(entry.id);
            }} className="btn-glass rounded-full px-3 py-1 text-[12px] cursor-pointer">Practice call</button>
            <button type="button" onClick={() => activeHoldCallId ? useLayer5Store.getState().takeOverSandboxCall(activeHoldCallId) : useLayer5Store.getState().setCommsDrawerOpen(true)}
              className="btn-glass rounded-full px-3 py-1 text-[12px] cursor-pointer"
            >Take over the call</button>
            <button type="button" onClick={() => { useLayer5Store.getState().stageTemplateComm('sms_driver'); useLayer5Store.getState().setCommsDrawerOpen(true); }}
              className="btn-glass rounded-full px-3 py-1 text-[12px] cursor-pointer"
            ><Languages className="inline h-3 w-3 mr-1" /> Text the driver</button>
          </div>
        </div>
      )}

      {tab === 'rebook_vault' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
          <ScannableQrPassWidget item={item} sizePx={92} />
          <div className="rounded-xl bg-surface border border-line p-3 space-y-2">
            <div className="font-semibold text-ink">Change your booking or save a receipt</div>
            <div className="text-[12px] text-muted font-mono-tabular">${item.effectiveCost.toLocaleString()} after perks. {item.specs.refundable ? 'Free to change' : 'You approve any extra cost first'}</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => useLayer4Store.getState().openTier3Modal(item.id)} className="btn-glass rounded-full px-3 py-1 text-[12px] cursor-pointer">Change booking</button>
              <button type="button" onClick={() => {
                useLayer4Store.getState().addSharedExpense({ title: `${item.title} On-Trip Receipt`, amount: item.effectiveCost, currency: 'USD', paidByUserId: 'user-maya', splitAmongUserIds: ['user-maya', 'user-alex', 'peer-sarah'] });
                setToast(`Saved a $${item.effectiveCost.toLocaleString()} receipt in your shared expenses`);
              }} className="btn-glass rounded-full px-3 py-1 text-[12px] cursor-pointer">Save receipt</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
