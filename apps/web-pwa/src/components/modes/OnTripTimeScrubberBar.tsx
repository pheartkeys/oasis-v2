import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, CloudRain, Clock, Database, Lock, Plane, Plus, Sparkles, Unlock, WifiOff, Zap } from 'lucide-react';
import {
  buildLocalLanguageTaxiCard, buildMultilingualAllergyCard, commandBus, computeOnTripTimelineState,
  detectScheduleGapsAndFillers, generateDeterministicQrSvg, slotFillerIntoGap, type ScheduleGapWindow, type TripSegment,
} from '@oasis/shared';
import { defaultOfflineVault } from '../../pwa/offlineVault';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';
import { HudMenu, closeHudMenu } from '../hud/HudMenu';

function resolvePlayheadMs(segments: readonly TripSegment[], offsetMin: number): number {
  const realNow = Date.now();
  if (segments.length === 0) return realNow + offsetMin * 60_000;
  const raw = segments[0].checkIn.includes('T') ? segments[0].checkIn : `${segments[0].checkIn.slice(0, 10)}T15:00:00Z`;
  const parsed = Date.parse(raw);
  const anchor = Number.isFinite(parsed) && Math.abs(parsed - realNow) > 48 * 3_600_000 ? parsed + 15 * 60_000 : realNow;
  return anchor + offsetMin * 60_000;
}

