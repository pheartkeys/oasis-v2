import React, { useState } from 'react';
import { Activity, Lock, ShieldCheck, Wallet, X } from 'lucide-react';
import { ARCHETYPE_REGISTRY } from '@oasis/shared';
import { defaultOfflineVault } from '../../pwa/offlineVault';
import { tripLayoutLruCache } from '../../runtime/lruLayoutCache';
import { telemetryQueue } from '../../runtime/telemetryQueue';
import { useTripRegistryStore } from '../../runtime/tripRegistry';

interface AnalyticsInspectorModalProps {
  open: boolean;
  initialTab: 'crdt' | 'wallet' | 'telemetry';
  onClose: () => void;
}

export const AnalyticsInspectorModal = React.memo(function AnalyticsInspectorModal({
  open,
  initialTab,
  onClose,
}: AnalyticsInspectorModalProps) {
  const [tab, setTab] = useState<'crdt' | 'wallet' | 'telemetry'>(initialTab);
  const activeArchetype = useTripRegistryStore((s) => s.activeArchetype);
  const offlineSimMode = useTripRegistryStore((s) => s.offlineSimMode);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const getActiveUser = useTripRegistryStore((s) => s.getActiveUser);

  if (!open) return null;

  const rt = getActiveRuntime();
  const user = getActiveUser();
  const diag = rt.multiDoc.getScopeDiagnostics();
  const pubSnap = rt.multiDoc.getPublicSnapshot();
  const lruIds = tripLayoutLruCache.keys();
  const queuedCount = defaultOfflineVault.getQueueCountSync(rt.tripId);
  const events = telemetryQueue.listRecent(16);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Analytics, CRDT Privacy & Wallet Inspector"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-3"
      onClick={onClose}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="smoke w-full max-w-[780px] max-h-[84vh] flex flex-col overflow-hidden rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-line px-3 py-2">
          <div className="flex items-center gap-2">
            {(
              [
                ['crdt', 'Multi-Doc CRDT & LRU', Lock],
                ['wallet', 'Wallet & Overlays', Wallet],
                ['telemetry', 'Telemetry Stream', Activity],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                  tab === id
                    ? 'bg-on text-on-ink'
                    : 'bg-sunk text-ink-soft hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="rounded-full bg-ink/[0.06] p-1.5 text-ink hover:bg-ink/10 cursor-pointer pointer-coarse:ml-3"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-3 space-y-3 text-[13px]">
          {tab === 'crdt' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-tabular">
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-[11px] text-muted font-sans">1. publicRoomDoc</div>
                  <div className="text-[14px] font-bold text-emerald-800">{diag.publicBytes} B</div>
                  <div className="text-[11px] text-muted truncate">{diag.publicDocId}</div>
                </div>
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-[11px] text-muted font-sans">2. advisorBackstageDoc</div>
                  <div className="text-[14px] font-bold text-violet-800">{diag.backstageBytes} B</div>
                  <div className="text-[11px] text-muted">
                    {ARCHETYPE_REGISTRY[activeArchetype].permissions.canViewAdvisorBackstage ? 'Authorized' : 'Isolated (0 leak)'}
                  </div>
                </div>
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-[11px] text-muted font-sans">3. pairwiseDmDocs</div>
                  <div className="text-[14px] font-bold text-sky-800">{diag.dmChannelCount} pairs</div>
                  <div className="text-[11px] text-muted">
                    Cap: {pubSnap.anonymousComfortCap ? `$${pubSnap.anonymousComfortCap}` : 'None'}
                  </div>
                </div>
                <div className="rounded-xl bg-surface border border-line p-2.5">
                  <div className="text-[11px] text-muted font-sans">4. localEnclaveStore</div>
                  <div className="text-[14px] font-bold text-ink">Non-CRDT</div>
                  <div className="text-[11px] text-muted">
                    {offlineSimMode ? `Offline Queue: ${queuedCount}` : 'Synced'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-surface border border-line p-3.5 space-y-1.5">
                <div className="text-[12px] font-semibold text-ink flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  3-Trip Hot LRU Layout Cache ({lruIds.length}/3 warm)
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono-tabular text-[12px]">
                  {lruIds.map((id) => (
                    <span key={id} className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-ink">
                      {id}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'wallet' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-ink/[0.05] border border-line-strong p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-ink text-[13px]">
                    Partner Overlay: Marriott Vacation Club — Abound
                  </span>
                  <span className="rounded-full bg-on px-2.5 py-0.5 text-[11px] font-bold text-on-ink">
                    {user.loyaltyAndOverlays[0]?.memberTier ?? 'Open Market'}
                  </span>
                </div>
                <p className="text-[13px] text-ink-soft">
                  Enclave-isolated loyalty wallet for {user.name} ({ARCHETYPE_REGISTRY[activeArchetype].label}).
                  Raw balances stay inside <code>localEnclaveStore</code> and never replicate into <code>publicRoomDoc</code>.
                </p>
              </div>
            </div>
          )}

          {tab === 'telemetry' && (
            <div className="space-y-2">
              <div className="text-[12px] text-muted">
                Append-only PII-redacted local telemetry events (flushed off Lane 1 via <code>requestIdleCallback</code>):
              </div>
              {events.length === 0 ? (
                <div className="rounded-xl bg-surface border border-line p-3 text-muted">
                  No events recorded yet. Switch trips or archetypes to log telemetry.
                </div>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl bg-surface border border-line px-3 py-2 flex items-center justify-between gap-3 font-mono-tabular text-[12px]"
                  >
                    <span className="text-ink font-semibold">{ev.eventType}</span>
                    <span className="text-ink-soft truncate">{JSON.stringify(ev.payload)}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
