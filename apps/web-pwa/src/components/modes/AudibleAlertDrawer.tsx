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
  const label = audible.id === 'audible_a' ? 'plan A' : 'plan B';

  return (
    <div
      data-testid={`audible-card-${audible.id}`}
      className={`flex flex-col justify-between rounded-2xl border p-3.5 space-y-3 ${
        isContinuity ? 'bg-surface border-line-strong' : 'bg-ink/[0.05] border-line-strong'
      }`}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            isContinuity ? 'bg-sky-100 text-sky-800 border border-sky-300' : 'bg-coral text-ink'
          }`}>
            {isContinuity ? 'Plan A: keep your day' : 'Plan B: something new'}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-mono-tabular font-semibold border ${
            audible.requiresTier3Gate
              ? 'bg-ink/[0.07] text-ink border-line-strong'
              : 'bg-emerald-100 text-emerald-800 border-emerald-300'
          }`}>
            {audible.requiresTier3Gate
              ? <><Lock className="h-3 w-3 text-ink" /> +${audible.fareDeltaUsd} · Tier 3 Gate</>
              : <><CheckCircle2 className="h-3 w-3 text-emerald-800" /> No extra cost</>}
          </span>
        </div>

        <div>
          <div className="text-[15px] font-bold text-ink leading-snug">{audible.title}</div>
          <div className="text-[12px] text-ink font-medium">{audible.subtitle}</div>
        </div>
        <p className="text-[13px] text-ink-soft leading-relaxed">{audible.rationale}</p>

        <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono-tabular text-ink-soft">
          <span className="rounded-lg bg-sunk border border-line px-2 py-0.5">+{audible.timeSavedOrRecoveredMin}m recovered</span>
          <span className="rounded-lg bg-sunk border border-line px-2 py-0.5">{audible.affectedSegmentCount} segments synced</span>
        </div>

        <div className="space-y-1 pt-0.5">
          <div className="text-[11px] font-semibold text-muted">Messages ready to send</div>
          {audible.commsActions.map((act) => (
            <div key={act} className="rounded-lg bg-surface border border-line px-2.5 py-1 text-[12px] text-ink">• {act}</div>
          ))}
        </div>
      </div>

      <button
        type="button"
        data-testid={`apply-${audible.id}`}
        onClick={() => onApply(audible.id)}
        className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold cursor-pointer ${
          audible.requiresTier3Gate ? 'bg-ink/[0.07] hover:bg-ink/[0.14] text-ink border border-ink/50' : 'btn-primary'
        }`}
      >
        {audible.requiresTier3Gate ? <Lock className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
        {isPendingTier3 ? 'Waiting for your approval…' : audible.requiresTier3Gate ? `Review ${label}` : `Use ${label}`}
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
      aria-label="Something changed: your options"
      data-testid="audible-alert-drawer"
      className="fixed inset-x-0 bottom-0 z-35 mx-auto flex max-h-[84vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-t-[24px] bg-surface backdrop-blur-2xl border border-rose-300 shadow-panel text-[13px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-rose-50 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-[12px] font-bold text-white">
            <AlertOctagon className="h-3.5 w-3.5" /> {activeDisruption.delayMinutes} min change
          </span>
          <h2 className="truncate text-[15px] font-bold text-ink">{activeDisruption.headline}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-testid="compare-audibles-btn" onClick={handleCompareAudibles}
            className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 hover:bg-sky-200 border border-sky-300 px-3 py-1 text-[12px] font-semibold text-sky-800 cursor-pointer"
          ><ArrowLeftRight className="h-3.5 w-3.5" /> Compare both plans</button>
          <button type="button" aria-label="Close Audible Alert Drawer" onClick={() => setAudibleDrawerOpen(false)}
            className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer"
          ><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
        <div className="rounded-2xl bg-surface border border-line p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-rose-800">
              What this affects ({activeDisruption.rippleChain.length})
            </span>
            {activeDisruption.graphIssues.length > 0 && (
              <span className="rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-[11px] font-mono-tabular text-rose-800">
                {activeDisruption.graphIssues.length} clashes
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {activeDisruption.rippleChain.map((step, idx) => (
              <div key={`${step.segmentId}-${idx}`} className="rounded-xl bg-surface border border-line p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono-tabular">
                  <span className=" font-bold text-rose-800">{step.impact.replace(/_/g, ' ')}</span>
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800">+{step.deltaMinutes}m</span>
                </div>
                <div className="font-semibold text-ink text-[13px] truncate flex items-center gap-1">
                  {idx > 0 && <ArrowRight className="h-3 w-3 text-ink-soft shrink-0" />}
                  <span className="truncate">{step.title}</span>
                </div>
                <div className="text-[12px] text-muted leading-snug">{step.detail}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <AudibleOptionCard audible={activeDisruption.audibleA} isPendingTier3={pendingTier3Audible?.id === 'audible_a'} onApply={(id) => applyAudibleOption(id)} />
          <AudibleOptionCard audible={activeDisruption.audibleB} isPendingTier3={pendingTier3Audible?.id === 'audible_b'} onApply={(id) => applyAudibleOption(id)} />
        </div>

        {claim && (
          <div data-testid="statutory-claim-banner" className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-emerald-50 border border-emerald-300 px-4 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-emerald-800 shrink-0" />
              <div className="min-w-0">
                <span className="font-bold text-emerald-800">{claim.regime} claim ready: you may be owed {claim.estimatedAmountLabel}</span>
                <span className="ml-2 text-[12px] text-ink-soft">{claim.summary}</span>
              </div>
            </div>
            <button type="button" data-testid="open-statutory-claim-comms" onClick={() => setCommsDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-3 py-1 text-[12px] font-bold text-ink cursor-pointer shrink-0"
            ><FileText className="h-3.5 w-3.5" /> Review the claim</button>
          </div>
        )}
      </div>
    </div>
  );
});
