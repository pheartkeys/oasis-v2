import React, { useState } from 'react';
import { KeyRound, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import type { ByosProviderId, PoolAccountRecord, PoolStrategy } from '@oasis/shared';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';

const PROVIDERS: readonly ByosProviderId[] = ['claude', 'codex', 'antigravity', 'grok', 'local_http'];

export const AccountsPoolTab = React.memo(function AccountsPoolTab() {
  const engine = useGovernanceUiStore((s) => s.engine);
  const poolRevision = useGovernanceUiStore((s) => s.poolRevision);
  const setPoolStrategy = useGovernanceUiStore((s) => s.setPoolStrategy);
  const addSimulatedAccount = useGovernanceUiStore((s) => s.addSimulatedAccount);
  const removePoolAccount = useGovernanceUiStore((s) => s.removePoolAccount);

  const [provider, setProvider] = useState<ByosProviderId>('claude');
  const [label, setLabel] = useState('');
  const [authMode, setAuthMode] = useState<PoolAccountRecord['authMode']>('oauth');
  const [apiKey, setApiKey] = useState('');
  const [vaultSavedNotice, setVaultSavedNotice] = useState<string | null>(null);

  void poolRevision;
  const accounts = engine.pool.listAccounts();
  const strategy = engine.pool.getStrategy();
  const frontierHeadroom = engine.pool.computeFrontierHeadroomPct();

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const created = addSimulatedAccount({
      provider,
      label: label.trim() || `${provider.toUpperCase()} Pool #${accounts.length + 1}`,
      authMode: apiKey.trim() ? 'api_key' : authMode,
      apiKey: apiKey.trim() || undefined,
    });
    if (apiKey.trim()) {
      setVaultSavedNotice(`Sealed API key in obk1 vault for ${created.accountId} (zero plaintext stored)`);
    } else {
      setVaultSavedNotice(`Provisioned isolated 0700 homeDir ${created.homeDir}`);
    }
    setLabel('');
    setApiKey('');
  };

  return (
    <div className="space-y-4 text-[12px]">
      {/* Strategy Switcher & 20% Frontier Crisis Reserve */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl bg-black/50 border border-white/12 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Quota Allocation Strategy
            </span>
            <div className="inline-flex rounded-full bg-white/[0.06] p-0.5 border border-white/10">
              {(['fillFirst', 'spread'] as readonly PoolStrategy[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPoolStrategy(mode)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                    strategy === mode ? 'bg-amber-400 text-[#090A0F]' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-zinc-300 leading-relaxed">
            {strategy === 'fillFirst'
              ? 'fillFirst packs primary account down to 15% short-window / 5% long-window reserves before rotating.'
              : 'spread balances load above H_min / (N + 1) fair-share floor with 1.25× switching hysteresis.'}
          </p>
        </div>

        <div className="rounded-xl bg-black/50 border border-white/12 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              {frontierHeadroom >= 25 ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              )}
              20% Frontier Crisis Reserve
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-mono-tabular font-bold ${
                frontierHeadroom >= 25
                  ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/40'
                  : 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
              }`}
            >
              {frontierHeadroom}% Tier Z Headroom
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden relative">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
              style={{ width: `${Math.min(100, frontierHeadroom)}%` }}
            />
            <div className="absolute top-0 bottom-0 left-[20%] w-[2px] bg-rose-400" title="20% Crisis Reserve Floor" />
          </div>
          <div className="text-[10.5px] text-zinc-400">
            Below 25% headroom, low-ROI background tasks auto-downgrade to Tier Y so active trip crises always clear.
          </div>
        </div>
      </div>

      {/* Multi-Account BYOS Pool Table */}
      <div className="rounded-xl bg-black/45 border border-white/12 overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between text-[11px]">
          <span className="font-semibold text-zinc-200">
            Isolated 0700 Provider Accounts ({accounts.length} active · up to 100/provider)
          </span>
          <span className="font-mono-tabular text-zinc-400">~/.oasis/provider-accounts/&lt;16-hex&gt;</span>
        </div>
        <div className="divide-y divide-white/8 max-h-[230px] overflow-y-auto oasis-scroll">
          {accounts.map((acc) => (
            <div key={acc.accountId} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[200px]">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-amber-300 uppercase">
                    {acc.provider}
                  </span>
                  <span className="font-semibold text-white">{acc.label}</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-300">{acc.authMode}</span>
                </div>
                <div className="text-[10px] font-mono-tabular text-zinc-400 truncate mt-0.5">{acc.homeDir}</div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-28">
                  <div className="flex justify-between text-[10px] font-mono-tabular text-zinc-300">
                    <span>5h Short</span>
                    <span>{acc.shortWindowRemainingPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-sky-400"
                      style={{ width: `${acc.shortWindowRemainingPct}%` }}
                    />
                  </div>
                </div>

                <div className="w-28">
                  <div className="flex justify-between text-[10px] font-mono-tabular text-zinc-300">
                    <span>7d Long</span>
                    <span>{acc.longWindowRemainingPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-emerald-400"
                      style={{ width: `${acc.longWindowRemainingPct}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  aria-label={`Remove ${acc.label}`}
                  onClick={() => removePoolAccount(acc.accountId)}
                  className="rounded-lg bg-white/8 hover:bg-rose-500/25 p-1.5 text-zinc-300 hover:text-rose-200 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add Account & obk1 API-Key Vault Form */}
      <form onSubmit={handleAddAccount} className="rounded-xl bg-black/50 border border-white/12 p-3.5 space-y-2.5">
        <div className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5">
          <KeyRound className="h-3.5 w-3.5 text-amber-400" />
          Add Isolated BYOS Account or Seal API Key in obk1 SafeStorage Vault
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <select
            aria-label="Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as ByosProviderId)}
            className="rounded-xl bg-[#12141C] border border-white/15 px-2.5 py-1.5 text-[11.5px] text-white outline-none"
          >
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Account label (e.g. Claude Team #3)"
            className="rounded-xl bg-[#12141C] border border-white/15 px-2.5 py-1.5 text-[11.5px] text-white outline-none"
          />
          <select
            aria-label="Auth mode"
            value={authMode}
            onChange={(e) => setAuthMode(e.target.value as PoolAccountRecord['authMode'])}
            className="rounded-xl bg-[#12141C] border border-white/15 px-2.5 py-1.5 text-[11.5px] text-white outline-none"
          >
            <option value="oauth">CLI OAuth (0700 HOME)</option>
            <option value="device_code">Device Code</option>
            <option value="api_key">obk1 Encrypted API Key</option>
            <option value="local">Local Enclave</option>
          </select>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Optional API key (obk1 sealed)"
            className="rounded-xl bg-[#12141C] border border-white/15 px-2.5 py-1.5 text-[11.5px] text-white outline-none"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-emerald-300 truncate">{vaultSavedNotice ?? ''}</span>
          <button
            type="submit"
            className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11.5px] cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Account
          </button>
        </div>
      </form>
    </div>
  );
});
