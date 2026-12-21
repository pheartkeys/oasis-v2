import React from 'react';
import {
  AlertOctagon, ArrowLeftRight, ArrowRight, CheckCircle2, FileText, Lock, ShieldCheck, Sparkles, X,
} from 'lucide-react';
import type { PreSolvedAudible } from '@oasis/shared';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';

function AudibleOptionCard({
  audible,
  isPendingTier3,
  onApply,
}: {
  audible: PreSolvedAudible;
  isPendingTier3: boolean;
  onApply: (id: 'audible_a' | 'audible_b') => void;
}) {
  const isContinuity = audible.trackKind === 'continuity';
  const label = audible.id === 'audible_a' ? 'Audible A' : 'Audible B';

  return (
    <div
      data-testid={`audible-card-${audible.id}`}
      className={`flex flex-col justify-between rounded-2xl border p-3.5 space-y-3 ${
        isContinuity ? 'bg-[#090A0F]/90 border-white/15' : 'bg-amber-500/[0.08] border-amber-400/40'
      }`}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wider ${
            isContinuity ? 'bg-sky-400/20 text-sky-200 border border-sky-400/40' : 'bg-amber-400 text-[#090A0F]'
          }`}>
            {isContinuity ? 'AUDIBLE A · CONTINUITY TRACK' : 'AUDIBLE B · GOAL-ALIGNED PIVOT'}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-mono-tabular font-semibold border ${
            audible.requiresTier3Gate
              ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
              : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
          }`}>
            {audible.requiresTier3Gate
              ? <><Lock className="h-3 w-3 text-amber-300" /> +${audible.fareDeltaUsd} · Tier 3 Gate</>
              : <><CheckCircle2 className="h-3 w-3 text-emerald-300" /> $0 Fare Delta · Auto-Ready</>}
          </span>
        </div>

        <div>
          <div className="text-[14px] font-bold text-white leading-snug">{audible.title}</div>
          <div className="text-[11px] text-amber-200/90 font-medium">{audible.subtitle}</div>
        </div>
        <p className="text-[11.5px] text-zinc-300 leading-relaxed">{audible.rationale}</p>

        <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono-tabular text-zinc-300">
          <span className="rounded-lg bg-white/[0.06] border border-white/10 px-2 py-0.5">+{audible.timeSavedOrRecoveredMin}m recovered</span>
          <span className="rounded-lg bg-white/[0.06] border border-white/10 px-2 py-0.5">{audible.affectedSegmentCount} segments synced</span>
        </div>

        <div className="space-y-1 pt-0.5">
          <div className="text-[10px] uppercase tracking-wider font-semibold text-zinc-400">Staged Concierge Comms</div>
          {audible.commsActions.map((act) => (
            <div key={act} className="rounded-lg bg-black/50 border border-white/10 px-2.5 py-1 text-[10.5px] text-zinc-200">• {act}</div>
          ))}
        </div>
      </div>

      <button
        type="button"
        data-testid={`apply-${audible.id}`}
        onClick={() => onApply(audible.id)}
        className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold cursor-pointer ${
          audible.requiresTier3Gate ? 'bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/50' : 'oasis-amber-btn'
        }`}
      >
        {audible.requiresTier3Gate ? <Lock className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
        {isPendingTier3 ? 'Awaiting Tier 3 Escrow Approval…' : audible.requiresTier3Gate ? `Apply ${label} (Tier 3 Gate)` : `Apply ${label}`}
      </button>
    </div>
  );
}

export const AudibleAlertDrawer = React.memo(function AudibleAlertDrawer() {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const openCompareOverlay = useSpatialStore((s) => s.openCompareOverlay);
  const items = useSpatialStore((s) => s.items);

  const audibleDrawerOpen = useLayer5Store((s) => s.audibleDrawerOpen);
  const activeDisruption = useLayer5Store((s) => s.contexts[activeTripId]?.activeDisruption ?? null);
  const pendingTier3Audible = useLayer5Store((s) => s.contexts[activeTripId]?.pendingTier3Audible ?? null);
  const setAudibleDrawerOpen = useLayer5Store((s) => s.setAudibleDrawerOpen);
  const setCommsDrawerOpen = useLayer5Store((s) => s.setCommsDrawerOpen);
  const openAudibleCompareMatrix = useLayer5Store((s) => s.openAudibleCompareMatrix);
  const applyAudibleOption = useLayer5Store((s) => s.applyAudibleOption);

  if (!audibleDrawerOpen || !activeDisruption) return null;

  const claim = activeDisruption.autoStagedStatutoryClaim;

  const handleCompareAudibles = () => {
    openAudibleCompareMatrix();
    const repId = activeDisruption.audibleB.replacementItem?.id;
    const primaryId = activeDisruption.criticalAlertPill.itemId ?? items[0]?.id;
    const fallbackId = items.find((i) => i.id !== primaryId)?.id;
    const pair = [primaryId, repId && repId !== primaryId ? repId : fallbackId].filter((x): x is string => Boolean(x));
    if (pair.length >= 2) openCompareOverlay(pair);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Crisis Triage Pre-Solved Disruption Audibles"
      data-testid="audible-alert-drawer"
      className="fixed inset-x-0 bottom-0 z-35 mx-auto flex max-h-[84vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-t-[24px] bg-[#12141C]/95 backdrop-blur-2xl border border-rose-400/40 shadow-[0_-24px_64px_rgba(0,0,0,0.82)] text-[12px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 bg-rose-950/45 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-2.5 py-0.5 text-[10.5px] font-bold text-white">
            <AlertOctagon className="h-3.5 w-3.5" /> CRISIS TRIAGE · +{activeDisruption.delayMinutes}m
          </span>
          <h2 className="truncate text-[14.5px] font-bold text-white">{activeDisruption.headline}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-testid="compare-audibles-btn" onClick={handleCompareAudibles}
            className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/20 hover:bg-sky-400/30 border border-sky-400/45 px-3 py-1 text-[11px] font-semibold text-sky-200 cursor-pointer"
          ><ArrowLeftRight className="h-3.5 w-3.5" /> Compare Audible A vs. B</button>
          <button type="button" aria-label="Close Audible Alert Drawer" onClick={() => setAudibleDrawerOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          ><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
        <div className="rounded-2xl bg-[#090A0F]/85 border border-white/12 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10.5px] uppercase tracking-wider font-semibold text-rose-300">
              Downstream tripGraph Ripple Chain ({activeDisruption.rippleChain.length} Segments)
            </span>
            {activeDisruption.graphIssues.length > 0 && (
              <span className="rounded-full bg-rose-500/20 border border-rose-400/35 px-2.5 py-0.5 text-[10px] font-mono-tabular text-rose-200">
                {activeDisruption.graphIssues.length} schedule collision(s) flagged
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {activeDisruption.rippleChain.map((step, idx) => (
              <div key={`${step.segmentId}-${idx}`} className="rounded-xl bg-[#12141C]/90 border border-white/12 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono-tabular">
                  <span className="uppercase font-bold text-rose-300">{step.impact.replace(/_/g, ' ')}</span>
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-200">+{step.deltaMinutes}m</span>
                </div>
                <div className="font-semibold text-white text-[12px] truncate flex items-center gap-1">
                  {idx > 0 && <ArrowRight className="h-3 w-3 text-amber-400 shrink-0" />}
                  <span className="truncate">{step.title}</span>
                </div>
                <div className="text-[10.5px] text-zinc-400 leading-snug">{step.detail}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <AudibleOptionCard audible={activeDisruption.audibleA} isPendingTier3={pendingTier3Audible?.id === 'audible_a'} onApply={(id) => applyAudibleOption(id)} />
          <AudibleOptionCard audible={activeDisruption.audibleB} isPendingTier3={pendingTier3Audible?.id === 'audible_b'} onApply={(id) => applyAudibleOption(id)} />
        </div>

        {claim && (
          <div data-testid="statutory-claim-banner" className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 px-4 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0" />
              <div className="min-w-0">
                <span className="font-bold text-emerald-200">{claim.regime} Statutory Claim Auto-Staged ({claim.estimatedAmountLabel})</span>
                <span className="ml-2 text-[11px] text-zinc-300">{claim.summary}</span>
              </div>
            </div>
            <button type="button" data-testid="open-statutory-claim-comms" onClick={() => setCommsDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-bold text-[#090A0F] cursor-pointer shrink-0"
            ><FileText className="h-3.5 w-3.5" /> Review Claim in Concierge Comms</button>
          </div>
        )}
      </div>
    </div>
  );
});
