import React, { useState } from 'react';
import { CreditCard, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import type { VaultCardBrand, VaultCardItem } from '@oasis/shared';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';

interface VaultCardsTabProps {
  items: VaultCardItem[];
}

const CARD_BRANDS: readonly VaultCardBrand[] = ['Visa', 'Mastercard', 'Amex', 'Discover'];
const RAW_PAN_RE = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/;
const RAW_CVV_RE = /\b(?:cvv2?|cvc2?|security\s*code|cid)\s*[:=#-]?\s*\d{3,4}\b/i;

function containsForbiddenPciText(values: readonly string[]): boolean {
  return values.some((val) => {
    if (RAW_CVV_RE.test(val)) return true;
    const m = val.match(RAW_PAN_RE);
    if (!m) return false;
    const digits = m[0].replace(/\D/g, '');
    return digits.length >= 13 && digits.length <= 19;
  });
}

export const VaultCardsTab = React.memo(function VaultCardsTab({ items }: VaultCardsTabProps) {
  const addCardItem = useAuthVaultStore((s) => s.addCardItem);
  const deleteVaultItem = useAuthVaultStore((s) => s.deleteVaultItem);

  const [nickname, setNickname] = useState('');
  const [brand, setBrand] = useState<VaultCardBrand>('Visa');
  const [last4, setLast4] = useState('');
  const [expiryMonth, setExpiryMonth] = useState('08');
  const [expiryYear, setExpiryYear] = useState('2029');
  const [billingZip, setBillingZip] = useState('94107');
  const [rewardCat, setRewardCat] = useState('travel');
  const [rewardMult, setRewardMult] = useState('3');
  const [creditLabel, setCreditLabel] = useState('Annual Travel Credit');
  const [creditUsd, setCreditUsd] = useState('300');
  const [noForeignTxFee, setNoForeignTxFee] = useState(true);
  const [pciWarning, setPciWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setPciWarning(null);
    const trimmedLast4 = last4.trim();
    if (containsForbiddenPciText([nickname, trimmedLast4, billingZip, rewardCat, creditLabel])) {
      setPciWarning(
        'PCI Isolation Enforced: Never enter raw 13–19 digit card numbers (PAN) or CVV/CVC. Enter last 4 digits only.',
      );
      return;
    }
    if (!/^\d{4}$/.test(trimmedLast4)) {
      setPciWarning('Enter exactly 4 digits for Last 4 (no full card number or CVV).');
      return;
    }
    setBusy(true);
    try {
      await addCardItem({
        nickname: nickname.trim() || `${brand} ••${trimmedLast4}`,
        brand,
        last4: trimmedLast4,
        expiryMonth: Math.min(12, Math.max(1, Number(expiryMonth) || 1)),
        expiryYear: Math.max(2025, Number(expiryYear) || 2029),
        billingZip: billingZip.trim() || '00000',
        rewardMultipliers: [{ category: rewardCat.trim() || 'travel', multiplier: Math.max(1, Number(rewardMult) || 1) }],
        annualCredits:
          Number(creditUsd) > 0
            ? [{ label: creditLabel.trim() || 'Travel Credit', remainingUsd: Number(creditUsd) }]
            : [],
        noForeignTxFee,
      });
      setNickname('');
      setLast4('');
    } catch (err) {
      setPciWarning(err instanceof Error ? err.message : 'Card tokenization rejected');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="vault-cards-tab" className="space-y-4">
      <div className="flex items-center gap-2 rounded-xl bg-emerald-500/[0.08] border border-emerald-400/30 px-3 py-2 text-[11px] text-emerald-200">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
        <span>
          <strong>PCI-Tokenized Only:</strong> Stores opaque <code>tok_oasis_card_*</code> handles,
          last-4 metadata, multipliers, and statement credits. Raw PAN &amp; CVV are strictly rejected.
        </span>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="text-[11px] font-semibold text-white">Add Tokenized Payment Card</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            data-testid="vault-card-nickname-input"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="Nickname (e.g. Sapphire Reserve)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <select
            aria-label="Card Brand"
            value={brand}
            onChange={(e) => setBrand(e.target.value as VaultCardBrand)}
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white outline-none"
          >
            {CARD_BRANDS.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <input
            type="text"
            required
            data-testid="vault-card-last4-input"
            value={last4}
            onChange={(e) => setLast4(e.target.value)}
            placeholder="Last 4 digits ONLY (e.g. 4242)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <input type="number" min={1} max={12} value={expiryMonth} onChange={(e) => setExpiryMonth(e.target.value)} placeholder="MM" className="rounded-xl bg-[#090A0F] border border-white/12 px-2 py-1.5 font-mono-tabular text-[11px] text-white outline-none" />
          <input type="number" min={2025} max={2040} value={expiryYear} onChange={(e) => setExpiryYear(e.target.value)} placeholder="YYYY" className="rounded-xl bg-[#090A0F] border border-white/12 px-2 py-1.5 font-mono-tabular text-[11px] text-white outline-none" />
          <input type="text" value={billingZip} onChange={(e) => setBillingZip(e.target.value)} placeholder="Billing ZIP" className="rounded-xl bg-[#090A0F] border border-white/12 px-2 py-1.5 font-mono-tabular text-[11px] text-white outline-none" />
          <input type="text" value={rewardCat} onChange={(e) => setRewardCat(e.target.value)} placeholder="Bonus cat" className="rounded-xl bg-[#090A0F] border border-white/12 px-2 py-1.5 text-[11px] text-white outline-none" />
          <input type="number" min={1} max={15} step={0.5} value={rewardMult} onChange={(e) => setRewardMult(e.target.value)} placeholder="Mult x" className="rounded-xl bg-[#090A0F] border border-white/12 px-2 py-1.5 font-mono-tabular text-[11px] text-white outline-none" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input type="text" value={creditLabel} onChange={(e) => setCreditLabel(e.target.value)} placeholder="Annual credit label" className="w-40 rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1 text-[11px] text-white outline-none" />
            <input type="number" min={0} value={creditUsd} onChange={(e) => setCreditUsd(e.target.value)} placeholder="Credit $" className="w-20 rounded-xl bg-[#090A0F] border border-white/12 px-2 py-1 font-mono-tabular text-[11px] text-white outline-none" />
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input type="checkbox" checked={noForeignTxFee} onChange={(e) => setNoForeignTxFee(e.target.checked)} className="accent-amber-400" />
              No FX Fee
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            data-testid="vault-card-add-btn"
            className="inline-flex items-center gap-1 oasis-amber-btn rounded-xl px-3.5 py-1.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Tokenize &amp; Save
          </button>
        </div>
        {pciWarning && (
          <div
            data-testid="vault-card-pci-warning"
            className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-2 text-[11px] text-rose-200"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{pciWarning}</span>
          </div>
        )}
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 p-5 text-center text-[11.5px] text-zinc-400">
            No tokenized cards stored yet.
          </div>
        ) : (
          items.map((card) => (
            <div
              key={card.id}
              data-testid="vault-card-row"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/12 px-3.5 py-2.5"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <CreditCard className="h-3.5 w-3.5 text-amber-400" />
                  <span className="font-semibold text-white">{card.nickname}</span>
                  <span className="text-[10.5px] text-zinc-300 font-mono-tabular">
                    {card.brand} •••• {card.last4} ({String(card.expiryMonth).padStart(2, '0')}/{card.expiryYear})
                  </span>
                  {card.noForeignTxFee && (
                    <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-1.5 py-0.5 text-[9.5px] text-emerald-300">
                      0% FX
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-tabular text-zinc-400">
                  <span className="text-emerald-300">{String(card.tokenHandle)}</span>
                  {card.rewardMultipliers.map((m, idx) => (
                    <span key={idx} className="text-amber-200">{m.multiplier}x {m.category}</span>
                  ))}
                  {card.annualCredits.map((c, idx) => (
                    <span key={idx} className="text-emerald-300">{c.label}: ${c.remainingUsd}</span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Delete ${card.nickname}`}
                onClick={() => deleteVaultItem(card.id)}
                className="rounded-lg bg-white/[0.06] hover:bg-rose-500/25 p-1.5 text-zinc-400 hover:text-rose-200 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
});
