import React, { useState } from 'react';
import { Award, CalendarClock, Lock, Plane, RefreshCw } from 'lucide-react';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useLayer8Store } from '../../state/useLayer8Store';

export const ConnectorsAwardWalletTab = React.memo(function ConnectorsAwardWalletTab() {
  const lastSync = useLayer8Store((s) => s.lastAwardWalletSync);
  const pendingLocked = useLayer8Store((s) => s.pendingLockedVaultItems);
  const syncAwardWallet = useLayer8Store((s) => s.syncAwardWallet);
  const setConnectorsHubOpen = useLayer8Store((s) => s.setConnectorsHubOpen);
  const vaultUnlocked = useAuthVaultStore((s) => s.vaultUnlocked);
  const setVaultModalOpen = useAuthVaultStore((s) => s.setVaultModalOpen);

  const [apiKey, setApiKey] = useState('');
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncAwardWallet({ apiKey: apiKey.trim() || undefined });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div data-testid="connectors-awardwallet-tab" className="space-y-4">
      {/* Sync Controls */}
      <div className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[13px] font-semibold text-ink">AwardWallet Loyalty &amp; Itinerary Sync</div>
            <div className="text-[12px] text-muted">
              Hydrates airline, hotel, and bank points into Loyalty Wallet + proactive expiry watchers.
            </div>
          </div>
          <button
            type="button"
            disabled={syncing}
            data-testid="awardwallet-sync-btn"
            onClick={() => void handleSync()}
            className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync AwardWallet Balances'}
          </button>
        </div>
        <input
          type="password"
          data-testid="awardwallet-apikey-input"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="Optional AwardWallet Export API Key (leave blank for deterministic sandbox sync)"
          className="w-full rounded-xl bg-surface border border-line px-3 py-1.5 font-mono-tabular text-[12px] text-ink placeholder:text-muted outline-none"
        />
      </div>

      {/* Locked-Vault Staging Banner */}
      {pendingLocked.length > 0 && !vaultUnlocked && (
        <div
          data-testid="awardwallet-staged-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ink/[0.07] border border-line-strong px-3.5 py-2.5 text-[13px] text-ink"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-ink shrink-0" />
            <span>
              <strong>Vault Locked — {pendingLocked.length} items staged for next unlock</strong> · Loyalty Wallet &amp;
              watchers already hydrated.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setConnectorsHubOpen(false);
              setVaultModalOpen(true);
            }}
            className="btn-glass rounded-full px-2.5 py-1 text-[12px] cursor-pointer"
          >
            Unlock Vault to Flush
          </button>
        </div>
      )}

      {!lastSync ? (
        <div className="rounded-xl bg-sunk border border-dashed border-line p-6 text-center text-[13px] text-muted">
          No AwardWallet snapshot synced yet. Click <strong>Sync AwardWallet Balances</strong> to pull hotel, airline,
          bank point balances, expiration cliffs, and parsed reservations.
        </div>
      ) : (
        <>
          {/* Synced Balances */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span className="font-semibold text-ink">Synced Loyalty Balances ({lastSync.accounts.length})</span>
              <span className="font-mono-tabular">Source: {lastSync.source}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {lastSync.accounts.map((acc) => {
                const estUsd = Math.round(acc.balance * acc.pointValueUsd + (acc.freeNightAwards ?? 0) * 350);
                return (
                  <div
                    key={acc.accountId}
                    data-testid={`aw-account-${acc.accountId}`}
                    className="rounded-xl bg-sunk border border-line p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink truncate">
                        <Award className="h-3.5 w-3.5 text-ink-soft shrink-0" />
                        <span className="truncate">{acc.programName}</span>
                      </span>
                      <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 text-[11px] font-semibold text-ink shrink-0">
                        {acc.eliteTier}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between font-mono-tabular">
                      <span className="text-[14px] font-bold text-ink">
                        {acc.balance.toLocaleString()} {acc.unit}
                      </span>
                      <span className="text-[12px] text-emerald-800">~${estUsd.toLocaleString()}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted font-mono-tabular">
                      <span>#{acc.memberNumber}</span>
                      {acc.freeNightAwards ? <span className="text-sky-800">{acc.freeNightAwards} FNA</span> : null}
                      {acc.expirationDate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                          <CalendarClock className="h-2.5 w-2.5" /> Exp {acc.expirationDate}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Parsed Reservations */}
          {lastSync.reservations.length > 0 && (
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-ink">
                Parsed Reservations ({lastSync.reservations.length})
              </div>
              {lastSync.reservations.map((res) => (
                <div
                  key={res.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface border border-line px-3 py-2 text-[12px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Plane className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{res.title}</div>
                      <div className="text-[11px] text-muted truncate">
                        {res.providerName} · {res.location} · {res.startIso.slice(0, 10)} → {res.endIso.slice(0, 10)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono-tabular shrink-0">
                    <span className="rounded-md bg-ink/[0.06] px-2 py-0.5 text-[11px] text-ink">
                      PNR {res.confirmationCode}
                    </span>
                    {res.estimatedValueUsd ? (
                      <span className="text-emerald-800 font-semibold">${res.estimatedValueUsd.toLocaleString()}</span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
});
