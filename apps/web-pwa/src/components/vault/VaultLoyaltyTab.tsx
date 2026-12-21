import React, { useState } from 'react';
import { Award, CalendarClock, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { VaultLoyaltyItem } from '@oasis/shared';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';

interface VaultLoyaltyTabProps {
  items: VaultLoyaltyItem[];
}

export const VaultLoyaltyTab = React.memo(function VaultLoyaltyTab({ items }: VaultLoyaltyTabProps) {
  const addLoyaltyItem = useAuthVaultStore((s) => s.addLoyaltyItem);
  const deleteVaultItem = useAuthVaultStore((s) => s.deleteVaultItem);

  const [programName, setProgramName] = useState('');
  const [memberNumber, setMemberNumber] = useState('');
  const [pointsBalance, setPointsBalance] = useState('120000');
  const [eliteTier, setEliteTier] = useState('Titanium');
  const [freeNightAwards, setFreeNightAwards] = useState('1');
  const [cliffDate, setCliffDate] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!programName.trim() || !memberNumber.trim()) return;
    setBusy(true);
    try {
      await addLoyaltyItem({
        programName: programName.trim(),
        memberNumber: memberNumber.trim(),
        pointsBalance: Number(pointsBalance) || 0,
        eliteTier: eliteTier.trim() || 'Member',
        freeNightAwards: Number(freeNightAwards) || 0,
        expirationCliffDate: cliffDate.trim() || undefined,
      });
      setProgramName('');
      setMemberNumber('');
      setCliffDate('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="vault-loyalty-tab" className="space-y-4">
      <form onSubmit={handleAdd} className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-white">Add Loyalty Program</span>
          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300 font-semibold">
            <Sparkles className="h-3 w-3" /> Syncs to Effective Cost &amp; Watchers
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            data-testid="vault-loyalty-program-input"
            value={programName}
            onChange={(e) => setProgramName(e.target.value)}
            placeholder="Program (e.g. Marriott Bonvoy, Hyatt)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <input
            type="text"
            required
            data-testid="vault-loyalty-member-input"
            value={memberNumber}
            onChange={(e) => setMemberNumber(e.target.value)}
            placeholder="Member # (e.g. 94820112)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-white placeholder:text-zinc-500 outline-none"
          />
          <input
            type="text"
            required
            data-testid="vault-loyalty-tier-input"
            value={eliteTier}
            onChange={(e) => setEliteTier(e.target.value)}
            placeholder="Elite Tier (Titanium / Globalist)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-amber-200 placeholder:text-zinc-500 outline-none"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="number"
            min={0}
            required
            data-testid="vault-loyalty-points-input"
            value={pointsBalance}
            onChange={(e) => setPointsBalance(e.target.value)}
            placeholder="Points Balance"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-white outline-none"
          />
          <input
            type="number"
            min={0}
            data-testid="vault-loyalty-fna-input"
            value={freeNightAwards}
            onChange={(e) => setFreeNightAwards(e.target.value)}
            placeholder="Free Night Awards"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-white outline-none"
          />
          <input
            type="date"
            data-testid="vault-loyalty-cliff-input"
            value={cliffDate}
            onChange={(e) => setCliffDate(e.target.value)}
            aria-label="Points expiration cliff date"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11px] text-zinc-200 outline-none"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            data-testid="vault-loyalty-add-btn"
            className="inline-flex items-center gap-1 oasis-amber-btn rounded-xl px-3.5 py-1.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Save &amp; Sync Program
          </button>
        </div>
      </form>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 p-5 text-center text-[11.5px] text-zinc-400">
            No loyalty programs stored yet. Add Marriott Bonvoy or World of Hyatt to sync Effective Cost and Wallet tiers.
          </div>
        ) : (
          items.map((loy) => {
            const estUsd = Math.round(
              loy.pointsBalance * (loy.programName.toLowerCase().includes('hyatt') ? 0.018 : 0.0085) +
                loy.freeNightAwards * 350,
            );
            return (
              <div
                key={loy.id}
                data-testid="vault-loyalty-row"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/12 px-3.5 py-2.5"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Award className="h-3.5 w-3.5 text-amber-400" />
                    <span className="font-semibold text-white">{loy.programName}</span>
                    <span className="rounded-full bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      {loy.eliteTier}
                    </span>
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-emerald-300">
                      ~${estUsd.toLocaleString()} value
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono-tabular text-zinc-400">
                    <span>#{loy.memberNumber}</span>
                    <span>· {loy.pointsBalance.toLocaleString()} pts</span>
                    <span>· {loy.freeNightAwards} FNA</span>
                    {loy.expirationCliffDate && (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <CalendarClock className="h-3 w-3" /> Cliff {loy.expirationCliffDate}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${loy.programName}`}
                  onClick={() => deleteVaultItem(loy.id)}
                  className="rounded-lg bg-white/[0.06] hover:bg-rose-500/25 p-1.5 text-zinc-400 hover:text-rose-200 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
