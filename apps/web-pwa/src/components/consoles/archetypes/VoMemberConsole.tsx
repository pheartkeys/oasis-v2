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
    setToast('Showing club and partner stays, cheapest midweek');
  };

  return (
    <div data-testid="vo-member-console" className="space-y-3.5 text-[13px]">
      {/* Tier Badge & Banking Cliff Countdown */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink text-[14px]">
            <Award className="h-4 w-4 text-ink-soft" /> MVC Abound · {state.effectiveTierId}
          </span>
          <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-ink">
            {state.linkedHotelTier.replace(/_/g, ' ')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono-tabular text-[12px]">
          <div className="rounded-xl bg-surface border border-line-strong p-2.5">
            <div className="text-muted flex items-center gap-1">
              <CalendarClock className="h-3 w-3 text-ink-soft" /> Banking Cliff
            </div>
            <div className="text-[14px] font-bold text-ink mt-0.5">
              {state.bankingDeadlineDays}d window · {state.holdingAccountWindowDays}d hold
            </div>
          </div>
          <div className="rounded-xl bg-surface border border-rose-300 p-2.5">
            <div className="text-muted">Urgent Expiring FIFO</div>
            <div className="text-[14px] font-bold text-rose-800 mt-0.5">
              {fifoSurvival.urgentExpiringPoints.toLocaleString()} pts (${fifoSurvival.duesValueAtRiskUsd})
            </div>
          </div>
        </div>
      </section>

      {/* FIFO Point-Bucket Survival Bar: Holding -> Banked -> Current -> Borrow */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink text-[13px]">
            FIFO Point-Bucket Survival (Holding → Banked → Current → Borrow)
          </span>
          <span className="font-mono-tabular text-[12px] text-ink font-bold">
            {fifoSurvival.totalAvailablePoints.toLocaleString()} pts
          </span>
        </div>

        <div
          data-testid="vo-fifo-survival-bar"
          className="flex h-3 w-full overflow-hidden rounded-full bg-surface border border-line p-0.5 gap-0.5"
        >
          <div style={{ width: `${pct(fifoSurvival.holdingAccount)}%` }} className="rounded-l-full bg-rose-400" title="1. Holding Account" />
          <div style={{ width: `${pct(fifoSurvival.bankedExpiring)}%` }} className="bg-coral" title="2. Banked Expiring" />
          <div style={{ width: `${pct(fifoSurvival.currentUseYear)}%` }} className="bg-emerald-400" title="3. Current Use Year" />
          <div style={{ width: `${pct(fifoSurvival.borrowableNextYear)}%` }} className="rounded-r-full bg-sky-400" title="4. Borrow Next Year" />
        </div>

        <div className="grid grid-cols-4 gap-1.5 font-mono-tabular text-[11px]">
          <div className="rounded-lg bg-surface border border-rose-300 p-1.5">
            <div className="text-rose-800 font-semibold">1. Holding</div>
            <div className="text-ink font-bold">{fifoSurvival.holdingAccount.toLocaleString()}</div>
          </div>
          <div className="rounded-lg bg-surface border border-line-strong p-1.5">
            <div className="text-ink font-semibold">2. Banked</div>
            <div className="text-ink font-bold">{fifoSurvival.bankedExpiring.toLocaleString()}</div>
          </div>
          <div className="rounded-lg bg-surface border border-emerald-300 p-1.5">
            <div className="text-emerald-800 font-semibold">3. Current</div>
            <div className="text-ink font-bold">{fifoSurvival.currentUseYear.toLocaleString()}</div>
          </div>
          <div className="rounded-lg bg-surface border border-sky-300 p-1.5">
            <div className="text-sky-800 font-semibold">4. Borrow</div>
            <div className="text-ink font-bold">{fifoSurvival.borrowableNextYear.toLocaleString()}</div>
          </div>
        </div>

        <button
          type="button"
          data-testid="vo-sun-thu-bridge-btn"
          onClick={handleFilterSunThuBridge}
          className="btn-primary w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] cursor-pointer"
        >
          <Filter className="h-3.5 w-3.5" /> Filter Sun–Thu Points + Weekend Bridge
        </button>
      </section>

      {/* Lock-Off Inventory, II/RCI Exchange Tags & Full Wallet Launcher */}
      <section className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-800">
            <KeyRound className="h-3 w-3" /> {state.lockOffUnitCount} 2BR Lock-Off Villas Live
          </span>
          <div className="flex flex-wrap gap-1">
            {state.exchangeNetworkTags.map((tag) => (
              <span key={tag} className="rounded-full bg-ink/[0.06] border border-line px-2 py-0.5 text-[11px] font-mono-tabular text-ink-soft">
                <Layers className="inline h-2.5 w-2.5 mr-0.5 text-sky-800" />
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
              className="w-full flex items-center justify-between rounded-xl bg-surface hover:bg-sunk border border-line px-3 py-1.5 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold text-ink text-[13px]">{item.title}</div>
                <div className="text-[11px] text-muted">Ring {item.ring} · {item.location}</div>
              </div>
              <span className="font-mono-tabular text-[12px] font-bold text-ink shrink-0">
                ${item.effectiveCost} eff
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          data-testid="vo-open-full-wallet-btn"
          onClick={() => setLoyaltyWalletOpen(true)}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line-strong py-2 text-[13px] font-semibold text-ink cursor-pointer"
        >
          <Wallet className="h-3.5 w-3.5 text-ink-soft" /> Open Full MVC Wallet
        </button>
      </section>
    </div>
  );
});
