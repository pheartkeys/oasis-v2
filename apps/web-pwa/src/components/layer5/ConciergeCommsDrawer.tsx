import React, { useMemo, useState } from 'react';
import {
  CheckCircle2, Lock, Mail, MessageSquare, PhoneCall, PhoneForwarded, RefreshCw, ShieldAlert, X,
} from 'lucide-react';
import { buildTelecomConsentPreamble, type CommEntryStatus } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const CALLER_JURS = ['CA', 'TX', 'UK', 'EU'] as const;
const CALLEE_JURS = ['HI', 'IL', 'JP'] as const;

const HOLD_SCENARIOS = [
  { id: 'airline_irops_hold', label: 'Airline IROPS Hold' },
  { id: 'trattoria_booking', label: 'Off-API Trattoria' },
  { id: 'roll_in_shower_check', label: 'Roll-In Shower Check' },
  { id: 'cabin_pet_quota_check', label: 'Cabin Pet Quota' },
] as const;

const TEMPLATE_ACTIONS = [
  { id: 'mvc_continuity', label: 'MVC Room-Continuity Email' },
  { id: 'allergy_brief', label: 'Severe Allergy Chef Brief + 5-Lang Card' },
  { id: 'eu261_claim', label: 'EU261/UK261 Claim Draft' },
  { id: 'sms_driver', label: 'SMS Driver ETA' },
  { id: 'tier3_paid_change', label: 'Test Tier 3 Paid Reissue ($240)' },
] as const;

const STATUS_CLASS: Record<CommEntryStatus, string> = {
  queued: 'bg-ink/[0.06] text-ink-soft',
  consent_preamble: 'bg-sky-100 text-sky-800',
  hold_queue_waiting: 'bg-ink/[0.07] text-ink border border-line-strong',
  human_agent_connected: 'bg-emerald-100 text-emerald-800 border border-emerald-300',
  warm_transfer_active: 'bg-emerald-100 text-emerald-800 border border-emerald-500',
  staged_tier2_1tap: 'bg-sky-100 text-sky-800 border border-sky-300',
  blocked_tier3_gate: 'bg-rose-100 text-rose-800 border border-rose-300',
  sent: 'bg-emerald-100 text-emerald-800',
  completed: 'bg-emerald-100 text-emerald-800',
};

