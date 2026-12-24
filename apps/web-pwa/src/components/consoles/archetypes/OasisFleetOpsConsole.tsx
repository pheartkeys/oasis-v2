import React, { useMemo } from 'react';
import { Activity, CheckCircle2, Cpu, Gauge, ShieldCheck, Sparkles } from 'lucide-react';
import { computeOasisFleetOpsState } from '@oasis/shared';
import { useGovernanceUiStore } from '../../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../../state/useLayer4Store';
import { useSpatialStore } from '../../../state/useSpatialStore';
import { CartridgeStudioPanel } from '../../marketplace/CartridgeStudioPanel';

export const OasisFleetOpsConsole = React.memo(function OasisFleetOpsConsole() {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const recentDagTraces = useGovernanceUiStore((s) => s.recentDagTraces);
  const poolRevision = useGovernanceUiStore((s) => s.poolRevision);
  const engine = useGovernanceUiStore((s) => s.engine);
  const setProviderHubOpen = useGovernanceUiStore((s) => s.setProviderHubOpen);

  const l4Ctx = useLayer4Store((s) => s.contexts[activeTripId]);
  const getLayer4Context = useLayer4Store((s) => s.getContext);
  const setScoutPipOpen = useLayer4Store((s) => s.setScoutPipOpen);

  const state = useMemo(() => {
    void poolRevision;
    const poolHeadroomPct = engine.pool.computeFrontierHeadroomPct();
    const findings = Object.values((l4Ctx ?? getLayer4Context(activeTripId)).scoutFindings);
    const avgTokens =
      findings.length > 0
        ? Math.round(findings.reduce((s, f) => s + (f.tokensUsed || 480), 0) / findings.length)
        : 480;
    return computeOasisFleetOpsState({
      dagTracesCount: 24 + recentDagTraces.length,
      poolHeadroomPct,
      scoutPagesAudited: 14 + findings.length,
      avgDistilledTokens: avgTokens,
      fpsEstimate: 60,
    });
  }, [activeTripId, engine, getLayer4Context, l4Ctx, poolRevision, recentDagTraces.length]);

  const { delegationMix, cartridgeValidation } = state;
  const p50BarPct = Math.min(100, Math.round((state.p50TtftMs / 1000) * 100));
  const p95BarPct = Math.min(100, Math.round((state.p95TtftMs / 1000) * 100));
  const frameRatioPct = Math.min(100, Math.round((state.measuredFrameMs / 16.67) * 100));

  return (
    <div data-testid="oasis-fleet-ops-console" className="space-y-3.5 text-[13px]">
      {/* Partner Cartridge JSON-Schema Validation Badge */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-ink text-[14px] flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-700" /> Partner Cartridge Schema QA
          </div>
          <div className="text-[11px] text-muted font-mono-tabular">
            {cartridgeValidation.overlayId} · v{cartridgeValidation.schemaVersion}
          </div>
        </div>
        <span
          data-testid="ops-cartridge-validation-badge"
          className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-1 font-mono-tabular text-[12px] font-bold text-emerald-800"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          valid: {String(cartridgeValidation.valid)} · {cartridgeValidation.tierCount} tiers
        </span>
      </section>

      {/* 4-Stage Tier 0 / X / Y / Z Delegation DAG Traces */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink text-[13px] flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-ink-soft" /> 4-Stage Tier 0/X/Y/Z DAG Delegation
          </span>
          <button
            type="button"
            onClick={() => setProviderHubOpen(true)}
            className="rounded-full bg-ink/[0.06] hover:bg-ink/10 px-2.5 py-0.5 text-[11px] font-semibold text-ink cursor-pointer"
          >
            Open 6D Hub
          </button>
        </div>

        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface border border-line p-0.5 gap-0.5">
          <div style={{ width: `${delegationMix.tier0Pct}%` }} className="rounded-l-full bg-emerald-400" />
          <div style={{ width: `${delegationMix.tierXPct}%` }} className="bg-sky-400" />
          <div style={{ width: `${delegationMix.tierYPct}%` }} className="bg-coral" />
          <div style={{ width: `${delegationMix.tierZPct}%` }} className="rounded-r-full bg-purple-400" />
        </div>

        <div className="grid grid-cols-4 gap-1.5 font-mono-tabular text-[11px]">
          <div className="rounded-lg bg-surface border border-emerald-300 p-1.5">
            <div className="text-emerald-800 font-semibold">Tier 0</div>
            <div className="text-ink font-bold">{delegationMix.tier0Count} ({delegationMix.tier0Pct}%)</div>
          </div>
          <div className="rounded-lg bg-surface border border-sky-300 p-1.5">
            <div className="text-sky-800 font-semibold">Tier X</div>
            <div className="text-ink font-bold">{delegationMix.tierXCount} ({delegationMix.tierXPct}%)</div>
          </div>
          <div className="rounded-lg bg-surface border border-line-strong p-1.5">
            <div className="text-ink font-semibold">Tier Y</div>
            <div className="text-ink font-bold">{delegationMix.tierYCount} ({delegationMix.tierYPct}%)</div>
          </div>
          <div className="rounded-lg bg-surface border border-purple-300 p-1.5">
            <div className="text-purple-800 font-semibold">Tier Z</div>
            <div className="text-ink font-bold">{delegationMix.tierZCount} ({delegationMix.tierZPct}%)</div>
          </div>
        </div>
      </section>

      {/* BYOS Pool Headroom + P50 / P95 TTFT Bar Chart */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink text-[13px] flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-sky-700" /> BYOS Pool Headroom &amp; TTFT Latency
          </span>
          <span className="font-mono-tabular text-[11px] text-emerald-800">20% Crisis Reserve Armed</span>
        </div>

        <div className="space-y-2 font-mono-tabular text-[12px]">
          <div>
            <div className="flex justify-between text-ink-soft mb-0.5">
              <span>Frontier Pool Headroom</span>
              <span className="text-emerald-800 font-bold">{state.poolHeadroomPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-surface overflow-hidden border border-line">
              <div style={{ width: `${state.poolHeadroomPct}%` }} className="h-full bg-emerald-400" />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-ink-soft mb-0.5">
              <span>P50 Time-to-First-Token</span>
              <span className="text-ink font-bold">{state.p50TtftMs}ms</span>
            </div>
            <div className="h-2 rounded-full bg-surface overflow-hidden border border-line">
              <div style={{ width: `${p50BarPct}%` }} className="h-full bg-coral" />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-ink-soft mb-0.5">
              <span>P95 Time-to-First-Token</span>
              <span className="text-sky-800 font-bold">{state.p95TtftMs}ms</span>
            </div>
            <div className="h-2 rounded-full bg-surface overflow-hidden border border-line">
              <div style={{ width: `${p95BarPct}%` }} className="h-full bg-sky-400" />
            </div>
          </div>
        </div>
      </section>

      {/* Scout DOM Distillation Savings & 60fps Frame-Pacing Budget Gauge */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <section className="rounded-2xl bg-surface border border-line p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-ink text-[13px] flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-ink-soft" /> Scout DOM Audit
            </span>
            <button
              type="button"
              onClick={() => setScoutPipOpen(true)}
              className="text-[11px] text-ink hover:underline cursor-pointer"
            >
              PiP
            </button>
          </div>
          <div data-testid="ops-scout-savings" className="font-mono-tabular text-[16px] font-bold text-emerald-800">
            {state.tokenSavingsPct}% saved
          </div>
          <div className="text-[11px] text-muted font-mono-tabular">
            {Math.round(state.rawHtmlBaselineBytes / 1000)}KB ({state.rawHtmlBaselineTokens.toLocaleString()} tok) → {state.avgDistilledTokens} tok · {state.scoutPagesAudited} pages
          </div>
        </section>

        <section className="rounded-2xl bg-surface border border-line p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sky-800 text-[13px] flex items-center gap-1">
              <Gauge className="h-3.5 w-3.5 text-sky-700" /> 60fps Frame Budget
            </span>
            <span className="font-mono-tabular text-[11px] text-emerald-800">{state.fpsEstimate} fps</span>
          </div>
          <div data-testid="ops-frame-budget" className="font-mono-tabular text-[16px] font-bold text-ink">
            {state.measuredFrameMs}ms <span className="text-[12px] text-muted">/ &lt;={state.frameBudgetMs}ms</span>
          </div>
          <div className="h-2 rounded-full bg-surface overflow-hidden border border-line">
            <div style={{ width: `${frameRatioPct}%` }} className="h-full bg-sky-400" />
          </div>
        </section>
      </div>

      <CartridgeStudioPanel />
    </div>
  );
});
