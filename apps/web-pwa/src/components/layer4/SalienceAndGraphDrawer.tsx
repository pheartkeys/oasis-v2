import React, { useMemo, useState } from 'react';
import { Coins, GitBranch, Minus, Plus, RotateCcw, Sliders, X } from 'lucide-react';
import {
  compareScenarioBranchGraphs, validateTripGraph, type FxCurrency, type IcsBusyWindow,
  type PortfolioRole, type SalienceDimensionKey, type ScenarioBranchRecord, type TripGraphSegmentInput,
} from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const CURRENCIES: readonly FxCurrency[] = ['USD', 'EUR', 'JPY', 'GBP'];
const STEER_DIMS: ReadonlyArray<{ key: SalienceDimensionKey; label: string }> = [
  { key: 'effectiveCost', label: 'Net Effective Cost' },
  { key: 'pointEfficiency', label: 'Point Arbitrage' },
  { key: 'rating', label: 'Guest Rating' },
  { key: 'distanceToCenterMi', label: 'Central Proximity' },
  { key: 'wifiMbps', label: 'Work Wi-Fi' },
  { key: 'refundability', label: 'Refundable Flex' },
];
const SAMPLE_ICS: IcsBusyWindow[] = [
  { id: 'ics-1', title: 'Board Strategy Sync', startIso: '2026-07-12T16:00:00Z', endIso: '2026-07-12T17:30:00Z' },
];

