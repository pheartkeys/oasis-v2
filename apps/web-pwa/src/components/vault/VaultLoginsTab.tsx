import React, { useState } from 'react';
import { Copy, KeyRound, Plus, ShieldCheck, Timer, Trash2 } from 'lucide-react';
import type { VaultAutofillScope, VaultLoginItem } from '@oasis/shared';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';

interface VaultLoginsTabProps {
  items: VaultLoginItem[];
}

export const VaultLoginsTab = React.memo(function VaultLoginsTab({ items }: VaultLoginsTabProps) {
  const addLoginItem = useAuthVaultStore((s) => s.addLoginItem);
  const deleteVaultItem = useAuthVaultStore((s) => s.deleteVaultItem);
  const copySecretWithAutoClear = useAuthVaultStore((s) => s.copySecretWithAutoClear);
  const clipboardCountdown = useAuthVaultStore((s) => s.clipboardClearCountdownSec);
  const clipboardLabel = useAuthVaultStore((s) => s.clipboardClearLabel);

  const [domain, setDomain] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpSeed, setTotpSeed] = useState('');
  const [scope, setScope] = useState<VaultAutofillScope>('scout_readonly');
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domain.trim() || !username.trim() || !password) return;
    setBusy(true);
    try {
      await addLoginItem({
        providerDomain: domain.trim(),
        username: username.trim(),
        password,
        totpSeed: totpSeed.trim() || undefined,
        autofillScope: scope,
      });
      setDomain('');
      setUsername('');
      setPassword('');
      setTotpSeed('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="vault-logins-tab" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 text-[12px] text-emerald-800">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
          <span>
            <strong>Zero-LLM-Prompt Boundary:</strong> Supplier portal credentials never enter LLM
            prompts or telemetry; isolated to browser autofill only.
          </span>
        </div>
        {clipboardCountdown > 0 && (
          <span
            data-testid="clipboard-autoclear-badge"
            className="inline-flex items-center gap-1 rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 text-[11px] font-mono-tabular text-ink"
          >
            <Timer className="h-3 w-3" /> Clearing {clipboardLabel} in {clipboardCountdown}s
          </span>
        )}
      </div>

      <form
        onSubmit={handleAdd}
        className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5"
      >
        <div className="text-[12px] font-semibold text-ink">Add Supplier Portal Login</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            required
            data-testid="vault-login-domain-input"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="Domain (e.g. marriott.com)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <input
            type="text"
            required
            data-testid="vault-login-username-input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username or member email"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <input
            type="password"
            required
            data-testid="vault-login-password-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Encrypted password"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <input
            type="text"
            data-testid="vault-login-totp-input"
            value={totpSeed}
            onChange={(e) => setTotpSeed(e.target.value)}
            placeholder="Optional TOTP 2FA seed"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 font-mono-tabular text-[12px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            aria-label="Autofill Scope"
            data-testid="vault-login-scope-select"
            value={scope}
            onChange={(e) => setScope(e.target.value as VaultAutofillScope)}
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[12px] text-ink outline-none"
          >
            <option value="scout_readonly">Autofill: Scout Read-Only</option>
            <option value="concierge_assisted">Autofill: Concierge Assisted</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            data-testid="vault-login-add-btn"
            className="inline-flex items-center gap-1 btn-primary rounded-full px-3.5 py-1.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Encrypt &amp; Save Login
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-5 text-center text-[13px] text-muted">
            No encrypted portal logins stored yet.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              data-testid="vault-login-row"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface border border-line px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-ink-soft shrink-0" />
                  <span className="font-semibold text-ink">{item.providerDomain}</span>
                  <span className="rounded-full bg-ink/[0.06] border border-line px-2 py-0.5 text-[11px] text-ink-soft">
                    {item.autofillScope === 'scout_readonly' ? 'Scout Read-Only' : 'Concierge Assisted'}
                  </span>
                </div>
                <div className="text-[12px] text-muted font-mono-tabular mt-0.5">
                  {item.username} · ••••••••{item.totpSeed ? ' · TOTP Ready' : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="vault-login-copy-btn"
                  onClick={() => copySecretWithAutoClear(item.password, item.providerDomain)}
                  className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] hover:bg-ink/10 px-2.5 py-1 text-[12px] text-ink cursor-pointer"
                >
                  <Copy className="h-3 w-3" /> Copy (30s)
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${item.providerDomain}`}
                  onClick={() => deleteVaultItem(item.id)}
                  className="rounded-full bg-sunk hover:bg-rose-100 p-1.5 text-muted hover:text-rose-800 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
});