export const ConciergeCommsDrawer = React.memo(function ConciergeCommsDrawer() {
  const open = useLayer5Store((s) => s.commsDrawerOpen);
  const setCommsDrawerOpen = useLayer5Store((s) => s.setCommsDrawerOpen);
  const getContext = useLayer5Store((s) => s.getContext);
  const startSandboxHoldCall = useLayer5Store((s) => s.startSandboxHoldCall);
  const simulateAgentAnswered = useLayer5Store((s) => s.simulateAgentAnswered);
  const takeOverSandboxCall = useLayer5Store((s) => s.takeOverSandboxCall);
  const syncSubTriggerComms = useLayer5Store((s) => s.syncSubTriggerComms);
  const stageTemplateComm = useLayer5Store((s) => s.stageTemplateComm);
  const approveTier2Comm = useLayer5Store((s) => s.approveTier2Comm);
  const approveTier3CommWithToken = useLayer5Store((s) => s.approveTier3CommWithToken);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const ctx = useLayer5Store((s) => s.contexts[activeTripId]) ?? getContext(activeTripId);

  const [callerJur, setCallerJur] = useState<(typeof CALLER_JURS)[number]>('CA');
  const [calleeJur, setCalleeJur] = useState<(typeof CALLEE_JURS)[number]>('HI');
  const [tier3ConfirmedById, setTier3ConfirmedById] = useState<Record<string, boolean>>({});

  const activeUser = useTripRegistryStore.getState().getActiveUser();
  const activeHold = useMemo(
    () => ctx.commsLogs.find((e) => e.id === ctx.activeHoldCallId) ?? ctx.commsLogs.find((e) => e.channel === 'voice'),
    [ctx.activeHoldCallId, ctx.commsLogs],
  );

  const previewPreamble = useMemo(
    () => activeHold?.consentPreamble ?? buildTelecomConsentPreamble({
      callerJurisdiction: callerJur,
      calleeJurisdiction: calleeJur,
      travelerName: activeUser.name,
      vendorName: 'Vendor Reservations Desk',
    }),
    [activeHold, activeUser.name, calleeJur, callerJur],
  );

  if (!open) return null;

  const sortedLogs = [...ctx.commsLogs].reverse();

  const handleAuthorizeTier3 = (entryId: string) => {
    if (!tier3ConfirmedById[entryId]) return;
    const token = `tier3_approved_${Date.now()}`;
    approveTier3CommWithToken(entryId, token);
    setTier3ConfirmedById((prev) => ({ ...prev, [entryId]: false }));
  };

  return (
    <aside
      role="dialog"
      aria-label="Tier 1 to 3 Concierge Comms Drawer"
      data-testid="concierge-comms-drawer"
      data-scroll-isolated="true"
      className="fixed top-(--hud-top) right-3 bottom-4 z-40 w-full max-w-[475px] flex flex-col overflow-hidden rounded-[22px] bg-surface backdrop-blur-2xl border border-line shadow-panel text-[13px] text-ink"
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-ink-soft" />
          <span className="font-semibold text-[14px]">@concierge Comms (Tier 1–3)</span>
        </div>
        <button type="button" aria-label="Close concierge comms drawer" onClick={() => setCommsDrawerOpen(false)}
          className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto oasis-scroll p-4 space-y-4">
        <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-ink">Hold-Queue PSTN/SIP Voice Sandbox</span>
            <div className="flex items-center gap-1.5 text-[12px]">
              <label className="flex items-center gap-1">
                <span className="text-muted">Caller</span>
                <select value={callerJur} onChange={(e) => setCallerJur(e.target.value as (typeof CALLER_JURS)[number])} className="bg-surface rounded px-1.5 py-0.5 border border-line">
                  {CALLER_JURS.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1">
                <span className="text-muted">Callee</span>
                <select value={calleeJur} onChange={(e) => setCalleeJur(e.target.value as (typeof CALLEE_JURS)[number])} className="bg-surface rounded px-1.5 py-0.5 border border-line">
                  {CALLEE_JURS.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {HOLD_SCENARIOS.map((sc) => (
              <button key={sc.id} type="button" onClick={() => startSandboxHoldCall(sc.id, callerJur, calleeJur)}
                className="rounded-xl bg-sunk hover:bg-ink/10 border border-line hover:border-line-strong px-2.5 py-1.5 text-left text-[12px] font-medium cursor-pointer"
              >
                {sc.label}
              </button>
            ))}
          </div>

          <div className="rounded-xl bg-surface border border-line-strong p-2.5 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-ink">Automated-Caller &amp; Recording Consent Preamble</span>
              <span className={`rounded-full px-2 py-0.5 font-semibold ${previewPreamble.twoPartyConsentRequired ? 'bg-ink/[0.07] text-ink' : 'bg-ink/[0.06] text-ink-soft'}`}>
                {previewPreamble.twoPartyConsentRequired ? 'Two-Party Consent Required' : 'Standard Disclosure'}
              </span>
            </div>
            <p className="text-[12px] text-ink-soft leading-relaxed">{previewPreamble.fullOpeningScript}</p>
          </div>

          {activeHold && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sunk border border-line px-3 py-2">
              <div className="min-w-0">
                <div className="font-semibold text-ink truncate">{activeHold.recipientName}</div>
                <div className="text-[12px] text-muted">{activeHold.alertMessage ?? activeHold.subject}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeHold.status === 'hold_queue_waiting' && (
                  <button type="button" onClick={() => simulateAgentAnswered(activeHold.id)}
                    className="btn-glass rounded-full px-3 py-1 text-[12px] cursor-pointer"
                  >
                    Simulate Live Human Agent Answered
                  </button>
                )}
                {activeHold.status === 'human_agent_connected' && (
                  <button type="button" onClick={() => takeOverSandboxCall(activeHold.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-400 hover:bg-emerald-300 text-ink font-bold px-3.5 py-1 text-[12px] animate-pulse shadow-lift cursor-pointer"
                  >
                    <PhoneForwarded className="h-3.5 w-3.5" /> Take Over Call
                  </button>
                )}
                {activeHold.status === 'warm_transfer_active' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Warm Transfer Live
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-ink">subTriggers[] Auto-Queue &amp; Templates</span>
            <button type="button" onClick={() => syncSubTriggerComms()}
              className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line-strong px-2.5 py-1 text-[12px] font-semibold cursor-pointer"
            >
              <RefreshCw className="h-3 w-3 text-ink-soft" /> Sync subTriggers[] Queue
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_ACTIONS.map((t) => (
              <button key={t.id} type="button" onClick={() => stageTemplateComm(t.id)}
                className={`rounded-full px-2.5 py-1 text-[12px] font-medium border cursor-pointer ${t.id === 'tier3_paid_change' ? 'bg-rose-100 border-rose-300 text-rose-800 hover:bg-rose-100' : 'bg-sunk border-line text-ink hover:bg-ink/[0.06]'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <div className="text-[12px] font-semibold text-ink-soft">Tier 1 / 2 / 3 Comms Log ({sortedLogs.length})</div>
          {sortedLogs.length === 0 ? (
            <div className="rounded-xl bg-surface border border-line p-3 text-[12px] text-muted">
              No outbound comms staged yet. Launch a sandbox hold call or stage a template above.
            </div>
          ) : sortedLogs.map((entry) => {
            const ChannelIcon = entry.channel === 'voice' ? PhoneCall : entry.channel === 'sms_whatsapp' ? MessageSquare : Mail;
            const confirmed = Boolean(tier3ConfirmedById[entry.id]);
            return (
              <article key={entry.id} className="rounded-2xl bg-surface border border-line p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] px-2 py-0.5 font-semibold text-ink">
                      <ChannelIcon className="h-3 w-3 text-ink-soft" /> {entry.channel}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 font-bold ${entry.autonomyTier === 3 ? 'bg-rose-100 text-rose-800' : entry.autonomyTier === 2 ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      Tier {entry.autonomyTier}
                    </span>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 font-mono-tabular font-semibold ${STATUS_CLASS[entry.status]}`}>
                    {entry.status}
                  </span>
                </div>
                <div>
                  <div className="font-semibold text-ink">{entry.subject}</div>
                  <div className="text-[12px] text-muted">To: {entry.recipientName}</div>
                  <p className="text-[12px] text-ink-soft mt-1 line-clamp-2">{entry.body}</p>
                </div>
                {entry.multilingualCard && (
                  <div className="flex flex-wrap gap-1 text-[11px] font-mono-tabular">
                    {Object.keys(entry.multilingualCard.languages).map((lang) => (
                      <span key={lang} className="rounded bg-ink/[0.07] border border-line-strong px-1.5 py-0.5 text-ink">{lang}</span>
                    ))}
                  </div>
                )}
                {entry.status === 'staged_tier2_1tap' && (
                  <button type="button" onClick={() => approveTier2Comm(entry.id)}
                    className="btn-glass rounded-full px-3 py-1 text-[12px] cursor-pointer"
                  >
                    Send (Tier 2)
                  </button>
                )}
                {entry.status === 'blocked_tier3_gate' && (
                  <div className="rounded-xl bg-rose-50 border border-rose-300 p-2.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-rose-800">
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-700" /> Hard Tier 3 Human Gate
                      {entry.financialCommitmentUsd ? ` · $${entry.financialCommitmentUsd}` : ''}
                      {entry.cancelsPnr ? ' · Cancels PNR' : ''}
                    </div>
                    <label className="flex items-center gap-2 text-[12px] text-ink cursor-pointer">
                      <input type="checkbox" checked={confirmed}
                        onChange={(e) => setTier3ConfirmedById((prev) => ({ ...prev, [entry.id]: e.target.checked }))}
                        className="accent-coral h-3.5 w-3.5"
                      />
                      I explicitly authorize this financial/PNR commitment
                    </label>
                    <button type="button" disabled={!confirmed} onClick={() => handleAuthorizeTier3(entry.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold ${confirmed ? 'bg-on hover:bg-on text-on-ink cursor-pointer' : 'bg-ink/[0.06] text-muted cursor-not-allowed'}`}
                    >
                      <Lock className="h-3 w-3" /> Authorize &amp; Send (Tier 3)
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      </div>
    </aside>
  );
});
