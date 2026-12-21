import React, { useState } from 'react';
import { AlertTriangle, Copy, Gift, Plus, Trash2 } from 'lucide-react';
import type { VaultGiftCardItem } from '@oasis/shared';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';

interface VaultGiftCardsTabProps {
  items: VaultGiftCardItem[];
}

function DeterministicBarcodeSvg({ value }: { value: string }) {
  const seed = value || 'OASISGC';
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 4;
  for (let i = 0; i < 28; i++) {
    const code = seed.charCodeAt(i % seed.length) + i * 17;
    const w = (code % 3) + 1;
    if (code % 2 === 0 || i % 3 === 0) bars.push({ x: cursor, w });
    cursor += w + 2;
  }
  return (
    <svg
      width="112"
      height="26"
      viewBox={`0 0 ${Math.max(112, cursor + 4)} 26`}
      aria-label={`Barcode ${seed}`}
      className="rounded bg-white px-1 py-0.5 shrink-0"
    >
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y={2} width={b.w} height={22} fill="#090A0F" />
      ))}
    </svg>
  );
}

function getExpiryStatus(expiresAt?: string): { expired: boolean; soon: boolean; label: string } | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt);
  if (Number.isNaN(ms)) return null;
  const days = Math.ceil((ms - Date.now()) / (24 * 60 * 60 * 1000));
  if (days < 0) return { expired: true, soon: false, label: `Expired (${expiresAt})` };
  if (days <= 60) return { expired: false, soon: true, label: `Expires in ${days}d` };
  return { expired: false, soon: false, label: `Exp ${expiresAt}` };
}

export const VaultGiftCardsTab = React.memo(function VaultGiftCardsTab({ items }: VaultGiftCardsTabProps) {
  const addGiftCardItem = useAuthVaultStore((s) => s.addGiftCardItem);
  const deleteVaultItem = useAuthVaultStore((s) => s.deleteVaultItem);
  const copySecretWithAutoClear = useAuthVaultStore((s) => s.copySecretWithAutoClear);

  const [merchant, setMerchant] = useState('');
  const [faceValue, setFaceValue] = useState('500');
  const [remainingBalance, setRemainingBalance] = useState('500');
  const [maskedCode, setMaskedCode] = useState('');
  const [pin, setPin] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!merchant.trim() || !maskedCode.trim()) return;
    setBusy(true);
    try {
      const rem = Number(remainingBalance) || 0;
      const face = Math.max(rem, Number(faceValue) || rem);
      await addGiftCardItem({
        merchant: merchant.trim(),
        faceValueUsd: face,
        remainingBalanceUsd: rem,
        maskedCode: maskedCode.trim(),
        encryptedPin: pin.trim() || undefined,
        expiresAt: expiresAt.trim() || undefined,
      });
      setMerchant('');
      setMaskedCode('');
      setPin('');
      setExpiresAt('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="vault-gift-cards-tab" className="space-y-4">
      <form onSubmit={handleAdd} className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-white">Add Travel Gift Card</span>
          <span className="text-[10px] text-emerald-300 font-semibold">Live Effective Cost Netting</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            data-testid="vault-gc-merchant-input"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            placeholder="Merchant (e.g. Marriott, Hyatt, Airbnb)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <input
            type="number"
            min={0}
            required
            data-testid="vault-gc-face-input"
            value={faceValue}
            onChange={(e) => setFaceValue(e.target.value)}
            placeholder="Face Value ($)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-white outline-none"
          />
          <input
            type="number"
            min={0}
            required
            data-testid="vault-gc-balance-input"
            value={remainingBalance}
            onChange={(e) => setRemainingBalance(e.target.value)}
            placeholder="Remaining Balance ($)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-emerald-300 outline-none focus:border-emerald-400/60"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            data-testid="vault-gc-code-input"
            value={maskedCode}
            onChange={(e) => setMaskedCode(e.target.value)}
            placeholder="Masked code (e.g. MRRT-••••-8821)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-white placeholder:text-zinc-500 outline-none"
          />
          <input
            type="password"
            data-testid="vault-gc-pin-input"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Optional PIN (encrypted)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-white placeholder:text-zinc-500 outline-none"
          />
          <input
            type="date"
            data-testid="vault-gc-expiry-input"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            aria-label="Gift card expiration date"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11px] text-zinc-200 outline-none"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            data-testid="vault-gc-add-btn"
            className="inline-flex items-center gap-1 oasis-amber-btn rounded-xl px-3.5 py-1.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Gift Card &amp; Apply Offset
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 p-5 text-center text-[11.5px] text-zinc-400">
            No gift cards stored yet. Add a Marriott, Hyatt, or Airbnb card to reduce canvas Effective Cost live.
          </div>
        ) : (
          items.map((gc) => {
            const exp = getExpiryStatus(gc.expiresAt);
            return (
              <div
                key={gc.id}
                data-testid="vault-gc-row"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/45 border border-white/12 px-3.5 py-2.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Gift className="h-3.5 w-3.5 text-amber-400" />
                    <span className="font-semibold text-white">{gc.merchant}</span>
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 font-mono-tabular text-[10.5px] font-bold text-emerald-300">
                      -${gc.remainingBalanceUsd} Effective Cost
                    </span>
                    <span className="text-[10px] text-zinc-400 font-mono-tabular">
                      Face ${gc.faceValueUsd}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono-tabular text-zinc-400">
                    <span>{gc.maskedCode}</span>
                    {exp && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] ${
                          exp.expired
                            ? 'bg-rose-500/20 text-rose-200'
                            : exp.soon
                              ? 'bg-amber-400/20 text-amber-200'
                              : 'bg-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {(exp.expired || exp.soon) && <AlertTriangle className="h-2.5 w-2.5" />}
                        {exp.label}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <DeterministicBarcodeSvg value={gc.barcodeValue} />
                  <button
                    type="button"
                    onClick={() => copySecretWithAutoClear(gc.encryptedPin || gc.maskedCode, `${gc.merchant} code`)}
                    className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-zinc-200 cursor-pointer"
                    title="Copy code/PIN (30s auto-clear)"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${gc.merchant}`}
                    onClick={() => deleteVaultItem(gc.id)}
                    className="rounded-lg bg-white/[0.06] hover:bg-rose-500/25 p-1.5 text-zinc-400 hover:text-rose-200 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
