import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Mail,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { buildForwardingWebhookAddress } from '@oasis/shared';
import { useLayer5Store } from '../../state/useLayer5Store';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

type SyncTab = 'email' | 'calendar' | 'telecom';

export const DigitalLifeSyncModal = React.memo(function DigitalLifeSyncModal() {
  const open = useLayer9Store((s) => s.digitalLifeModalOpen);
  const inboxAccounts = useLayer9Store((s) => s.inboxAccounts);
  const calendarAccounts = useLayer9Store((s) => s.calendarAccounts);
  const ingestedConfirmations = useLayer9Store((s) => s.ingestedConfirmations);
  const calendarBusyWindows = useLayer9Store((s) => s.calendarBusyWindows);
  const calendarPushHistory = useLayer9Store((s) => s.calendarPushHistory);
  const telecomLiveStatus = useLayer9Store((s) => s.telecomLiveStatus);
  const setOpen = useLayer9Store((s) => s.setDigitalLifeModalOpen);
  const syncDigitalLifeFromDesktop = useLayer9Store((s) => s.syncDigitalLifeFromDesktop);
  const runInboxSync = useLayer9Store((s) => s.runInboxSync);
  const toggleCalendarTwoWay = useLayer9Store((s) => s.toggleCalendarTwoWay);
  const runCalendarSync = useLayer9Store((s) => s.runCalendarSync);
  const pushLatestAudibleToCalendar = useLayer9Store((s) => s.pushLatestAudibleToCalendar);
  const activeTripId = useSpatialStore((s) => s.activeTripId);

  const [tab, setTab] = useState<SyncTab>('email');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void syncDigitalLifeFromDesktop();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, syncDigitalLifeFromDesktop, setOpen]);

  if (!open) return null;

  const forwardingAddr = buildForwardingWebhookAddress(activeTripId);

  const handleInboxSync = async () => {
    setBusy(true);
    try { await runInboxSync(); } finally { setBusy(false); }
  };

  const handleCalendarPull = async () => {
    setBusy(true);
    try { await runCalendarSync(); } finally { setBusy(false); }
  };

  const handleCalendarPush = async () => {
    setBusy(true);
    try { await pushLatestAudibleToCalendar(); } finally { setBusy(false); }
  };

  return (
    <div
      data-testid="digital-life-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Digital Life Sync"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
    >
      <div className="oasis-glass w-[min(96vw,680px)] max-h-[84vh] flex flex-col rounded-[22px] border border-line-strong shadow-panel overflow-hidden text-[13px]">
        <header className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold text-ink">Digital Life Sync</h2>
            <p className="text-[12px] text-muted">
              Tier X sandboxed inbound email, two-way calendars, and live telecom readiness (zero secret exposure).
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Digital Life Sync modal"
            onClick={() => setOpen(false)}
            className="rounded-full bg-ink/[0.06] hover:bg-ink/10 p-1.5 text-ink cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Tabs */}
        <div className="px-5 pt-3 flex items-center gap-1.5 border-b border-line pb-2.5">
          {[
            { id: 'email' as const, label: 'Inbound Email & Forwarding', icon: Mail },
            { id: 'calendar' as const, label: 'Two-Way Calendar', icon: Calendar },
            { id: 'telecom' as const, label: 'Live Telecom (Twilio / SIP)', icon: PhoneCall },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold cursor-pointer border ${
                tab === id
                  ? 'bg-on text-on-ink border-transparent'
                  : 'bg-sunk text-ink-soft border-line hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto oasis-scroll space-y-4">
          {tab === 'email' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-surface border border-line-strong p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-ink">Room Forwarding Webhook</div>
                  <div className="font-mono-tabular text-[14px] font-bold text-ink">{forwardingAddr}</div>
                </div>
                <button
                  type="button"
                  data-testid="sync-inbox-btn"
                  disabled={busy}
                  onClick={() => void handleInboxSync()}
                  className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-bold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Sync Inbox (Tier X Sandbox)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {inboxAccounts.map((acct) => (
                  <div key={acct.id} className="rounded-xl bg-sunk border border-line p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink text-[12px]">{acct.provider}</span>
                      <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[11px] text-emerald-800">
                        {acct.status}
                      </span>
                    </div>
                    <div className="text-[13px] text-ink truncate">{acct.emailAddress}</div>
                    <div className="text-[11px] font-mono-tabular text-muted">
                      Ingested: {acct.ingestedCount} confirmation(s)
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="text-[12px] font-semibold text-ink-soft">Parsed Confirmations</div>
                {ingestedConfirmations.length === 0 ? (
                  <div className="rounded-xl bg-surface border border-line p-3 text-[12px] text-muted">
                    Click &ldquo;Sync Inbox (Tier X Sandbox)&rdquo; to parse hotel/dining confirmations safely and pin deduplicated segments to TripDock.
                  </div>
                ) : (
                  ingestedConfirmations.map((c) => (
                    <div key={`${c.emailId}-${c.confirmationCode ?? 'na'}`} className="rounded-xl bg-surface border border-line p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">{c.title}</div>
                        <div className="text-[11px] font-mono-tabular text-muted">
                          {c.checkIn} → {c.checkOut} · {c.confirmationCode ?? 'Confirmed'} · ${c.totalUsd.toLocaleString()}
                        </div>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                        c.injectionDetected
                          ? 'bg-ink/[0.07] border-line-strong text-ink'
                          : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                      }`}>
                        <ShieldCheck className="h-3 w-3" />
                        {c.injectionDetected ? 'Injection Stripped' : 'Tier X Clean'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'calendar' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {calendarAccounts.map((cal) => (
                  <div key={cal.id} className="rounded-xl bg-sunk border border-line p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{cal.calendarName}</div>
                      <div className="text-[12px] text-muted truncate">{cal.provider} · {cal.accountEmail}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCalendarTwoWay(cal.id)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer shrink-0 ${
                        cal.twoWayEnabled
                          ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                          : 'bg-ink/[0.06] border-line-strong text-muted'
                      }`}
                    >
                      {cal.twoWayEnabled ? '2-Way ON' : 'OFF'}
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void handleCalendarPull()} className="btn-primary rounded-xl px-3 py-1.5 text-[12px] font-bold cursor-pointer disabled:opacity-50">
                  Pull Busy Windows
                </button>
                <button type="button" disabled={busy} onClick={() => void handleCalendarPush()} className="rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line-strong px-3 py-1.5 text-[12px] font-semibold text-ink cursor-pointer disabled:opacity-50">
                  Push Audible Reschedule
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[12px] font-semibold text-ink-soft">tripGraph Busy Windows ({calendarBusyWindows.length})</div>
                {calendarBusyWindows.map((w) => (
                  <div key={w.id} className="rounded-xl bg-surface border border-line px-3 py-2 flex items-center justify-between text-[12px]">
                    <span className="font-medium text-ink">{w.title}</span>
                    <span className="font-mono-tabular text-muted">{w.startIso.slice(0, 16)}Z → {w.endIso.slice(11, 16)}Z</span>
                  </div>
                ))}
              </div>

              {calendarPushHistory.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[12px] font-semibold text-ink-soft">Synced Event Receipts</div>
                  {calendarPushHistory.map((p) => (
                    <div key={`${p.eventId}-${p.syncedAt}`} className="rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 flex items-center justify-between text-[12px]">
                      <span className="text-emerald-800 font-semibold truncate">{p.title} ({p.provider})</span>
                      <span className="font-mono-tabular text-emerald-800 shrink-0">{p.eventId}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'telecom' && (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border border-emerald-300 px-3 py-1 text-[12px] font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Two-Party Consent Preamble Enforced · Tier 3 Required &gt; $0 · Zero Secret Exposure
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {([
                  ['Twilio Programmable Voice', telecomLiveStatus.twilio],
                  ['LiveKit SIP Trunk', telecomLiveStatus.livekitSip],
                  ['Resend Outbound Email', telecomLiveStatus.resend],
                  ['Postmark Transactional Email', telecomLiveStatus.postmark],
                ] as const).map(([label, ready]) => (
                  <div key={label} className="rounded-xl bg-surface border border-line p-3 flex items-center justify-between gap-2">
                    <span className="text-[13px] text-ink">{label}</span>
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                      ready ? 'bg-emerald-100 border-emerald-300 text-emerald-800' : 'bg-sunk border-line-strong text-muted'
                    }`}>
                      <CheckCircle2 className="h-3 w-3" />
                      {ready ? 'Live Key Ready' : 'Sandbox'}
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  useLayer5Store.getState().setCommsDrawerOpen(true);
                }}
                className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-bold cursor-pointer"
              >
                <PhoneCall className="h-3.5 w-3.5" />
                Open Concierge Comms
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
