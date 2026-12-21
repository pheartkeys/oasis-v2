import React, { useMemo, useState } from 'react';
import {
  Award,
  CreditCard,
  Gift,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import type {
  VaultCardItem,
  VaultCategory,
  VaultGiftCardItem,
  VaultLoginItem,
  VaultLoyaltyItem,
} from '@oasis/shared';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { VaultCardsTab } from './VaultCardsTab';
import { VaultGiftCardsTab } from './VaultGiftCardsTab';
import { VaultLoginsTab } from './VaultLoginsTab';
import { VaultLoyaltyTab } from './VaultLoyaltyTab';

const VAULT_TABS: ReadonlyArray<{ id: VaultCategory; label: string }> = [
  { id: 'login', label: 'Logins' },
  { id: 'card', label: 'Cards' },
  { id: 'gift_card', label: 'Gift Cards' },
  { id: 'loyalty', label: 'Loyalty' },
];

const DEMO_PASSPHRASE = 'oasis-zk-demo-2026';

export const VaultModal = React.memo(function VaultModal() {
  const open = useAuthVaultStore((s) => s.vaultModalOpen);
  const unlocked = useAuthVaultStore((s) => s.vaultUnlocked);
  const items = useAuthVaultStore((s) => s.vaultItems);
  const envelopes = useAuthVaultStore((s) => s.vaultEnvelopes);
  const searchQuery = useAuthVaultStore((s) => s.vaultSearchQuery);
  const activeTab = useAuthVaultStore((s) => s.vaultActiveTab);
  const savingsUsd = useAuthVaultStore((s) => s.vaultTotalSavingsEstimateUsd);
  const vaultError = useAuthVaultStore((s) => s.vaultError);
  const setVaultModalOpen = useAuthVaultStore((s) => s.setVaultModalOpen);
  const setVaultSearchQuery = useAuthVaultStore((s) => s.setVaultSearchQuery);
  const setVaultActiveTab = useAuthVaultStore((s) => s.setVaultActiveTab);
  const unlockVault = useAuthVaultStore((s) => s.unlockVault);
  const lockVault = useAuthVaultStore((s) => s.lockVault);

  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
  }, [items, searchQuery]);

  const logins = useMemo(() => filtered.filter((i): i is VaultLoginItem => i.category === 'login'), [filtered]);
  const cards = useMemo(() => filtered.filter((i): i is VaultCardItem => i.category === 'card'), [filtered]);
  const giftCards = useMemo(() => filtered.filter((i): i is VaultGiftCardItem => i.category === 'gift_card'), [filtered]);
  const loyalty = useMemo(() => filtered.filter((i): i is VaultLoyaltyItem => i.category === 'loyalty'), [filtered]);

  if (!open) return null;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) return;
    setBusy(true);
    try {
      await unlockVault(passphrase);
      setPassphrase('');
    } catch {
      // vaultError set by store
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Zero-Knowledge Encrypted Travel Vault"
      data-testid="vault-modal"
      onClick={() => setVaultModalOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px] max-h-[88vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.7)] text-[12px]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
              {unlocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </div>
            <div>
              <h2 className="text-[13.5px] font-bold text-white leading-tight">
                Zero-Knowledge Encrypted Vault
              </h2>
              <div className="text-[10px] text-zinc-400 font-mono-tabular">
                AES-256-GCM · PBKDF2-SHA256 (100k) · {envelopes.length} sealed envelope(s)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {unlocked && (
              <button
                type="button"
                data-testid="vault-lock-btn"
                onClick={lockVault}
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-rose-500/25 border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-zinc-100 cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" /> Lock Vault
              </button>
            )}
            <button
              type="button"
              aria-label="Close vault modal"
              onClick={() => setVaultModalOpen(false)}
              className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          {!unlocked ? (
            <form
              onSubmit={handleUnlock}
              data-testid="vault-unlock-screen"
              className="mx-auto max-w-md rounded-2xl bg-black/50 border border-white/12 p-5 space-y-4 text-center"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-bold text-white">Unlock Your Local Vault</h3>
                <p className="text-[11.5px] text-zinc-400">
                  Derived locally via PBKDF2-SHA256 &amp; AES-256-GCM. Only encrypted envelopes are
                  stored in browser storage; plaintext never leaves memory.
                </p>
              </div>
              <input
                type="password"
                required
                data-testid="vault-passphrase-input"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter master passphrase (4+ chars)"
                className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3.5 py-2 text-[12px] text-white placeholder:text-zinc-500 outline-none focus:border-emerald-400/60"
              />
              {vaultError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-[11px] text-rose-200">
                  {vaultError}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  data-testid="vault-demo-passphrase-btn"
                  onClick={() => setPassphrase(DEMO_PASSPHRASE)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/12 px-3 py-2 text-[11px] font-semibold text-zinc-200 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Use Demo Passphrase
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  data-testid="vault-unlock-btn"
                  className="oasis-amber-btn rounded-xl px-5 py-2 text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Unlock AES-256-GCM Vault
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Effective Cost Netting Banner + Search */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-[11.5px] text-emerald-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>Effective Cost Netting Active</strong> · Est. Vault Offset:{' '}
                    <span data-testid="vault-savings-estimate" className="font-mono-tabular font-bold text-white">
                      ${savingsUsd.toLocaleString()}
                    </span>
                  </span>
                </div>
                <label className="flex items-center gap-1.5 rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1">
                  <Search className="h-3.5 w-3.5 text-zinc-400" />
                  <input
                    type="text"
                    data-testid="vault-search-input"
                    value={searchQuery}
                    onChange={(e) => setVaultSearchQuery(e.target.value)}
                    placeholder="Search vault items..."
                    className="w-40 bg-transparent text-[11px] text-white placeholder:text-zinc-500 outline-none"
                  />
                </label>
              </div>

              {/* 4 Category Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {VAULT_TABS.map((t) => {
                  const count =
                    t.id === 'login'
                      ? logins.length
                      : t.id === 'card'
                        ? cards.length
                        : t.id === 'gift_card'
                          ? giftCards.length
                          : loyalty.length;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`vault-tab-${t.id}`}
                      onClick={() => setVaultActiveTab(t.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold cursor-pointer transition ${
                        activeTab === t.id
                          ? 'bg-amber-400 text-[#090A0F]'
                          : 'bg-white/[0.06] text-zinc-300 hover:text-white'
                      }`}
                    >
                      {t.id === 'login' && <KeyRound className="h-3.5 w-3.5" />}
                      {t.id === 'card' && <CreditCard className="h-3.5 w-3.5" />}
                      {t.id === 'gift_card' && <Gift className="h-3.5 w-3.5" />}
                      {t.id === 'loyalty' && <Award className="h-3.5 w-3.5" />}
                      <span>{t.label}</span>
                      <span className="font-mono-tabular opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>

              {activeTab === 'login' && <VaultLoginsTab items={logins} />}
              {activeTab === 'card' && <VaultCardsTab items={cards} />}
              {activeTab === 'gift_card' && <VaultGiftCardsTab items={giftCards} />}
              {activeTab === 'loyalty' && <VaultLoyaltyTab items={loyalty} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
});
