import React, { useMemo } from 'react';
import { ChevronDown, Sparkles, X } from 'lucide-react';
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
  const hasQuery = useSpatialStore((s) => s.filters.query.trim() !== '');
  const resetFilters = useSpatialStore((s) => s.resetFilters);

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
      {hasQuery && Object.keys(layout.rectsById).length === 0 && (
        <div role="status" className="smoke absolute left-1/2 top-1/3 z-20 w-[min(22rem,calc(100%-6rem))] -translate-x-1/2 rounded-2xl p-3 text-center">
          <p className="text-[14px] font-semibold text-ink">Nothing matches that search</p>
          <p className="mt-1 text-[13px] text-muted">Try a place, a hotel name or an activity.</p>
          <button type="button" onClick={() => resetFilters()} className="btn-primary mt-2.5 h-7 rounded-full px-3 text-[12px] cursor-pointer">Clear search and filters</button>
        </div>
      )}
      {zoomDetent.progress > 0.02 && (
        <div
          data-testid="zoom-detent-ring"
          style={{ left: `${zoomDetent.cursorX}px`, top: `${zoomDetent.cursorY}px` }}
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5"
        >
          <svg width="56" height="56" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="22" fill="#ffffff" stroke="#d6dee7" strokeWidth="3" />
            <circle
              cx="28" cy="28" r="22" fill="none" stroke="#ff7a62" strokeWidth="3.5" strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE} strokeDashoffset={RING_CIRCUMFERENCE * (1 - zoomDetent.progress)}
              transform="rotate(-90 28 28)"
            />
          </svg>
          {zoomDetent.label && (
            <span className="rounded-full bg-surface border border-line-strong px-2.5 py-0.5 text-[12px] font-semibold text-ink backdrop-blur-xl whitespace-nowrap">
              {zoomDetent.label}
            </span>
          )}
        </div>
      )}

      {searchMode === 'spotlight' && (
        <div data-testid="spotlight-edge-radar" className="pointer-events-none fixed inset-0 z-20">
          {([['N', radar.counts.N, 'top-(--hud-top) left-1/2 -translate-x-1/2'], ['S', radar.counts.S, 'bottom-[calc(var(--hud-bottom)+3.25rem)] left-1/2 -translate-x-1/2'], ['E', radar.counts.E, 'right-3 top-1/2 -translate-y-1/2'], ['W', radar.counts.W, 'left-20 top-1/2 -translate-y-1/2']] as const).map(
            ([dir, cnt, pos]) => cnt > 0 && (
              <div key={dir} className={`fixed ${pos} smoke rounded-full px-2.5 py-0.5 text-[12px] font-mono-tabular font-semibold shadow-glow`}>
                {dir} · {cnt} match{cnt > 1 ? 'es' : ''}
              </div>
            ),
          )}
          {radar.pips.map((pip) => {
            const style: React.CSSProperties =
              pip.edge === 'top' ? { top: 'var(--hud-bar)', left: `${pip.normalizedPos * 100}%` }
              : pip.edge === 'bottom' ? { bottom: 'calc(var(--hud-bottom) + 3rem)', left: `${pip.normalizedPos * 100}%` }
              : pip.edge === 'left' ? { left: '4.5rem', top: `${pip.normalizedPos * 100}%` }
              : { right: '10px', top: `${pip.normalizedPos * 100}%` };
            return (
              <button key={pip.itemId} type="button" style={style} title={pip.title} onClick={() => setFocusedItem(pip.itemId, 3)}
                className="pointer-events-auto fixed h-2.5 w-2.5 rounded-full bg-coral shadow-glow hover:scale-125 transition cursor-pointer"
              />
            );
          })}
        </div>
      )}

      {ambientPills.length > 0 && (
        <details data-testid="opportunity-pills" className="group fixed bottom-(--zoom-y) left-2 z-[28]">
          <summary className="smoke tap flex h-7 w-fit list-none items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold cursor-pointer [&::-webkit-details-marker]:hidden">
            <Sparkles className="h-3.5 w-3.5 text-ink-soft" />
            {ambientPills.length === 1 ? '1 way to save' : `${ambientPills.length} ways to save`}
            <ChevronDown className="h-3.5 w-3.5 rotate-180 text-muted group-open:rotate-0" />
          </summary>
          <ul className="smoke absolute bottom-full left-0 mb-1.5 w-[min(80vw,330px)] divide-y divide-line rounded-2xl">
            {ambientPills.map((pill) => (
              <li key={pill.id} className="flex items-center gap-2 px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold leading-snug">{pill.title}</div>
                  <div className="font-mono-tabular text-[12px] text-ink-soft">Worth about ${Math.round(pill.expectedValue).toLocaleString()}</div>
                </div>
                <button type="button"
                  onClick={() => (pill.itemId ? setFocusedItem(pill.itemId, 3) : pill.category === 'schedule_collision' ? setSalienceDrawerOpen(true) : setLoyaltyWalletOpen(true))}
                  className="btn-glass h-7 whitespace-nowrap px-2.5 text-[12px] cursor-pointer"
                >
                  {pill.itemId ? 'Show me' : pill.category === 'schedule_collision' ? 'Open trip graph' : 'Open wallet'}
                </button>
                <button type="button" aria-label={`Dismiss: ${pill.title}`} onClick={() => snoozeOpportunityPill(pill.id)}
                  className="flex h-7 w-7 pointer-coarse:ml-2 items-center justify-center rounded-full text-muted hover:bg-sunk hover:text-ink cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
});
