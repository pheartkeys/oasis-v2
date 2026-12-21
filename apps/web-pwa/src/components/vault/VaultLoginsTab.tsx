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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-500/[0.08] border border-emerald-400/30 px-3 py-2 text-[11px] text-emerald-200">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>
            <strong>Zero-LLM-Prompt Boundary:</strong> Supplier portal credentials never enter LLM
            prompts or telemetry; isolated to browser autofill only.
          </span>
        </div>
        {clipboardCountdown > 0 && (
          <span
            data-testid="clipboard-autoclear-badge"
            className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-mono-tabular text-amber-200"
          >
            <Timer className="h-3 w-3" /> Clearing {clipboardLabel} in {clipboardCountdown}s
          </span>
        )}
      </div>

      <form
        onSubmit={handleAdd}
        className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2.5"
      >
        <div className="text-[11px] font-semibold text-white">Add Supplier Portal Login</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            required
            data-testid="vault-login-domain-input"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="Domain (e.g. marriott.com)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <input
            type="text"
            required
            data-testid="vault-login-username-input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username or member email"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <input
            type="password"
            required
            data-testid="vault-login-password-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Encrypted password"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <input
            type="text"
            data-testid="vault-login-totp-input"
            value={totpSeed}
            onChange={(e) => setTotpSeed(e.target.value)}
            placeholder="Optional TOTP 2FA seed"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            aria-label="Autofill Scope"
            data-testid="vault-login-scope-select"
            value={scope}
            onChange={(e) => setScope(e.target.value as VaultAutofillScope)}
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11px] text-amber-200 outline-none"
          >
            <option value="scout_readonly">Autofill: Scout Read-Only</option>
            <option value="concierge_assisted">Autofill: Concierge Assisted</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            data-testid="vault-login-add-btn"
            className="inline-flex items-center gap-1 oasis-amber-btn rounded-xl px-3.5 py-1.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Encrypt &amp; Save Login
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 p-5 text-center text-[11.5px] text-zinc-400">
            No encrypted portal logins stored yet.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              data-testid="vault-login-row"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/12 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span className="font-semibold text-white">{item.providerDomain}</span>
                  <span className="rounded-full bg-white/[0.07] border border-white/12 px-2 py-0.5 text-[9.5px] text-zinc-300">
                    {item.autofillScope === 'scout_readonly' ? 'Scout Read-Only' : 'Concierge Assisted'}
                  </span>
                </div>
                <div className="text-[10.5px] text-zinc-400 font-mono-tabular mt-0.5">
                  {item.username} · ••••••••{item.totpSeed ? ' · TOTP Ready' : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="vault-login-copy-btn"
                  onClick={() => copySecretWithAutoClear(item.password, item.providerDomain)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[10.5px] text-white cursor-pointer"
                >
                  <Copy className="h-3 w-3" /> Copy (30s)
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${item.providerDomain}`}
                  onClick={() => deleteVaultItem(item.id)}
                  className="rounded-lg bg-white/[0.06] hover:bg-rose-500/25 p-1.5 text-zinc-400 hover:text-rose-200 cursor-pointer"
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
