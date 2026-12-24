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
        className="btn-primary dock-right fixed bottom-40 z-[34] inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] shadow-xl cursor-pointer md:hidden"
      >
        <Lock className="h-3.5 w-3.5" /> Just what's next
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
      className="fixed bottom-[5.75rem] left-1/2 -translate-x-1/2 z-35 w-[min(95vw,560px)] rounded-2xl bg-surface backdrop-blur-2xl border border-line-strong p-3 shadow-panel text-[13px]"
    >
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous segment" onClick={() => stepNowLocked(-1, total)}
          className="rounded-xl bg-ink/[0.06] hover:bg-ink/10 p-2 text-ink cursor-pointer"
        ><ChevronLeft className="h-4 w-4" /></button>

        <div className="min-w-0 flex-1 text-center">
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono-tabular text-ink">
            <span>{safeIdx + 1} of {total}</span>
            <span>·</span>
            <span>{seg?.status === 'active_now' ? 'Happening now' : `In ${seg?.countdownMinutes ?? 15} min`}</span>
            {offlineSimMode && <span className="inline-flex items-center gap-0.5 text-emerald-800"><WifiOff className="h-3 w-3" /> Offline copy</span>}
          </div>
          <div className="truncate text-[15px] font-bold text-ink">{title}</div>
          <div className="text-[12px] text-muted font-mono-tabular">
            {seg?.liveGpsWalkMin ?? 6} min walk · {seg?.liveGpsTransitMin ?? 9} min transit
          </div>
        </div>

        <button type="button" aria-label="Next segment" onClick={() => stepNowLocked(1, total)}
          className="rounded-xl bg-ink/[0.06] hover:bg-ink/10 p-2 text-ink cursor-pointer"
        ><ChevronRight className="h-4 w-4" /></button>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line pt-2">
        <button type="button" data-testid="now-locked-expand-pass" onClick={() => setExpanded((v) => !v)}
          className="btn-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-[12px] cursor-pointer"
        ><QrCode className="h-3.5 w-3.5" /> {expanded ? 'Hide pass and cards' : 'Show pass, taxi and allergy cards'}</button>
        <button type="button" onClick={() => setNowLocked(false)}
          className="inline-flex items-center gap-1 rounded-xl bg-ink/[0.06] hover:bg-ink/10 px-3 py-1.5 text-[12px] text-ink cursor-pointer"
        ><Unlock className="h-3.5 w-3.5" /> Show everything</button>
      </div>

      {expanded && (
        <div data-testid="now-locked-offline-cards" className="mt-2.5 grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2.5 rounded-xl bg-surface border border-line p-2.5">
          <div className="mx-auto rounded-lg bg-white p-1" dangerouslySetInnerHTML={{ __html: qrEntry.svgMarkup }} />
          <div className="min-w-0 space-y-1.5 text-[12px]">
            <div className="font-mono-tabular font-bold text-ink">{qrEntry.qrCode}</div>
            <div className="rounded-lg bg-sunk border border-line p-1.5">
              <div className="text-[11px] text-muted">Taxi ({taxi.localeCode}):</div>
              <div className="font-semibold text-ink">{taxi.driverPromptLocal}</div>
              <div className="text-[11px] text-ink">{taxi.localScriptAddress}</div>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-300 p-1.5 text-rose-800 text-[12px]">
              <ShieldAlert className="inline h-3 w-3 text-rose-700 mr-1" />
              <strong>{allergy.translations.JA.lang}/{allergy.translations.EN.lang}:</strong> {allergy.translations.EN.allergenListLocal} ({allergy.translations.JA.allergenListLocal})
            </div>
          </div>
        </div>
      )}
    </aside>
  );
});
