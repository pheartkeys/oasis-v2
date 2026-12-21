import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, QrCode, ShieldAlert, Unlock, WifiOff } from 'lucide-react';
import {
  buildLocalLanguageTaxiCard, buildMultilingualAllergyCard, computeOnTripTimelineState, generateDeterministicQrSvg,
} from '@oasis/shared';
import { defaultOfflineVault, type OfflineOnTripBundle } from '../../pwa/offlineVault';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';

export const NowLockedBar = React.memo(function NowLockedBar() {
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const offlineSimMode = useTripRegistryStore((s) => s.offlineSimMode);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const viewportWidth = useSpatialStore((s) => s.viewport.width);

  const nowLocked = useLayer5Store((s) => s.contexts[activeTripId]?.nowLocked ?? false);
  const nowLockedIndex = useLayer5Store((s) => s.contexts[activeTripId]?.nowLockedIndex ?? 0);
  const offsetMin = useLayer5Store((s) => s.contexts[activeTripId]?.onTripNowOffsetMin ?? 0);
  const setNowLocked = useLayer5Store((s) => s.setNowLocked);
  const stepNowLocked = useLayer5Store((s) => s.stepNowLocked);

  const [expanded, setExpanded] = useState(false);
  const [bundle, setBundle] = useState<OfflineOnTripBundle | null>(null);
  const swipeStartX = useRef<number | null>(null);

  useEffect(() => {
    if (viewMode !== 'on_trip') return;
    void defaultOfflineVault.getOnTripBundle(activeTripId).then(setBundle);
  }, [activeTripId, nowLocked, offlineSimMode, tripSegments.length, viewMode]);

  const timeline = useMemo(() => {
    const first = tripSegments[0];
    const parsed = first ? Date.parse(first.checkIn.includes('T') ? first.checkIn : `${first.checkIn.slice(0, 10)}T15:00:00Z`) : NaN;
    const base = Number.isFinite(parsed) && Math.abs(parsed - Date.now()) > 48 * 3_600_000 ? parsed + 15 * 60_000 : Date.now();
    return computeOnTripTimelineState({ segments: tripSegments, catalog: items, nowMs: base + offsetMin * 60_000 });
  }, [items, offsetMin, tripSegments]);

  if (viewMode !== 'on_trip') return null;

  if (!nowLocked) {
    if (viewportWidth >= 768) return null;
    return (
      <button type="button" data-testid="now-locked-mobile-trigger" onClick={() => setNowLocked(true)}
        className="oasis-amber-btn fixed bottom-20 right-3 z-35 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[11.5px] shadow-xl cursor-pointer md:hidden"
      >
        <Lock className="h-3.5 w-3.5" /> Lock to Now
      </button>
    );
  }

  const total = Math.max(1, timeline.segments.length);
  const safeIdx = Math.min(total - 1, Math.max(0, nowLockedIndex));
  const seg = timeline.segments[safeIdx];
  const fallbackItem = items.find((i) => i.id === seg?.itemId) ?? items[0];
  const segId = seg?.segmentId ?? 'seg-fallback';
  const title = seg?.title ?? fallbackItem?.title ?? 'Active Segment';

  const qrEntry = bundle?.qrPasses.find((q) => q.segmentId === segId) ?? {
    qrCode: seg?.qrCode ?? fallbackItem?.specs.qrPassCode ?? 'OAS-OFFLINE-PASS',
    svgMarkup: generateDeterministicQrSvg(seg?.qrCode ?? fallbackItem?.specs.qrPassCode ?? 'OAS-OFFLINE-PASS', 88).svgMarkup,
  };
  const taxi = bundle?.taxiCards.find((t) => t.segmentId === segId)?.card
    ?? buildLocalLanguageTaxiCard(fallbackItem?.location ?? 'Maui, HI', title, seg?.localTaxiAddress);
  const allergy = bundle?.allergyCard ?? buildMultilingualAllergyCard(['Tree Nuts', 'Shellfish']);

  return (
    <aside aria-label="One-Handed Now-Locked Segment Stepper" data-testid="now-locked-bar"
      onPointerDown={(e) => { swipeStartX.current = e.clientX; }}
      onPointerUp={(e) => {
        if (swipeStartX.current === null) return;
        const dx = e.clientX - swipeStartX.current;
        swipeStartX.current = null;
        if (Math.abs(dx) > 42) stepNowLocked(dx < 0 ? 1 : -1, total);
      }}
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-35 w-[min(95vw,560px)] rounded-2xl bg-[#12141C]/90 backdrop-blur-2xl border border-amber-400/40 p-3 shadow-[0_24px_64px_rgba(0,0,0,0.78)] text-[12px]"
    >
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous segment" onClick={() => stepNowLocked(-1, total)}
          className="rounded-xl bg-white/10 hover:bg-white/15 p-2 text-white cursor-pointer"
        ><ChevronLeft className="h-4 w-4" /></button>

        <div className="min-w-0 flex-1 text-center">
          <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono-tabular text-amber-300">
            <span>STEP {safeIdx + 1}/{total}</span>
            <span>·</span>
            <span>{seg?.status === 'active_now' ? 'ACTIVE NOW' : `IN ${seg?.countdownMinutes ?? 15}m`}</span>
            {offlineSimMode && <span className="inline-flex items-center gap-0.5 text-emerald-300"><WifiOff className="h-3 w-3" /> OFFLINE VAULT</span>}
          </div>
          <div className="truncate text-[14px] font-bold text-white">{title}</div>
          <div className="text-[10.5px] text-zinc-400 font-mono-tabular">
            Walk {seg?.liveGpsWalkMin ?? 6}m · Transit {seg?.liveGpsTransitMin ?? 9}m
          </div>
        </div>

        <button type="button" aria-label="Next segment" onClick={() => stepNowLocked(1, total)}
          className="rounded-xl bg-white/10 hover:bg-white/15 p-2 text-white cursor-pointer"
        ><ChevronRight className="h-4 w-4" /></button>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/12 pt-2">
        <button type="button" data-testid="now-locked-expand-pass" onClick={() => setExpanded((v) => !v)}
          className="oasis-amber-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] cursor-pointer"
        ><QrCode className="h-3.5 w-3.5" /> {expanded ? 'Hide Offline QR & Show-Cards' : 'Show Offline QR, Taxi & Allergy Pass'}</button>
        <button type="button" onClick={() => setNowLocked(false)}
          className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 px-3 py-1.5 text-[11px] text-zinc-200 cursor-pointer"
        ><Unlock className="h-3.5 w-3.5" /> Unlock</button>
      </div>

      {expanded && (
        <div data-testid="now-locked-offline-cards" className="mt-2.5 grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2.5 rounded-xl bg-[#090A0F] border border-white/12 p-2.5">
          <div className="mx-auto rounded-lg bg-white p-1" dangerouslySetInnerHTML={{ __html: qrEntry.svgMarkup }} />
          <div className="min-w-0 space-y-1.5 text-[11px]">
            <div className="font-mono-tabular font-bold text-amber-300">{qrEntry.qrCode}</div>
            <div className="rounded-lg bg-white/[0.05] border border-white/10 p-1.5">
              <div className="text-[10px] text-zinc-400">Taxi ({taxi.localeCode}):</div>
              <div className="font-semibold text-white">{taxi.driverPromptLocal}</div>
              <div className="text-[10px] text-amber-200">{taxi.localScriptAddress}</div>
            </div>
            <div className="rounded-lg bg-rose-950/45 border border-rose-400/35 p-1.5 text-rose-100 text-[10.5px]">
              <ShieldAlert className="inline h-3 w-3 text-rose-400 mr-1" />
              <strong>{allergy.translations.JA.lang}/{allergy.translations.EN.lang}:</strong> {allergy.translations.EN.allergenListLocal} ({allergy.translations.JA.allergenListLocal})
            </div>
          </div>
        </div>
      )}
    </aside>
  );
});
