import React, { useMemo } from 'react';
import { Award, CalendarClock, Filter, KeyRound, Layers, Wallet } from 'lucide-react';
import { computeVoMemberConsoleState } from '@oasis/shared';
import { useGovernanceUiStore } from '../../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../../state/useLayer4Store';
import { useSpatialStore } from '../../../state/useSpatialStore';

export const VoMemberConsole = React.memo(function VoMemberConsole() {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const setFocusedItem = useSpatialStore((s) => s.setFocusedItem);
  const setToast = useSpatialStore((s) => s.setToast);

  const l4Ctx = useLayer4Store((s) => s.contexts[activeTripId]);
  const getContext = useLayer4Store((s) => s.getContext);
  const setPartnerScopeMode = useLayer4Store((s) => s.setPartnerScopeMode);
  const setLoyaltyWalletOpen = useLayer4Store((s) => s.setLoyaltyWalletOpen);
  const setGuideHighlights = useGovernanceUiStore((s) => s.setGuideHighlights);

  const wallet = (l4Ctx ?? getContext(activeTripId)).wallet;
  const state = useMemo(() => computeVoMemberConsoleState(wallet, items), [items, wallet]);

  const { fifoSurvival } = state;
  const totalPts = Math.max(1, fifoSurvival.totalAvailablePoints);
  const pct = (n: number) => Math.max(4, Math.round((n / totalPts) * 100));

  const handleFilterSunThuBridge = () => {
    setPartnerScopeMode('member_portfolio_only');
    setGuideHighlights(
      state.sunThuBridgeItems.slice(0, 4).map((i) => i.id),
      'Ring 1 Sun–Thu Club Points + Ring 2 Weekend Bonvoy Bridge',
    );
    setToast('Filtered Ring 1–2: Sun–Thu Villa Points + Weekend Bridge');
  };

  return (
    <div data-testid="vo-member-console" className="space-y-3.5 text-[11.5px]">
      {/* Tier Badge & Banking Cliff Countdown */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white text-[12.5px]">
            <Award className="h-4 w-4 text-amber-400" /> MVC Abound · {state.effectiveTierId}
          </span>
          <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-amber-200">
            {state.linkedHotelTier.replace(/_/g, ' ')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono-tabular text-[10.5px]">
          <div className="rounded-xl bg-[#090A0F]/90 border border-amber-400/30 p-2.5">
            <div className="text-zinc-400 flex items-center gap-1">
              <CalendarClock className="h-3 w-3 text-amber-400" /> Banking Cliff
            </div>
            <div className="text-[13px] font-bold text-amber-200 mt-0.5">
              {state.bankingDeadlineDays}d window · {state.holdingAccountWindowDays}d hold
            </div>
          </div>
          <div className="rounded-xl bg-[#090A0F]/90 border border-rose-400/30 p-2.5">
            <div className="text-zinc-400">Urgent Expiring FIFO</div>
            <div className="text-[13px] font-bold text-rose-200 mt-0.5">
              {fifoSurvival.urgentExpiringPoints.toLocaleString()} pts (${fifoSurvival.duesValueAtRiskUsd})
            </div>
          </div>
        </div>
      </section>

      {/* FIFO Point-Bucket Survival Bar: Holding -> Banked -> Current -> Borrow */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-white text-[12px]">
            FIFO Point-Bucket Survival (Holding → Banked → Current → Borrow)
          </span>
          <span className="font-mono-tabular text-[10.5px] text-amber-300 font-bold">
            {fifoSurvival.totalAvailablePoints.toLocaleString()} pts
          </span>
        </div>

        <div
          data-testid="vo-fifo-survival-bar"
          className="flex h-3 w-full overflow-hidden rounded-full bg-[#090A0F] border border-white/12 p-0.5 gap-0.5"
        >
          <div style={{ width: `${pct(fifoSurvival.holdingAccount)}%` }} className="rounded-l-full bg-rose-400" title="1. Holding Account" />
          <div style={{ width: `${pct(fifoSurvival.bankedExpiring)}%` }} className="bg-amber-400" title="2. Banked Expiring" />
          <div style={{ width: `${pct(fifoSurvival.currentUseYear)}%` }} className="bg-emerald-400" title="3. Current Use Year" />
          <div style={{ width: `${pct(fifoSurvival.borrowableNextYear)}%` }} className="rounded-r-full bg-sky-400" title="4. Borrow Next Year" />
        </div>

        <div className="grid grid-cols-4 gap-1.5 font-mono-tabular text-[10px]">
          <div className="rounded-lg bg-[#090A0F]/85 border border-rose-400/30 p-1.5">
            <div className="text-rose-300 font-semibold">1. Holding</div>
            <div className="text-white font-bold">{fifoSurvival.holdingAccount.toLocaleString()}</div>
          </div>
          <div className="rounded-lg bg-[#090A0F]/85 border border-amber-400/30 p-1.5">
            <div className="text-amber-300 font-semibold">2. Banked</div>
            <div className="text-white font-bold">{fifoSurvival.bankedExpiring.toLocaleString()}</div>
          </div>
          <div className="rounded-lg bg-[#090A0F]/85 border border-emerald-400/30 p-1.5">
            <div className="text-emerald-300 font-semibold">3. Current</div>
            <div className="text-white font-bold">{fifoSurvival.currentUseYear.toLocaleString()}</div>
          </div>
          <div className="rounded-lg bg-[#090A0F]/85 border border-sky-400/30 p-1.5">
            <div className="text-sky-300 font-semibold">4. Borrow</div>
            <div className="text-white font-bold">{fifoSurvival.borrowableNextYear.toLocaleString()}</div>
          </div>
        </div>

        <button
          type="button"
          data-testid="vo-sun-thu-bridge-btn"
          onClick={handleFilterSunThuBridge}
          className="oasis-amber-btn w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[11.5px] cursor-pointer"
        >
          <Filter className="h-3.5 w-3.5" /> Filter Sun–Thu Points + Weekend Bridge
        </button>
      </section>

      {/* Lock-Off Inventory, II/RCI Exchange Tags & Full Wallet Launcher */}
      <section className="rounded-2xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-200">
            <KeyRound className="h-3 w-3" /> {state.lockOffUnitCount} 2BR Lock-Off Villas Live
          </span>
          <div className="flex flex-wrap gap-1">
            {state.exchangeNetworkTags.map((tag) => (
              <span key={tag} className="rounded-full bg-white/[0.07] border border-white/12 px-2 py-0.5 text-[9.5px] font-mono-tabular text-zinc-300">
                <Layers className="inline h-2.5 w-2.5 mr-0.5 text-sky-300" />
                {tag}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          {state.sunThuBridgeItems.slice(0, 3).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFocusedItem(item.id, 3)}
              className="w-full flex items-center justify-between rounded-xl bg-[#090A0F]/85 hover:bg-white/[0.06] border border-white/12 px-3 py-1.5 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-white text-[11.5px]">{item.title}</div>
                <div className="text-[10px] text-zinc-400">Ring {item.ring} · {item.location}</div>
              </div>
              <span className="font-mono-tabular text-[11px] font-bold text-amber-300 shrink-0">
                ${item.effectiveCost} eff
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          data-testid="vo-open-full-wallet-btn"
          onClick={() => setLoyaltyWalletOpen(true)}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 py-2 text-[11.5px] font-semibold text-white cursor-pointer"
        >
          <Wallet className="h-3.5 w-3.5 text-amber-400" /> Open Full MVC Wallet
        </button>
      </section>
    </div>
  );
});