export const OnTripTimeScrubberBar = React.memo(function OnTripTimeScrubberBar() {
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const offlineSimMode = useTripRegistryStore((s) => s.offlineSimMode);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const items = useSpatialStore((s) => s.items);
  const compareTrayIds = useSpatialStore((s) => s.compareTrayIds);
  const toggleCompareTrayItem = useSpatialStore((s) => s.toggleCompareTrayItem);
  const setToast = useSpatialStore((s) => s.setToast);

  const offsetMin = useLayer5Store((s) => s.contexts[activeTripId]?.onTripNowOffsetMin ?? 0);
  const nowLocked = useLayer5Store((s) => s.contexts[activeTripId]?.nowLocked ?? false);
  const setOnTripNowOffsetMin = useLayer5Store((s) => s.setOnTripNowOffsetMin);
  const setNowLocked = useLayer5Store((s) => s.setNowLocked);
  const triggerDisruption = useLayer5Store((s) => s.triggerDisruption);

  const [gapsOpen, setGapsOpen] = useState(false);
  const [vaultCachedCount, setVaultCachedCount] = useState(0);

  const nowMs = useMemo(() => resolvePlayheadMs(tripSegments, offsetMin), [offsetMin, tripSegments]);
  const timeline = useMemo(() => computeOnTripTimelineState({ segments: tripSegments, catalog: items, nowMs }), [items, nowMs, tripSegments]);

  const gaps = useMemo<ScheduleGapWindow[]>(() => {
    let segs: readonly TripSegment[] = tripSegments;
    if (tripSegments.length === 1) {
      const s0 = tripSegments[0], d = s0.checkIn.slice(0, 10);
      const dinner = items.find((i) => i.id !== s0.itemId && i.vertical === 'experience') ?? items[1] ?? items[0];
      if (dinner) segs = [s0, { ...s0, id: `seg-virtual-evening-${s0.tripId}`, itemId: dinner.id, title: dinner.title, vertical: dinner.vertical, checkIn: `${d}T19:30:00Z`, checkOut: `${d}T21:30:00Z`, pinnedAt: s0.pinnedAt + 1000 }];
    }
    return detectScheduleGapsAndFillers({ segments: segs, catalog: items, minGapMinutes: 60 });
  }, [items, tripSegments]);

  useEffect(() => {
    if (viewMode !== 'on_trip') return;
    const byId = new Map(items.map((i) => [i.id, i]));
    const src = tripSegments.length > 0 ? tripSegments : items.slice(0, 2).map((it, idx) => ({
      id: `seg-fallback-${it.id}`, tripId: activeTripId, itemId: it.id, title: it.title, vertical: it.vertical,
      ring: it.ring, location: it.location, checkIn: '2027-07-12', checkOut: '2027-07-13', guests: 2,
      price: it.price, effectiveCost: it.effectiveCost, selectedTierName: 'Standard', refundable: true, pinnedAt: idx,
    }));
    const bundle = {
      tripId: activeTripId, cachedAt: Date.now(),
      qrPasses: src.map((s) => {
        const code = byId.get(s.itemId)?.specs.qrPassCode ?? `OAS-PASS-${s.id.toUpperCase()}`;
        return { segmentId: s.id, title: s.title, qrCode: code, svgMarkup: generateDeterministicQrSvg(code, 96).svgMarkup };
      }),
      taxiCards: src.map((s) => ({ segmentId: s.id, card: buildLocalLanguageTaxiCard(s.location, s.title, byId.get(s.itemId)?.specs.localTaxiAddress) })),
      allergyCard: buildMultilingualAllergyCard(['Tree Nuts', 'Shellfish']),
      vectorRouteCoords: src.map((s, idx) => ({
        segmentId: s.id, title: s.title, lat: byId.get(s.itemId)?.miniMap.lat ?? 20.92 + idx * 0.03, lng: byId.get(s.itemId)?.miniMap.lng ?? -156.69 + idx * 0.03,
      })),
    };
    void defaultOfflineVault.cacheOnTripBundle(bundle).then(() => setVaultCachedCount(bundle.qrPasses.length));
  }, [activeTripId, items, tripSegments, viewMode]);

  if (viewMode !== 'on_trip') return null;

  const activeSeg = timeline.segments.find((s) => s.segmentId === (timeline.activeSegmentId ?? timeline.nextUpSegmentId)) ?? timeline.segments[0];
  const offsetLabel = `${offsetMin < 0 ? '−' : '+'}${Math.floor(Math.abs(offsetMin) / 60)}h ${Math.abs(offsetMin) % 60}m`;

  const handleSlotFiller = (gap: ScheduleGapWindow, itemId: string) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const prev = [...tripSegments], next = slotFillerIntoGap(tripSegments, gap, target, activeTripId);
    commandBus.dispatchTransaction({
      tripId: activeTripId, source: 'human', kind: 'trip_dock_pin', label: `Slot ${target.title} into ${gap.gapMinutes}m gap`,
      apply: () => useSpatialStore.setState((s) => ({ tripSegments: next, historyRevision: s.historyRevision + 1 })),
      revert: () => useSpatialStore.setState((s) => ({ tripSegments: prev, historyRevision: s.historyRevision + 1 })),
    });
    setToast(`Added "${target.title}" to your free time`);
    setGapsOpen(false);
  };

  return (
    <section aria-label="On-Trip Live Time Scrubber and Disruption Controls" data-testid="ontrip-time-scrubber"
      className="fixed top-(--hud-top) left-2.5 right-2.5 z-28 pointer-events-auto rounded-2xl bg-surface backdrop-blur-2xl border border-line px-3.5 py-2 shadow-panel text-[13px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-[240px] flex-1">
          <button type="button" onClick={() => setOnTripNowOffsetMin(0)}
            className="btn-glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] shadow-glow cursor-pointer shrink-0"
          ><span className="h-2 w-2 rounded-full bg-surface animate-pulse" /> {offsetMin === 0 ? 'Now' : `${offsetLabel} · back to now`}</button>
          <input type="range" aria-label="On-Trip time offset minutes" min={-120} max={480} step={5} value={offsetMin}
            onChange={(e) => setOnTripNowOffsetMin(Number(e.target.value))} className="w-full max-w-[210px] accent-coral cursor-pointer"
          />
          {activeSeg && (
            <span className="hidden xl:inline-flex items-center gap-1 truncate text-ink-soft font-mono-tabular">
              <Clock className="h-3 w-3 text-ink shrink-0" />
              <strong className="text-ink truncate max-w-[165px]">{activeSeg.title}</strong>
              <span>({activeSeg.status === 'active_now' ? 'now' : `in ${activeSeg.countdownMinutes}m`})</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setGapsOpen((v) => !v)} data-testid="fluid-gap-filler-toggle"
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-semibold cursor-pointer ${gapsOpen ? 'bg-on text-on-ink border-transparent' : 'bg-sunk text-ink border-line hover:bg-line'}`}
          ><Sparkles className="h-3 w-3" /> Free time ({gaps.length})</button>

          <button type="button" onClick={() => setNowLocked(!nowLocked)} data-testid="now-locked-toggle"
            className={`hidden md:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-semibold cursor-pointer ${nowLocked ? 'bg-on text-on-ink border-transparent' : 'bg-sunk text-ink border-line hover:text-ink'}`}
          >{nowLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />} Just what's next</button>

          <span data-testid="offline-vault-indicator" className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-mono-tabular ${offlineSimMode ? 'bg-ink/[0.07] border-ink/50 text-ink' : 'bg-emerald-100 border-emerald-300 text-emerald-800'}`}>
            {offlineSimMode ? <WifiOff className="h-3 w-3" /> : <Database className="h-3 w-3" />}
            {offlineSimMode ? `Offline, ${vaultCachedCount} saved` : `${vaultCachedCount} saved offline`}
          </span>

          <HudMenu id="ontrip-changed-menu" label="Something changed?" testId="ontrip-changed-btn" className="w-52"
            trigger="Something changed?"
            triggerClassName="rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-300 px-2.5 py-1 text-[12px] font-semibold text-rose-800 cursor-pointer"
          >
            {([
              ['flight_delay', 165, 'Flight late', Plane],
              ['weather_washout', 120, 'Bad weather', CloudRain],
              ['venue_closure', 120, 'Place closed', AlertTriangle],
              ['pace_slip', 40, 'Running late', Zap],
            ] as const).map(([kind, mins, label, Icon]) => (
              <button key={kind} type="button" onClick={(e) => { closeHudMenu(e); triggerDisruption(kind, mins); }}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-[14px] font-medium hover:bg-sunk cursor-pointer"
              ><Icon className="h-4 w-4 text-rose-700" /> {label}</button>
            ))}
          </HudMenu>
        </div>
      </div>

      {gapsOpen && (
        <div data-testid="gap-filler-popover" className="mt-2.5 rounded-xl bg-surface border border-line p-3 space-y-2">
          {gaps.length === 0 ? <div className="text-muted text-[12px]">No gaps of an hour or more in your plan.</div> : gaps.slice(0, 2).map((gap) => (
            <div key={gap.id} className="space-y-1.5">
              <div className="text-[12px] font-semibold text-ink">{gap.label}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {gap.fillerCandidates.map((cand) => (
                  <div key={cand.item.id} className="rounded-xl bg-surface border border-line p-2.5 flex flex-col justify-between gap-2">
                    <div>
                      <div className="font-semibold text-ink text-[13px] truncate">{cand.item.title}</div>
                      <div className="text-[11px] text-muted font-mono-tabular">{cand.estimatedDurationMin} min · {cand.walkMin} min walk · ${cand.item.effectiveCost}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => toggleCompareTrayItem(cand.item.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${compareTrayIds.includes(cand.item.id) ? 'bg-sky-400 text-ink border-sky-500' : 'bg-ink/[0.06] text-ink border-line'}`}
                      ><ArrowLeftRight className="h-2.5 w-2.5" /> Compare</button>
                      <button type="button" onClick={() => handleSlotFiller(gap, cand.item.id)}
                        className="btn-primary flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] cursor-pointer"
                      ><Plus className="h-3 w-3" /> Add here</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
});
