import React, { useMemo } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  computeSpotlightEdgeRadarPips, type MosaicItem, type OpportunityAlertPill, type ProactiveWatcherAlert,
} from '@oasis/shared';
import { getTripLayer4Services, useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const RING_CIRCUMFERENCE = 2 * Math.PI * 22;
const CATEGORY_MAP: Record<ProactiveWatcherAlert['category'], OpportunityAlertPill['category']> = {
  banking_cliff: 'banking_cliff', holding_rescue: 'holding_rescue',
  last_minute_reprice: 'reprice', cancellation_churn_61d: 'churn_61d', cash_price_drop: 'price_drop',
};

export const CanvasOverlays = React.memo(function CanvasOverlays() {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const zoomDetent = useSpatialStore((s) => s.zoomDetent);
  const searchMode = useSpatialStore((s) => s.searchMode);
  const layout = useSpatialStore((s) => s.layout);
  const items = useSpatialStore((s) => s.items);
  const camera = useSpatialStore((s) => s.camera);
  const viewport = useSpatialStore((s) => s.viewport);
  const lodStage = useSpatialStore((s) => s.lodStage);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);

  const ctx = useLayer4Store((s) => s.contexts[activeTripId]);
  const snoozeOpportunityPill = useLayer4Store((s) => s.snoozeOpportunityPill);
  const setLoyaltyWalletOpen = useLayer4Store((s) => s.setLoyaltyWalletOpen);
  const setSalienceDrawerOpen = useLayer4Store((s) => s.setSalienceDrawerOpen);

  const itemsById = useMemo(() => {
    const map = new Map<string, MosaicItem>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const radar = useMemo(() => {
    if (searchMode !== 'spotlight') return { pips: [], counts: { N: 0, S: 0, E: 0, W: 0 } };
    const rects = Object.values(layout.rectsById);
    const allPips = computeSpotlightEdgeRadarPips({ rects, itemsById, camera, viewport, maxPips: 256 });
    const counts = { N: 0, S: 0, E: 0, W: 0 };
    for (const p of allPips) counts[p.edge === 'top' ? 'N' : p.edge === 'bottom' ? 'S' : p.edge === 'right' ? 'E' : 'W'] += 1;
    return { pips: allPips.slice(0, 8), counts };
  }, [camera, itemsById, layout.rectsById, searchMode, viewport]);

  const ambientPills = useMemo(() => {
    const snoozed = new Set(ctx?.snoozedPillIds ?? []);
    const friction = lodStage === 'LOD 3' || lodStage === 'LOD 4' ? 900 : 40;
    const candidates: OpportunityAlertPill[] = (ctx?.watcherAlerts ?? [])
      .filter((a) => !snoozed.has(a.id))
      .map((a) => ({
        id: a.id, title: a.title, detail: a.detail, category: CATEGORY_MAP[a.category],
        expectedValue: a.expectedValueUsd, focusFriction: friction, itemId: a.itemId,
        cliffUrgency: a.severity === 'critical' ? 0.92 : a.severity === 'warning' ? 0.65 : 0.42,
      }));
    return getTripLayer4Services(activeTripId).governor.selectVisiblePills(candidates).ambientPills;
  }, [activeTripId, ctx?.snoozedPillIds, ctx?.watcherAlerts, lodStage]);

  return (
    <>
      {zoomDetent.progress > 0.02 && (
        <div
          data-testid="zoom-detent-ring"
          style={{ left: `${zoomDetent.cursorX}px`, top: `${zoomDetent.cursorY}px` }}
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5"
        >
          <svg width="56" height="56" viewBox="0 0 56 56" className="drop-shadow-[0_0_16px_rgba(245,158,11,0.45)]">
            <circle cx="28" cy="28" r="22" fill="rgba(9,10,15,0.75)" stroke="rgba(255,255,255,0.16)" strokeWidth="3" />
            <circle
              cx="28" cy="28" r="22" fill="none" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE} strokeDashoffset={RING_CIRCUMFERENCE * (1 - zoomDetent.progress)}
              transform="rotate(-90 28 28)"
            />
          </svg>
          {zoomDetent.label && (
            <span className="rounded-full bg-[#12141C]/90 border border-amber-400/45 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 backdrop-blur-xl whitespace-nowrap">
              {zoomDetent.label}
            </span>
          )}
        </div>
      )}

      {searchMode === 'spotlight' && (
        <div data-testid="spotlight-edge-radar" className="pointer-events-none fixed inset-0 z-20">
          {([['N', radar.counts.N, 'top-14 left-1/2 -translate-x-1/2'], ['S', radar.counts.S, 'bottom-20 left-1/2 -translate-x-1/2'], ['E', radar.counts.E, 'right-3 top-1/2 -translate-y-1/2'], ['W', radar.counts.W, 'left-3 top-1/2 -translate-y-1/2']] as const).map(
            ([dir, cnt, pos]) => cnt > 0 && (
              <div key={dir} className={`fixed ${pos} rounded-full bg-[#12141C]/90 border border-amber-400/50 px-2.5 py-0.5 text-[11px] font-mono-tabular font-semibold text-amber-300 backdrop-blur-2xl shadow-[0_0_18px_rgba(245,158,11,0.3)]`}>
                {dir} · {cnt} match{cnt > 1 ? 'es' : ''}
              </div>
            ),
          )}
          {radar.pips.map((pip) => {
            const style: React.CSSProperties =
              pip.edge === 'top' ? { top: '54px', left: `${pip.normalizedPos * 100}%` }
              : pip.edge === 'bottom' ? { bottom: '76px', left: `${pip.normalizedPos * 100}%` }
              : pip.edge === 'left' ? { left: '10px', top: `${pip.normalizedPos * 100}%` }
              : { right: '10px', top: `${pip.normalizedPos * 100}%` };
            return (
              <button key={pip.itemId} type="button" style={style} title={pip.title} onClick={() => setFocusedItem(pip.itemId, 3)}
                className="pointer-events-auto fixed h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_12px_#F59E0B] hover:scale-125 transition cursor-pointer"
              />
            );
          })}
        </div>
      )}

      {ambientPills.length > 0 && (
        <div data-testid="opportunity-pills" className="fixed bottom-24 left-16 z-30 flex flex-col gap-1.5 max-w-[330px]">
          {ambientPills.map((pill) => (
            <div key={pill.id} className="flex items-center gap-2 rounded-2xl bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 px-3 py-2 text-[11px] shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
              <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white truncate">{pill.title}</div>
                <div className="text-[10px] text-amber-200/90 font-mono-tabular">Est. +${pill.expectedValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} value</div>
              </div>
              <button type="button"
                onClick={() => (pill.itemId ? setFocusedItem(pill.itemId, 3) : pill.category === 'schedule_collision' ? setSalienceDrawerOpen(true) : setLoyaltyWalletOpen(true))}
                className="rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 px-2 py-0.5 text-[10px] font-semibold text-amber-200 whitespace-nowrap cursor-pointer"
              >
                {pill.itemId ? 'Focus' : pill.category === 'schedule_collision' ? 'Open Trip Graph' : 'Open Wallet'}
              </button>
              <button type="button" aria-label="Snooze opportunity pill" onClick={() => snoozeOpportunityPill(pill.id)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
});
