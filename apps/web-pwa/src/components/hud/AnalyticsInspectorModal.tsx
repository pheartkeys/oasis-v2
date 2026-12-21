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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
      onClick={onClose}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass w-full max-w-[780px] max-h-[84vh] flex flex-col overflow-hidden rounded-[22px]"
      >
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  tab === id
                    ? 'bg-amber-400 text-[#090A0F]'
                    : 'bg-white/[0.06] text-zinc-300 hover:text-white'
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
            className="rounded-full bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4 text-[12px]">
          {tab === 'crdt' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono-tabular">
                <div className="rounded-xl bg-black/50 border border-white/12 p-3">
                  <div className="text-[10px] text-zinc-400 font-sans">1. publicRoomDoc</div>
                  <div className="text-[14px] font-bold text-emerald-300">{diag.publicBytes} B</div>
                  <div className="text-[10px] text-zinc-400 truncate">{diag.publicDocId}</div>
                </div>
                <div className="rounded-xl bg-black/50 border border-white/12 p-3">
                  <div className="text-[10px] text-zinc-400 font-sans">2. advisorBackstageDoc</div>
                  <div className="text-[14px] font-bold text-violet-300">{diag.backstageBytes} B</div>
                  <div className="text-[10px] text-zinc-400">
                    {ARCHETYPE_REGISTRY[activeArchetype].permissions.canViewAdvisorBackstage ? 'Authorized' : 'Isolated (0 leak)'}
                  </div>
                </div>
                <div className="rounded-xl bg-black/50 border border-white/12 p-3">
                  <div className="text-[10px] text-zinc-400 font-sans">3. pairwiseDmDocs</div>
                  <div className="text-[14px] font-bold text-sky-300">{diag.dmChannelCount} pairs</div>
                  <div className="text-[10px] text-zinc-400">
                    Cap: {pubSnap.anonymousComfortCap ? `$${pubSnap.anonymousComfortCap}` : 'None'}
                  </div>
                </div>
                <div className="rounded-xl bg-black/50 border border-white/12 p-3">
                  <div className="text-[10px] text-zinc-400 font-sans">4. localEnclaveStore</div>
                  <div className="text-[14px] font-bold text-amber-300">Non-CRDT</div>
                  <div className="text-[10px] text-zinc-400">
                    {offlineSimMode ? `Offline Queue: ${queuedCount}` : 'Synced'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  3-Trip Hot LRU Layout Cache ({lruIds.length}/3 warm)
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono-tabular text-[11px]">
                  {lruIds.map((id) => (
                    <span key={id} className="rounded-full bg-white/10 px-2.5 py-0.5 text-amber-200">
                      {id}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'wallet' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-200 text-[13px]">
                    Partner Overlay: Marriott Vacation Club — Abound
                  </span>
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-bold text-[#090A0F]">
                    {user.loyaltyAndOverlays[0]?.memberTier ?? 'Open Market'}
                  </span>
                </div>
                <p className="text-[11.5px] text-zinc-300">
                  Enclave-isolated loyalty wallet for {user.name} ({ARCHETYPE_REGISTRY[activeArchetype].label}).
                  Raw balances stay inside <code>localEnclaveStore</code> and never replicate into <code>publicRoomDoc</code>.
                </p>
              </div>
            </div>
          )}

          {tab === 'telemetry' && (
            <div className="space-y-2">
              <div className="text-[11px] text-zinc-400">
                Append-only PII-redacted local telemetry events (flushed off Lane 1 via <code>requestIdleCallback</code>):
              </div>
              {events.length === 0 ? (
                <div className="rounded-xl bg-black/40 border border-white/10 p-4 text-zinc-400">
                  No events recorded yet. Switch trips or archetypes to log telemetry.
                </div>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl bg-black/45 border border-white/10 px-3 py-2 flex items-center justify-between gap-3 font-mono-tabular text-[11px]"
                  >
                    <span className="text-amber-300 font-semibold">{ev.eventType}</span>
                    <span className="text-zinc-300 truncate">{JSON.stringify(ev.payload)}</span>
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
