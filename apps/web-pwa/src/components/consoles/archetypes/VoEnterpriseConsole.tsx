import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, Database, MailPlus, RefreshCw, TrendingUp } from 'lucide-react';
import { computeVoEnterpriseYieldState } from '@oasis/shared';
import { useLayer5Store } from '../../../state/useLayer5Store';
import { useSpatialStore } from '../../../state/useSpatialStore';
import { CartridgeStudioPanel } from '../../marketplace/CartridgeStudioPanel';

export const VoEnterpriseConsole = React.memo(function VoEnterpriseConsole() {
  const items = useSpatialStore((s) => s.items);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);
  const setToast = useSpatialStore((s) => s.setToast);

  const stageTemplateComm = useLayer5Store((s) => s.stageTemplateComm);
  const setCommsDrawerOpen = useLayer5Store((s) => s.setCommsDrawerOpen);

  const [stagedCount, setStagedCount] = useState(0);

  const state = useMemo(() => computeVoEnterpriseYieldState(items), [items]);

  const handleStageWhiteGloveOutreach = () => {
    stageTemplateComm('mvc_continuity');
    setStagedCount((n) => n + state.outreachDrafts.length);
    setToast(
      `Staged ${state.outreachDrafts.length} White-Glove Owner Retention Drafts (Tier 2 Approval Queue)`,
    );
  };

  return (
    <div data-testid="vo-enterprise-console" className="space-y-3.5 text-[13px]">
      {/* Live MVC_ABOUND_CARTRIDGE Rule Preview & Three-Ring Yield Mix */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-ink text-[14px] flex items-center gap-1.5">
            <Database className="h-4 w-4 text-ink-soft" /> Live Cartridge &amp; Three-Ring Mix
          </span>
          <span
            data-testid="voe-cartridge-rule-badge"
            className="rounded-full bg-ink/[0.07] border border-line-strong px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-ink"
          >
            {state.cartridgeSummary.tierCount} tiers · {state.cartridgeSummary.duesBaselineLabel}
          </span>
        </div>

        <div className="text-[12px] text-muted font-mono-tabular">
          {state.cartridgeSummary.overlayId} · Effective {state.cartridgeSummary.effectiveYear}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-ink-soft font-medium flex items-center gap-1">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-700" /> Three-Ring Point-vs.-Cash Utilization
            </span>
            <span className="font-mono-tabular text-muted">
              R1 {state.ring1PointsPct}% · R2 {state.ring2BridgePct}% · R3 {state.ring3CashPct}%
            </span>
          </div>
          <div
            data-testid="voe-three-ring-bar"
            className="flex h-3 w-full overflow-hidden rounded-full bg-surface border border-line p-0.5 gap-0.5"
          >
            <div style={{ width: `${Math.max(8, state.ring1PointsPct)}%` }} className="rounded-l-full bg-coral" title="Ring 1 Club Villas" />
            <div style={{ width: `${Math.max(8, state.ring2BridgePct)}%` }} className="bg-sky-400" title="Ring 2 Sister Hotel Bridge" />
            <div style={{ width: `${Math.max(8, state.ring3CashPct)}%` }} className="rounded-r-full bg-line-strong" title="Ring 3 Open Cash Market" />
          </div>
        </div>
      </section>

      {/* Owner Cohort Cliff Table */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink text-[13px]">
            Owner Retention &amp; Expiration Cliff Cohorts
          </span>
          <span className="text-[11px] font-mono-tabular text-muted">{state.cohorts.length} active cohorts</span>
        </div>

        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="bg-surface text-muted border-b border-line font-mono-tabular text-[11px]">
              <tr>
                <th className="px-2.5 py-1.5">Cohort Cliff</th>
                <th className="px-2 py-1.5 text-right">Owners</th>
                <th className="px-2.5 py-1.5 text-right">Expiring · Dues Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {state.cohorts.map((coh) => (
                <tr key={coh.cohortId} className="hover:bg-sunk">
                  <td className="px-2.5 py-2">
                    <div className="font-semibold text-ink">{coh.cohortLabel}</div>
                    <div className="text-[11px] text-muted line-clamp-1">{coh.recommendedAction}</div>
                  </td>
                  <td className="px-2 py-2 text-right font-mono-tabular text-ink font-semibold">
                    {coh.ownerCount}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono-tabular">
                    <div className="text-ink font-semibold">{coh.expiringPoints.toLocaleString()} pts</div>
                    <div className="text-[11px] text-rose-800">${coh.duesAtRiskUsd.toLocaleString()} risk</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 61-Day Cancellation-Churn Villa Re-Fill Matches */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-emerald-800 text-[13px] flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 text-emerald-700" /> 61-Day Cancellation-Churn Villa Fill
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-emerald-800">
            <RefreshCw className="h-3 w-3" /> &lt;=61d backfill
          </span>
        </div>
        <div className="space-y-1.5">
          {state.churnVillaMatches.slice(0, 3).map((match) => (
            <button
              key={match.itemId}
              type="button"
              onClick={() => setFocusedItem(match.itemId, 3)}
              className="w-full flex items-center justify-between gap-2 rounded-xl bg-surface hover:bg-sunk border border-line px-3 py-1.5 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-ink text-[13px]">{match.title}</div>
                <div className="text-[11px] text-muted">{match.location} · {match.churnWindowDays}d window</div>
              </div>
              <span className="font-mono-tabular text-[12px] font-bold text-ink shrink-0">
                {match.sunThuPtsPerNight.toLocaleString()} pts/nt
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Stage White-Glove Outreach (Tier 2) */}
      <section className="rounded-2xl bg-surface border border-line-strong p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[12px] text-ink font-medium">
            Empathetic Retention Outreach ({state.outreachDrafts.length} cohorts · Autonomy Tier 2)
          </div>
          {stagedCount > 0 && (
            <button
              type="button"
              onClick={() => setCommsDrawerOpen(true)}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 cursor-pointer"
            >
              <CheckCircle2 className="h-3 w-3" /> {stagedCount} Staged · View Queue
            </button>
          )}
        </div>
        <button
          type="button"
          data-testid="voe-stage-outreach-btn"
          onClick={handleStageWhiteGloveOutreach}
          className="btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] cursor-pointer"
        >
          <MailPlus className="h-3.5 w-3.5" /> Stage White-Glove Outreach (Tier 2)
        </button>
      </section>

      <CartridgeStudioPanel />
    </div>
  );
});
