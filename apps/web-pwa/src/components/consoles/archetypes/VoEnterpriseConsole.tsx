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
    <div data-testid="vo-enterprise-console" className="space-y-3.5 text-[11.5px]">
      {/* Live MVC_ABOUND_CARTRIDGE Rule Preview & Three-Ring Yield Mix */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-white text-[12.5px] flex items-center gap-1.5">
            <Database className="h-4 w-4 text-amber-400" /> Live Cartridge &amp; Three-Ring Mix
          </span>
          <span
            data-testid="voe-cartridge-rule-badge"
            className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-amber-200"
          >
            {state.cartridgeSummary.tierCount} tiers · {state.cartridgeSummary.duesBaselineLabel}
          </span>
        </div>

        <div className="text-[10.5px] text-zinc-400 font-mono-tabular">
          {state.cartridgeSummary.overlayId} · Effective {state.cartridgeSummary.effectiveYear}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="text-zinc-300 font-medium flex items-center gap-1">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" /> Three-Ring Point-vs.-Cash Utilization
            </span>
            <span className="font-mono-tabular text-zinc-400">
              R1 {state.ring1PointsPct}% · R2 {state.ring2BridgePct}% · R3 {state.ring3CashPct}%
            </span>
          </div>
          <div
            data-testid="voe-three-ring-bar"
            className="flex h-3 w-full overflow-hidden rounded-full bg-[#090A0F] border border-white/12 p-0.5 gap-0.5"
          >
            <div style={{ width: `${Math.max(8, state.ring1PointsPct)}%` }} className="rounded-l-full bg-amber-400" title="Ring 1 Club Villas" />
            <div style={{ width: `${Math.max(8, state.ring2BridgePct)}%` }} className="bg-sky-400" title="Ring 2 Sister Hotel Bridge" />
            <div style={{ width: `${Math.max(8, state.ring3CashPct)}%` }} className="rounded-r-full bg-zinc-400" title="Ring 3 Open Cash Market" />
          </div>
        </div>
      </section>

      {/* Owner Cohort Cliff Table */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-white text-[12px]">
            Owner Retention &amp; Expiration Cliff Cohorts
          </span>
          <span className="text-[10px] font-mono-tabular text-zinc-400">{state.cohorts.length} active cohorts</span>
        </div>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#090A0F]/85">
          <table className="w-full text-left border-collapse text-[10.5px]">
            <thead className="bg-[#12141C] text-zinc-400 border-b border-white/12 font-mono-tabular text-[9.5px]">
              <tr>
                <th className="px-2.5 py-1.5">Cohort Cliff</th>
                <th className="px-2 py-1.5 text-right">Owners</th>
                <th className="px-2.5 py-1.5 text-right">Expiring · Dues Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {state.cohorts.map((coh) => (
                <tr key={coh.cohortId} className="hover:bg-white/[0.03]">
                  <td className="px-2.5 py-2">
                    <div className="font-semibold text-white">{coh.cohortLabel}</div>
                    <div className="text-[9.5px] text-zinc-400 line-clamp-1">{coh.recommendedAction}</div>
                  </td>
                  <td className="px-2 py-2 text-right font-mono-tabular text-amber-200 font-semibold">
                    {coh.ownerCount}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono-tabular">
                    <div className="text-white font-semibold">{coh.expiringPoints.toLocaleString()} pts</div>
                    <div className="text-[9.5px] text-rose-300">${coh.duesAtRiskUsd.toLocaleString()} risk</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 61-Day Cancellation-Churn Villa Re-Fill Matches */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-emerald-200 text-[12px] flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 text-emerald-400" /> 61-Day Cancellation-Churn Villa Fill
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-emerald-300">
            <RefreshCw className="h-3 w-3" /> &lt;=61d backfill
          </span>
        </div>
        <div className="space-y-1.5">
          {state.churnVillaMatches.slice(0, 3).map((match) => (
            <button
              key={match.itemId}
              type="button"
              onClick={() => setFocusedItem(match.itemId, 3)}
              className="w-full flex items-center justify-between gap-2 rounded-xl bg-[#090A0F]/85 hover:bg-white/[0.06] border border-white/12 px-3 py-1.5 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-white text-[11.5px]">{match.title}</div>
                <div className="text-[10px] text-zinc-400">{match.location} · {match.churnWindowDays}d window</div>
              </div>
              <span className="font-mono-tabular text-[10.5px] font-bold text-amber-300 shrink-0">
                {match.sunThuPtsPerNight.toLocaleString()} pts/nt
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Stage White-Glove Outreach (Tier 2) */}
      <section className="rounded-2xl bg-black/45 border border-amber-400/30 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-zinc-200 font-medium">
            Empathetic Retention Outreach ({state.outreachDrafts.length} cohorts · Autonomy Tier 2)
          </div>
          {stagedCount > 0 && (
            <button
              type="button"
              onClick={() => setCommsDrawerOpen(true)}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200 cursor-pointer"
            >
              <CheckCircle2 className="h-3 w-3" /> {stagedCount} Staged · View Queue
            </button>
          )}
        </div>
        <button
          type="button"
          data-testid="voe-stage-outreach-btn"
          onClick={handleStageWhiteGloveOutreach}
          className="oasis-amber-btn w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11.5px] cursor-pointer"
        >
          <MailPlus className="h-3.5 w-3.5" /> Stage White-Glove Outreach (Tier 2)
        </button>
      </section>

      <CartridgeStudioPanel />
    </div>
  );
});
