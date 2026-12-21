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
      <div className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[12px] font-semibold text-white">AwardWallet Loyalty &amp; Itinerary Sync</div>
            <div className="text-[10.5px] text-zinc-400">
              Hydrates airline, hotel, and bank points into Loyalty Wallet + proactive expiry watchers.
            </div>
          </div>
          <button
            type="button"
            disabled={syncing}
            data-testid="awardwallet-sync-btn"
            onClick={() => void handleSync()}
            className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11.5px] cursor-pointer disabled:opacity-50"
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
          className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3 py-1.5 font-mono-tabular text-[11px] text-white placeholder:text-zinc-500 outline-none"
        />
      </div>

      {/* Locked-Vault Staging Banner */}
      {pendingLocked.length > 0 && !vaultUnlocked && (
        <div
          data-testid="awardwallet-staged-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/15 border border-amber-400/45 px-3.5 py-2.5 text-[11.5px] text-amber-200"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-300 shrink-0" />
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
            className="rounded-lg bg-amber-400 px-2.5 py-1 text-[10.5px] font-bold text-[#090A0F] cursor-pointer"
          >
            Unlock Vault to Flush
          </button>
        </div>
      )}

      {!lastSync ? (
        <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/12 p-6 text-center text-[11.5px] text-zinc-400">
          No AwardWallet snapshot synced yet. Click <strong>Sync AwardWallet Balances</strong> to pull hotel, airline,
          bank point balances, expiration cliffs, and parsed reservations.
        </div>
      ) : (
        <>
          {/* Synced Balances */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="font-semibold text-white">Synced Loyalty Balances ({lastSync.accounts.length})</span>
              <span className="font-mono-tabular">Source: {lastSync.source}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {lastSync.accounts.map((acc) => {
                const estUsd = Math.round(acc.balance * acc.pointValueUsd + (acc.freeNightAwards ?? 0) * 350);
                return (
                  <div
                    key={acc.accountId}
                    data-testid={`aw-account-${acc.accountId}`}
                    className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-white truncate">
                        <Award className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">{acc.programName}</span>
                      </span>
                      <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200 shrink-0">
                        {acc.eliteTier}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between font-mono-tabular">
                      <span className="text-[13.5px] font-bold text-white">
                        {acc.balance.toLocaleString()} {acc.unit}
                      </span>
                      <span className="text-[11px] text-emerald-300">~${estUsd.toLocaleString()}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-zinc-400 font-mono-tabular">
                      <span>#{acc.memberNumber}</span>
                      {acc.freeNightAwards ? <span className="text-sky-300">{acc.freeNightAwards} FNA</span> : null}
                      {acc.expirationDate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-[9.5px] font-semibold text-rose-200">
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
              <div className="text-[11px] font-semibold text-white">
                Parsed Reservations ({lastSync.reservations.length})
              </div>
              {lastSync.reservations.map((res) => (
                <div
                  key={res.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/10 px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Plane className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{res.title}</div>
                      <div className="text-[10px] text-zinc-400 truncate">
                        {res.providerName} · {res.location} · {res.startIso.slice(0, 10)} → {res.endIso.slice(0, 10)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono-tabular shrink-0">
                    <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] text-amber-200">
                      PNR {res.confirmationCode}
                    </span>
                    {res.estimatedValueUsd ? (
                      <span className="text-emerald-300 font-semibold">${res.estimatedValueUsd.toLocaleString()}</span>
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
