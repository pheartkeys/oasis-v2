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
      <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 text-[12px] text-emerald-800">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
        <span>
          <strong>PCI-Tokenized Only:</strong> Stores opaque <code>tok_oasis_card_*</code> handles,
          last-4 metadata, multipliers, and statement credits. Raw PAN &amp; CVV are strictly rejected.
        </span>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="text-[12px] font-semibold text-ink">Add Tokenized Payment Card</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            data-testid="vault-card-nickname-input"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="Nickname (e.g. Sapphire Reserve)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <select
            aria-label="Card Brand"
            value={brand}
            onChange={(e) => setBrand(e.target.value as VaultCardBrand)}
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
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
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 font-mono-tabular text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <input type="number" min={1} max={12} value={expiryMonth} onChange={(e) => setExpiryMonth(e.target.value)} placeholder="MM" className="rounded-xl bg-surface border border-line px-2 py-1.5 font-mono-tabular text-[12px] text-ink outline-none" />
          <input type="number" min={2025} max={2040} value={expiryYear} onChange={(e) => setExpiryYear(e.target.value)} placeholder="YYYY" className="rounded-xl bg-surface border border-line px-2 py-1.5 font-mono-tabular text-[12px] text-ink outline-none" />
          <input type="text" value={billingZip} onChange={(e) => setBillingZip(e.target.value)} placeholder="Billing ZIP" className="rounded-xl bg-surface border border-line px-2 py-1.5 font-mono-tabular text-[12px] text-ink outline-none" />
          <input type="text" value={rewardCat} onChange={(e) => setRewardCat(e.target.value)} placeholder="Bonus cat" className="rounded-xl bg-surface border border-line px-2 py-1.5 text-[12px] text-ink outline-none" />
          <input type="number" min={1} max={15} step={0.5} value={rewardMult} onChange={(e) => setRewardMult(e.target.value)} placeholder="Mult x" className="rounded-xl bg-surface border border-line px-2 py-1.5 font-mono-tabular text-[12px] text-ink outline-none" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input type="text" value={creditLabel} onChange={(e) => setCreditLabel(e.target.value)} placeholder="Annual credit label" className="w-40 rounded-xl bg-surface border border-line px-2.5 py-1 text-[12px] text-ink outline-none" />
            <input type="number" min={0} value={creditUsd} onChange={(e) => setCreditUsd(e.target.value)} placeholder="Credit $" className="w-20 rounded-xl bg-surface border border-line px-2 py-1 font-mono-tabular text-[12px] text-ink outline-none" />
            <label className="inline-flex items-center gap-1.5 text-[12px] text-ink-soft cursor-pointer">
              <input type="checkbox" checked={noForeignTxFee} onChange={(e) => setNoForeignTxFee(e.target.checked)} className="accent-coral" />
              No FX Fee
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            data-testid="vault-card-add-btn"
            className="inline-flex items-center gap-1 btn-primary rounded-full px-3.5 py-1.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Tokenize &amp; Save
          </button>
        </div>
        {pciWarning && (
          <div
            data-testid="vault-card-pci-warning"
            className="flex items-center gap-2 rounded-xl bg-rose-100 border border-rose-300 px-3 py-2 text-[12px] text-rose-800"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{pciWarning}</span>
          </div>
        )}
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-5 text-center text-[13px] text-muted">
            No tokenized cards stored yet.
          </div>
        ) : (
          items.map((card) => (
            <div
              key={card.id}
              data-testid="vault-card-row"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface border border-line px-3.5 py-2.5"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <CreditCard className="h-3.5 w-3.5 text-ink-soft" />
                  <span className="font-semibold text-ink">{card.nickname}</span>
                  <span className="text-[12px] text-ink-soft font-mono-tabular">
                    {card.brand} •••• {card.last4} ({String(card.expiryMonth).padStart(2, '0')}/{card.expiryYear})
                  </span>
                  {card.noForeignTxFee && (
                    <span className="rounded-full bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 text-[11px] text-emerald-800">
                      0% FX
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-muted">
                  <span className="text-emerald-800">{String(card.tokenHandle)}</span>
                  {card.rewardMultipliers.map((m, idx) => (
                    <span key={idx} className="text-ink">{m.multiplier}x {m.category}</span>
                  ))}
                  {card.annualCredits.map((c, idx) => (
                    <span key={idx} className="text-emerald-800">{c.label}: ${c.remainingUsd}</span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Delete ${card.nickname}`}
                onClick={() => deleteVaultItem(card.id)}
                className="rounded-full bg-sunk hover:bg-rose-100 p-1.5 text-muted hover:text-rose-800 cursor-pointer"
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
