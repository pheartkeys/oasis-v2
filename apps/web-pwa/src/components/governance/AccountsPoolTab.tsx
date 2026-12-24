import React, { useState } from 'react';
import { KeyRound, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { createDefaultByosAccounts, type ByosProviderId, type PoolAccountRecord, type PoolStrategy } from '@oasis/shared';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';

/** The accounts Oasis ships with are samples. They must never read as the person's own subscriptions. */
const EXAMPLE_IDS = new Set(createDefaultByosAccounts().map((a) => a.accountId));

const PROVIDERS: readonly ByosProviderId[] = ['claude', 'codex', 'antigravity', 'grok', 'local_http'];
const PROVIDER_NAMES: Record<ByosProviderId, string> = {
  claude: 'Claude',
  codex: 'ChatGPT',
  antigravity: 'Gemini',
  grok: 'Grok',
  local_http: 'A model on this Mac',
};
const SIGN_IN_NAMES: Record<PoolAccountRecord['authMode'], string> = {
  oauth: 'Its own sign-in',
  device_code: 'Device code',
  api_key: 'API key',
  local: 'On this Mac',
};
const STRATEGY_NAMES: Record<PoolStrategy, string> = { fillFirst: 'One at a time', spread: 'Spread out' };

type KeyStore = (req: { accountId: string; provider: string; apiKey: string }) => Promise<unknown>;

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

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = apiKey.trim();
    // The key is not handed to the pool: it is saved here, so this form only says "saved" once it really was.
    const created = addSimulatedAccount({
      provider,
      label: label.trim() || `${PROVIDER_NAMES[provider]} account ${accounts.length + 1}`,
      authMode: key ? 'api_key' : authMode,
    });
    setLabel('');
    setApiKey('');
    if (!key) {
      setVaultSavedNotice('Added. Its usage numbers are made up.');
      return;
    }
    const storeApiKey = (window as unknown as { oasisDesktop?: { ai?: { storeApiKey?: KeyStore } } }).oasisDesktop?.ai?.storeApiKey;
    if (!storeApiKey) {
      setVaultSavedNotice('Added, but the key was not saved. Keys can only be saved in the Oasis Mac app.');
      return;
    }
    try {
      const result = await storeApiKey({ accountId: created.accountId, provider, apiKey: key });
      const refused = result === false || (!!result && typeof result === 'object' && (result as { ok?: unknown }).ok === false);
      setVaultSavedNotice(refused ? 'Added, but the key could not be saved.' : 'Added, and the key is saved encrypted on this Mac.');
    } catch {
      setVaultSavedNotice('Added, but the key could not be saved.');
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      {/* How accounts share the work, and what is kept back */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl bg-surface border border-line p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-muted">
              How accounts share the work
            </span>
            <div className="inline-flex rounded-full bg-sunk p-0.5 border border-line">
              {(['fillFirst', 'spread'] as readonly PoolStrategy[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPoolStrategy(mode)}
                  className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold cursor-pointer ${
                    strategy === mode ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {STRATEGY_NAMES[mode]}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[12px] text-ink-soft leading-relaxed">
            {strategy === 'fillFirst'
              ? 'Uses one account until it runs low, then moves to the next.'
              : 'Shares requests across accounts so none runs out first.'}
          </p>
        </div>

        <div className="rounded-xl bg-surface border border-line p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-muted flex items-center gap-1.5">
              {frontierHeadroom >= 25 ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-ink-soft" />
              )}
              Kept back for urgent trip problems
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-mono-tabular font-bold ${
                frontierHeadroom >= 25
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-ink/[0.07] text-ink border border-line-strong'
              }`}
            >
              {frontierHeadroom}% left
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-ink/[0.06] overflow-hidden relative">
            <div
              className="h-full bg-gradient-to-r from-coral to-emerald-400 transition-all"
              style={{ width: `${Math.min(100, frontierHeadroom)}%` }}
            />
            <div className="absolute top-0 bottom-0 left-[20%] w-[2px] bg-rose-400" title="20% is kept back" />
          </div>
          <div className="text-[12px] text-muted">
            When less than 25% is left, background jobs move to lighter models so urgent problems still get the strongest one.
          </div>
        </div>
      </div>

      {/* The account list. Every usage number in it is invented. */}
      <div className="rounded-xl bg-surface border border-line overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-line flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[12px]">
          <span className="font-semibold text-ink">Accounts ({accounts.length})</span>
          <span className="text-ink-soft">For trying things out. Every usage number here is made up. Your real subscriptions are at the top of this screen.</span>
        </div>
        <div className="divide-y divide-line max-h-[230px] overflow-y-auto oasis-scroll">
          {accounts.map((acc) => (
            <div key={acc.accountId} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[200px]">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-ink/[0.07] border border-line-strong px-1.5 py-0.5 text-[11px] font-mono-tabular font-semibold text-ink">
                    {PROVIDER_NAMES[acc.provider]}
                  </span>
                  <span className="font-semibold text-ink">{acc.label}</span>
                  <span data-testid="pool-example-chip" className="rounded-full border border-line-strong px-2 py-0.5 text-[11px] font-semibold text-ink">
                    {EXAMPLE_IDS.has(acc.accountId) ? 'Example' : 'Added here'}
                  </span>
                  <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] text-ink-soft">{SIGN_IN_NAMES[acc.authMode]}</span>
                </div>
                <div className="text-[11px] text-muted truncate mt-0.5">Made-up usage, not real numbers</div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-28">
                  <div className="flex justify-between text-[11px] font-mono-tabular text-ink-soft">
                    <span>5 hours</span>
                    <span>{acc.shortWindowRemainingPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-ink/[0.06] overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-sky-400"
                      style={{ width: `${acc.shortWindowRemainingPct}%` }}
                    />
                  </div>
                </div>

                <div className="w-28">
                  <div className="flex justify-between text-[11px] font-mono-tabular text-ink-soft">
                    <span>7 days</span>
                    <span>{acc.longWindowRemainingPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-ink/[0.06] overflow-hidden mt-0.5">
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
                  className="rounded-full bg-ink/[0.06] hover:bg-rose-100 p-1.5 text-ink-soft hover:text-rose-800 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add an account */}
      <form onSubmit={(e) => void handleAddAccount(e)} className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="text-[12px] font-semibold text-ink flex items-center gap-1.5">
          <KeyRound className="h-3.5 w-3.5 text-ink-soft" />
          Add an account or save an API key
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <select
            aria-label="Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as ByosProviderId)}
            className="rounded-xl bg-surface border border-line-strong px-2.5 py-1.5 text-[13px] text-ink outline-none"
          >
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {PROVIDER_NAMES[p]}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Name, for example Claude Team 3"
            className="rounded-xl bg-surface border border-line-strong px-2.5 py-1.5 text-[13px] text-ink outline-none"
          />
          <select
            aria-label="Auth mode"
            value={authMode}
            onChange={(e) => setAuthMode(e.target.value as PoolAccountRecord['authMode'])}
            className="rounded-xl bg-surface border border-line-strong px-2.5 py-1.5 text-[13px] text-ink outline-none"
          >
            {(Object.keys(SIGN_IN_NAMES) as Array<PoolAccountRecord['authMode']>).map((mode) => (
              <option key={mode} value={mode}>{SIGN_IN_NAMES[mode]}</option>
            ))}
          </select>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="API key (optional)"
            className="rounded-xl bg-surface border border-line-strong px-2.5 py-1.5 text-[13px] text-ink outline-none"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span aria-live="polite" className="text-[12px] text-ink">{vaultSavedNotice ?? ''}</span>
          <button
            type="submit"
            className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Account
          </button>
        </div>
      </form>
    </div>
  );
});