export const SalienceAndGraphDrawer = React.memo(function SalienceAndGraphDrawer() {
  const open = useLayer4Store((s) => s.salienceDrawerOpen);
  const setSalienceDrawerOpen = useLayer4Store((s) => s.setSalienceDrawerOpen);
  const nudgeSalienceWeight = useLayer4Store((s) => s.nudgeSalienceWeight);
  const resetLearnedTendencies = useLayer4Store((s) => s.resetLearnedTendencies);
  const addSharedExpense = useLayer4Store((s) => s.addSharedExpense);
  const setDisplayCurrency = useLayer4Store((s) => s.setDisplayCurrency);
  const computeNetIous = useLayer4Store((s) => s.computeNetIous);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const saliencePolicy = useSpatialStore((s) => s.saliencePolicy);
  const layout = useSpatialStore((s) => s.layout);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const ctx = useLayer4Store((s) => s.contexts[activeTripId]);

  const [expTitle, setExpTitle] = useState('Omakase Dinner');
  const [expAmount, setExpAmount] = useState('240');
  const [expPayer, setExpPayer] = useState('Maya');

  const roleCounts = useMemo(() => {
    const counts: Record<PortfolioRole, number> = { core_fit: 0, pareto_contrast: 0, opportunity_probe: 0 };
    for (const r of Object.values(layout.rectsById)) counts[r.portfolioRole] += 1;
    return counts;
  }, [layout.rectsById]);

  const graphAnalysis = useMemo(() => {
    const segs: TripGraphSegmentInput[] = tripSegments.length > 0 ? tripSegments : [
      {
        id: 'demo-flt-1', tripId: activeTripId, itemId: 'flt-ord-hnl', title: 'UA 219 ORD → HNL',
        vertical: 'private_jet', ring: 3, location: 'Honolulu', checkIn: '2026-07-12', checkOut: '2026-07-12',
        departIso: '2026-07-12T10:00:00Z', arriveIso: '2026-07-13T02:15:00Z', arrivalDayOffset: 1,
        originIata: 'ORD', destIata: 'HNL', guests: 2, price: 980, effectiveCost: 855,
        selectedTierName: 'Economy Plus', refundable: true, pinnedAt: 1, isFlight: true,
      },
      {
        id: 'demo-stay-1', tripId: activeTripId, itemId: 'mvc-maui-ocean-club', title: 'Maui Ocean Club Villa',
        vertical: 'resort', ring: 1, location: 'Maui, Hawaii', checkIn: '2026-07-12', checkOut: '2026-07-17',
        guests: 4, price: 3200, effectiveCost: 1940, selectedTierName: '1BR Villa', refundable: true, pinnedAt: 2,
      },
    ];
    const validation = validateTripGraph(segs, { icsBusyWindows: SAMPLE_ICS });
    const list = Object.values(getActiveRuntime().multiDoc.getPublicSnapshot().branches);
    const branchA: ScenarioBranchRecord = list[0] ?? { branchId: 'main', name: 'Branch A (Current)', parentBranchId: null, createdAt: 1, segments: segs };
    const branchB: ScenarioBranchRecord = list[1] ?? {
      branchId: 'alt-safe', name: 'Branch B (+1d Buffer)', parentBranchId: 'main', createdAt: 2,
      segments: segs.map((s) => (s.isFlight ? s : { ...s, checkIn: '2026-07-13', effectiveCost: Math.max(200, s.effectiveCost - 180) })),
    };
    return { validation, comparison: compareScenarioBranchGraphs(branchA, branchB, { icsBusyWindows: SAMPLE_ICS }) };
  }, [activeTripId, getActiveRuntime, tripSegments]);

  if (!open) return null;

  const displayCurrency = ctx?.displayCurrency ?? 'USD';
  const expenses = ctx?.sharedExpenses ?? [];
  const ious = computeNetIous(activeTripId);
  const meta = ctx?.compiledMeta;
  const iw = meta?.interactions ?? {
    hardEvent_x_connectionFragility: 0.15, expiringFifoPoints_x_weekendCashSpike: 0.82,
    groupDivergence_x_leastMisery: 0.25, bleisureWork_x_quietWifi: 0.15,
  };
  const totalRects = Math.max(1, roleCounts.core_fit + roleCounts.pareto_contrast + roleCounts.opportunity_probe);

  return (
    <aside role="dialog" aria-label="Salience Mix, Trip Graph, and FX IOU Inspector" data-testid="salience-graph-drawer" data-scroll-isolated="true"
      className="fixed top-14 right-3 bottom-4 z-40 w-full max-w-[430px] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[11.5px]"
    >
      <div className="flex items-center justify-between border-b border-white/12 px-4 py-3">
        <span className="font-bold text-white text-[13px] flex items-center gap-1.5">
          <Sliders className="h-4 w-4 text-amber-400" /> Salience, Trip Graph &amp; FX Ledger
        </span>
        <button type="button" aria-label="Close salience drawer" onClick={() => setSalienceDrawerOpen(false)} className="rounded-full bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-4 space-y-4">
        <section className="space-y-2 rounded-2xl bg-black/45 border border-white/12 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-amber-200">1. Salience &amp; MMR Mix ({meta?.temporalRunwayBand ?? 'cliff_30_90d'})</span>
            <button type="button" onClick={() => resetLearnedTendencies(activeTripId)} className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-200 cursor-pointer">
              <RotateCcw className="h-3 w-3" /> Reset Learned Tendencies
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-[10px]">
            <div className="rounded-lg bg-white/[0.04] p-1.5">Core: {roleCounts.core_fit} ({Math.round((roleCounts.core_fit / totalRects) * 100)}%)</div>
            <div className="rounded-lg bg-white/[0.04] p-1.5">Contrast: {roleCounts.pareto_contrast} ({Math.round((roleCounts.pareto_contrast / totalRects) * 100)}%)</div>
            <div className="rounded-lg bg-white/[0.04] p-1.5 text-amber-200">Probe: {roleCounts.opportunity_probe} ({Math.round((roleCounts.opportunity_probe / totalRects) * 100)}%)</div>
          </div>
          <div className="grid grid-cols-2 gap-1 font-mono-tabular text-[10px] text-zinc-400">
            <span>Anchor×Fragility: {iw.hardEvent_x_connectionFragility}</span>
            <span>FIFO×WkndSpike: {iw.expiringFifoPoints_x_weekendCashSpike}</span>
            <span>Group×LeastMisery: {iw.groupDivergence_x_leastMisery}</span>
            <span>Bleisure×WiFi: {iw.bleisureWork_x_quietWifi}</span>
          </div>
          {meta?.precedenceRulesApplied?.length ? (
            <div className="flex flex-wrap gap-1">
              {meta.precedenceRulesApplied.map((r) => (
                <span key={r} className="rounded-full bg-amber-400/15 px-2 py-0.5 font-mono-tabular text-[9.5px] text-amber-200">{r}</span>
              ))}
            </div>
          ) : null}
          <div className="space-y-1 pt-1">
            {STEER_DIMS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-2">
                <span className="text-zinc-300 truncate">{label}</span>
                <div className="flex items-center gap-1.5 font-mono-tabular">
                  <button type="button" onClick={() => nudgeSalienceWeight(key, -0.15)} className="rounded bg-white/10 p-0.5 hover:bg-white/20 cursor-pointer"><Minus className="h-3 w-3" /></button>
                  <span className="w-10 text-center text-white">{saliencePolicy.featureWeights[key].toFixed(2)}</span>
                  <button type="button" onClick={() => nudgeSalienceWeight(key, 0.15)} className="rounded bg-white/10 p-0.5 hover:bg-white/20 cursor-pointer"><Plus className="h-3 w-3" /></button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2 rounded-2xl bg-black/45 border border-white/12 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sky-200 flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-sky-400" /> 2. Directed Trip Graph ({graphAnalysis.validation.checkedSegments} segs)
            </span>
            <span className={`rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${graphAnalysis.validation.valid ? 'bg-emerald-500/20 text-emerald-200' : 'bg-rose-500/20 text-rose-200'}`}>
              {graphAnalysis.validation.criticalCount} crit · {graphAnalysis.validation.warningCount} warn
            </span>
          </div>
          {graphAnalysis.validation.issues.slice(0, 3).map((iss) => (
            <div key={iss.id} className="rounded-xl bg-[#090A0F]/80 border border-white/10 p-2 text-[10.5px]">
              <div className="font-semibold text-amber-200">{iss.title}</div>
              <div className="text-zinc-400">{iss.suggestedFix ?? iss.detail}</div>
            </div>
          ))}
          <div className="rounded-xl bg-sky-500/10 border border-sky-400/30 p-2 text-[10.5px] text-sky-100">
            <strong>Scenario A vs B:</strong> {graphAnalysis.comparison.recommendationReason}
          </div>
        </section>

        <section className="space-y-2 rounded-2xl bg-black/45 border border-white/12 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-emerald-200 flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5 text-emerald-400" /> 3. Multi-Currency FX &amp; IOU Ledger
            </span>
            <div className="flex gap-1 font-mono-tabular">
              {CURRENCIES.map((cur) => (
                <button key={cur} type="button" onClick={() => setDisplayCurrency(cur)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer ${displayCurrency === cur ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/10 text-zinc-300'}`}
                >{cur}</button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const amt = Number(expAmount);
              if (!expTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
              addSharedExpense({ title: expTitle.trim(), paidByUserId: expPayer, amount: amt, currency: displayCurrency, splitAmongUserIds: ['Maya', 'Liam', 'Noah'] });
              setExpTitle('');
            }}
            className="grid grid-cols-12 gap-1.5"
          >
            <input value={expTitle} onChange={(e) => setExpTitle(e.target.value)} placeholder="Expense" className="col-span-5 rounded-lg bg-[#090A0F] border border-white/12 px-2 py-1 text-white" />
            <input type="number" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="Amt" className="col-span-3 rounded-lg bg-[#090A0F] border border-white/12 px-2 py-1 font-mono-tabular text-white" />
            <select value={expPayer} onChange={(e) => setExpPayer(e.target.value)} className="col-span-2 rounded-lg bg-[#090A0F] border border-white/12 px-1 py-1 text-white">
              <option value="Maya">Maya</option><option value="Liam">Liam</option><option value="Noah">Noah</option>
            </select>
            <button type="submit" className="oasis-amber-btn col-span-2 rounded-lg text-[10.5px] cursor-pointer">Add</button>
          </form>

          {ious.length === 0 ? (
            <div className="text-[10.5px] text-zinc-400">
              {expenses.length === 0 ? 'Add a shared expense to compute minimal-transfer net IOUs.' : 'All balances settled.'}
            </div>
          ) : (
            ious.map((iou, idx) => (
              <div key={`${iou.fromUserId}-${iou.toUserId}-${idx}`} className="flex items-center justify-between rounded-lg bg-emerald-500/10 border border-emerald-400/30 px-2.5 py-1 font-mono-tabular text-[11px]">
                <span className="text-zinc-200">{iou.fromUserId} → {iou.toUserId}</span>
                <span className="font-bold text-emerald-300">{iou.currency} {iou.amount.toLocaleString()}</span>
              </div>
            ))
          )}
        </section>
      </div>
    </aside>
  );
});
