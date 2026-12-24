import React, { useMemo, useState } from 'react';
import { AlertTriangle, Bell, CreditCard, Layers, ShieldCheck, Sparkles, Wallet, X } from 'lucide-react';
import {
  BUILTIN_PARTNER_CARTRIDGES, computeEffectiveCostBreakdown, computeMvcFifoBurnPlan, DEFAULT_LOYALTY_WALLET,
  evaluateBonvoyConversionDilution, getMvcTierRule, MVC_ABOUND_CARTRIDGE, stackPartnerCartridges,
  type AboundTierId, type LoyaltyWalletProfile,
} from '@oasis/shared';
import { useLayer10Store } from '../../state/useLayer10Store';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const BONVOY_TIERS: ReadonlyArray<LoyaltyWalletProfile['marriottBonvoyTier']> = ['None', 'Silver', 'Gold', 'Platinum', 'Titanium', 'Ambassador'];
const HYATT_TIERS: ReadonlyArray<LoyaltyWalletProfile['hyattTier']> = ['None', 'Discoverist', 'Explorist', 'Globalist'];
const AIR_TIERS: ReadonlyArray<LoyaltyWalletProfile['airlineEliteTier']> = ['None', 'Silver', 'Gold', 'Platinum', 'Executive'];

export const LoyaltyWalletModal = React.memo(function LoyaltyWalletModal() {
  const open = useLayer4Store((s) => s.loyaltyWalletOpen);
  const setLoyaltyWalletOpen = useLayer4Store((s) => s.setLoyaltyWalletOpen);
  const updateWallet = useLayer4Store((s) => s.updateWallet);
  const setPartnerScopeMode = useLayer4Store((s) => s.setPartnerScopeMode);

  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const focusedItemId = useSpatialStore((s) => s.focusedItemId);
  const ctx = useLayer4Store((s) => s.contexts[activeTripId]);

  const [tab, setTab] = useState<'cards' | 'mvc' | 'stack'>('cards');
  const [convertClubPts, setConvertClubPts] = useState(2500);
  const activeCartridges = useLayer10Store((s) => s.activeCartridges);
  const customCartridges = useLayer10Store((s) => s.customCartridges);
  const toggleCartridge = useLayer10Store((s) => s.toggleCartridge);
  const setCartridgeTier = useLayer10Store((s) => s.setCartridgeTier);
  const allCartridges = useMemo(() => [...BUILTIN_PARTNER_CARTRIDGES, ...customCartridges], [customCartridges]);

  const wallet = ctx?.wallet ?? DEFAULT_LOYALTY_WALLET;
  const scopeMode = ctx?.partnerScopeMode ?? 'all_market_enriched';
  const watchers = ctx?.watcherAlerts ?? [];
  const previewItem = useMemo(() => items.find((i) => i.id === focusedItemId) ?? items[0], [focusedItemId, items]);
  const breakdown = useMemo(() => (previewItem ? computeEffectiveCostBreakdown(previewItem, wallet) : null), [previewItem, wallet]);

  const mvcTier: AboundTierId = wallet.mvcAboundTier ?? 'Reserve';
  const tierRule = useMemo(() => getMvcTierRule(mvcTier), [mvcTier]);
  const buckets = wallet.mvcPointBuckets ?? DEFAULT_LOYALTY_WALLET.mvcPointBuckets!;

  const fifoPlan = useMemo(
    () => computeMvcFifoBurnPlan({
      tierId: mvcTier, totalPointsRequired: 4200, pointBuckets: buckets, daysUntilCheckIn: 45,
      developerQualifying: wallet.mvcDeveloperQualifying ?? true, daysUntilUseYearEnd: 48,
    }),
    [buckets, mvcTier, wallet.mvcDeveloperQualifying],
  );
  const dilution = useMemo(() => evaluateBonvoyConversionDilution(mvcTier, convertClubPts), [convertClubPts, mvcTier]);
  const stacked = useMemo(
    () => (previewItem ? stackPartnerCartridges({ item: previewItem, wallet, activeCartridges, customCartridges }) : null),
    [activeCartridges, customCartridges, previewItem, wallet],
  );

  if (!open) return null;
  const feePerPt = MVC_ABOUND_CARTRIDGE.valuationBaselines.maintenanceFeePerPoint;

  return (
    <div role="dialog" aria-modal="true" aria-label="Loyalty Wallet and MVC Abound Cartridge" data-testid="loyalty-wallet-modal"
      onClick={() => setLoyaltyWalletOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[860px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px] bg-surface backdrop-blur-2xl border border-line shadow-panel text-[13px]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setTab('cards')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold cursor-pointer ${tab === 'cards' ? 'bg-on text-on-ink' : 'bg-ink/[0.06] text-ink-soft hover:text-ink'}`}
            >
              <CreditCard className="h-3.5 w-3.5" /> Cards and status
            </button>
            <button type="button" onClick={() => setTab('mvc')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold cursor-pointer ${tab === 'mvc' ? 'bg-on text-on-ink' : 'bg-ink/[0.06] text-ink-soft hover:text-ink'}`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Vacation club
            </button>
            <button type="button" data-testid="wallet-tab-stack" onClick={() => setTab('stack')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold cursor-pointer ${tab === 'stack' ? 'bg-on text-on-ink' : 'bg-ink/[0.06] text-ink-soft hover:text-ink'}`}
            >
              <Layers className="h-3.5 w-3.5" /> All programs ({allCartridges.length})
            </button>
          </div>
          <button type="button" aria-label="Close loyalty wallet" onClick={() => setLoyaltyWalletOpen(false)} className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          {tab === 'cards' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between rounded-xl bg-surface border border-line p-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-ink">Chase Sapphire Reserve</div>
                    <div className="text-[12px] text-muted">$300 travel credit a year</div>
                  </div>
                  <input type="checkbox" checked={wallet.hasChaseSapphireReserve} onChange={(e) => updateWallet({ hasChaseSapphireReserve: e.target.checked })} className="accent-coral h-4 w-4" />
                </label>
                <label className="flex items-center justify-between rounded-xl bg-surface border border-line p-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-ink">Amex Platinum (FHR)</div>
                    <div className="text-[12px] text-muted">$200 hotel credit, $100 at the property, daily breakfast</div>
                  </div>
                  <input type="checkbox" checked={wallet.hasAmexPlatinum} onChange={(e) => updateWallet({ hasAmexPlatinum: e.target.checked })} className="accent-coral h-4 w-4" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
                  <span className="text-[12px] text-muted">Marriott Bonvoy status</span>
                  <select value={wallet.marriottBonvoyTier} onChange={(e) => updateWallet({ marriottBonvoyTier: e.target.value as LoyaltyWalletProfile['marriottBonvoyTier'] })} className="bg-surface text-ink rounded-lg px-2 py-1 border border-line">
                    {BONVOY_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
                  <span className="text-[12px] text-muted">World of Hyatt status</span>
                  <select value={wallet.hyattTier} onChange={(e) => updateWallet({ hyattTier: e.target.value as LoyaltyWalletProfile['hyattTier'] })} className="bg-surface text-ink rounded-lg px-2 py-1 border border-line">
                    {HYATT_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
                  <span className="text-[12px] text-muted">Airline status</span>
                  <select value={wallet.airlineEliteTier} onChange={(e) => updateWallet({ airlineEliteTier: e.target.value as LoyaltyWalletProfile['airlineEliteTier'] })} className="bg-surface text-ink rounded-lg px-2 py-1 border border-line">
                    {AIR_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5 font-mono-tabular">
                <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
                  <span className="font-sans text-[12px] text-muted">Bonvoy points</span>
                  <input type="number" value={wallet.bonvoyPointsBalance} onChange={(e) => updateWallet({ bonvoyPointsBalance: Math.max(0, Number(e.target.value) || 0) })} className="bg-surface text-ink rounded-lg px-2 py-1 border border-line" />
                </label>
                <label className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
                  <span className="font-sans text-[12px] text-muted">Free nights (up to 85k)</span>
                  <input type="number" value={wallet.bonvoyFnaCount} onChange={(e) => updateWallet({ bonvoyFnaCount: Math.max(0, Number(e.target.value) || 0) })} className="bg-surface text-ink rounded-lg px-2 py-1 border border-line" />
                </label>
              </div>

              {breakdown && previewItem && (
                <div className="rounded-2xl bg-surface border border-line-strong p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink flex items-center gap-1.5">
                      <Wallet className="h-4 w-4 text-ink-soft" /> Example: {previewItem.title}
                    </span>
                    <span className="font-mono-tabular text-[16px] font-bold text-emerald-800">
                      ${breakdown.netEffectiveCost.toLocaleString()} after perks (saves ${breakdown.savingsTotal.toLocaleString()})
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2 font-mono-tabular text-[12px] text-ink-soft">
                    <div>List price: ${breakdown.retailPrice}</div><div>Local fee: +${breakdown.mandatoryLocalFee}</div>
                    <div>Card credits: -${breakdown.cardCreditOffset}</div><div>Status perks: -${breakdown.elitePerkValue}</div>
                    <div>Points: -${breakdown.pointsOrFnaOffset}</div>
                  </div>
                  {breakdown.notes.map((n) => <div key={n} className="text-[12px] text-ink-soft">• {n}</div>)}
                </div>
              )}
            </>
          ) : tab === 'mvc' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ink/[0.05] border border-line-strong p-3">
                <div>
                  <div className="font-semibold text-ink">What to show</div>
                  <div className="text-[12px] text-ink-soft">See everything with your member prices, or only places in your programs.</div>
                </div>
                <div className="flex items-center gap-1">
                  {([['all_market_enriched', 'Everything'], ['member_portfolio_only', 'Only my programs']] as const).map(([m, label]) => (
                    <button key={m} type="button" onClick={() => setPartnerScopeMode(m)}
                      className={`rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer ${scopeMode === m ? 'bg-on text-on-ink' : 'bg-surface text-ink-soft border border-line'}`}
                    >{label}</button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {MVC_ABOUND_CARTRIDGE.tiers.map((t) => (
                      <button key={t.tierId} type="button" onClick={() => updateWallet({ mvcAboundTier: t.tierId })}
                        className={`rounded-full px-2.5 py-1 text-[12px] font-semibold border cursor-pointer ${mvcTier === t.tierId ? 'bg-on text-on-ink border-transparent' : 'bg-surface text-ink-soft border-line'}`}
                      >{t.tierId.replace('_', ' ')}</button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[12px] text-ink cursor-pointer">
                    <input type="checkbox" checked={wallet.mvcDeveloperQualifying ?? true} onChange={(e) => updateWallet({ mvcDeveloperQualifying: e.target.checked })} className="accent-coral" />
                    Developer-Qualifying
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono-tabular text-[12px]">
                  <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-ink">Linked: {tierRule.linkedHotelTier}</span>
                  <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-ink">Bank Deadline: {tierRule.bankingDeadlineDaysBeforeUseYearEnd}d prior</span>
                  <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-ink">Holding Window: &lt;={tierRule.holdingAccountWindowDays}d</span>
                  <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-emerald-800">Owner Cash Disc: {tierRule.ownerCashRentalDiscountPercent.min}–{tierRule.ownerCashRentalDiscountPercent.max}%</span>
                  <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-sky-800">Last-Min Pts Disc: {tierRule.lastMinuteDiscountPercent}% (&lt;={tierRule.lastMinuteDiscountWindowDays}d)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
                {([['holdingAccount', 'Use first: holding'], ['bankedExpiring', 'Then: banked'], ['currentUseYear', 'Then: this year'], ['borrowableNextYear', 'Last: next year']] as const).map(([key, label]) => (
                  <label key={key} className="rounded-xl bg-surface border border-line p-2.5 flex flex-col gap-1">
                    <span className="font-sans text-[11px] text-muted">{label}</span>
                    <input type="number" value={buckets[key] ?? 0} onChange={(e) => updateWallet({ mvcPointBuckets: { [key]: Math.max(0, Number(e.target.value) || 0) } })} className="bg-surface text-ink rounded-lg px-2 py-1 border border-line" />
                  </label>
                ))}
              </div>

              <div className="rounded-xl bg-surface border border-line p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    Which points to use first (example: 4,200 points, ${feePerPt} dues each)
                  </span>
                  <span className="font-mono-tabular text-ink font-semibold">
                    {fifoPlan.netPointsRequired.toLocaleString()} net pts (${fifoPlan.duesEquivalentUsd.toLocaleString()} dues)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5 font-mono-tabular text-[12px]">
                  {fifoPlan.steps.map((s) => {
                    const labelMap: Record<string, string> = {
                      holdingAccount: '1. Holding',
                      bankedExpiring: '2. Banked',
                      currentUseYearPastBanking: '3. Past-Bank',
                      currentUseYearBankable: '4. Use-Year',
                      ownerCashDiscountOrBorrow: '5. Cash/Borrow',
                    };
                    return (
                      <div key={s.bucket} className="rounded-lg bg-sunk border border-line p-2">
                        <div className="text-[11px] text-muted truncate">{labelMap[s.bucket] ?? s.bucket}</div>
                        <div className="font-bold text-ink">-{s.pointsBurned} pts</div>
                        <div className="text-muted">${s.duesEquivalentUsd.toFixed(2)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-rose-50 border border-rose-300 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-rose-700" />
                    If you convert to Bonvoy ({dilution.conversionRatio} to 1, up to {dilution.maxConversionPercent}%)
                  </span>
                  <input type="number" value={convertClubPts} onChange={(e) => setConvertClubPts(Math.max(0, Number(e.target.value) || 0))} className="w-28 bg-surface text-ink font-mono-tabular rounded-lg px-2 py-0.5 border border-line-strong" />
                </div>
                <div className="text-[12px] text-rose-800 font-mono-tabular">
                  {dilution.warningMessage ?? `Converts to ${dilution.bonvoyPointsReceived.toLocaleString()} Bonvoy pts ($${dilution.bonvoyValueUsd}).`}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[12px] font-semibold text-ink-soft flex items-center gap-1.5">
                  <Bell className="h-3.5 w-3.5 text-ink-soft" /> Live Proactive Portfolio Watchers ({watchers.length})
                </div>
                {watchers.map((w) => (
                  <div key={w.id} className="rounded-xl bg-surface border border-line px-3 py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{w.title}</div>
                      <div className="text-[12px] text-muted truncate">{w.detail}</div>
                    </div>
                    <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2.5 py-0.5 font-mono-tabular text-[12px] font-semibold text-ink shrink-0">
                      ${w.expectedValueUsd.toLocaleString()} · {w.actionLabel}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-ink/[0.05] border border-line-strong p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-ink">Use several programs together</div>
                  <div className="text-[12px] text-ink-soft">Turn on every membership you have. The same perk is never counted twice.</div>
                </div>
                {stacked && (
                  <span className="font-mono-tabular text-[14px] font-bold text-emerald-800">
                    Saves ${stacked.totalStackedSavingsUsd.toLocaleString()} ({stacked.activeOverlayIds.length} active)
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {allCartridges.map((c) => {
                  const sel = activeCartridges.find((a) => a.overlayId === c.overlayId);
                  const enabled = sel?.enabled === true;
                  const tierId = sel?.tierId ?? c.tiers[0]?.tierId ?? '';
                  return (
                    <div key={c.overlayId} className={`rounded-xl border p-3 space-y-2 ${enabled ? 'bg-ink/[0.05] border-line-strong' : 'bg-surface border-line'}`}>
                      <label className="flex items-start justify-between gap-2 cursor-pointer">
                        <div className="min-w-0">
                          <div className="font-semibold text-ink truncate">{c.brandName}</div>
                          <div className="text-[11px] font-mono-tabular text-muted truncate">{c.overlayId}</div>
                        </div>
                        <input
                          type="checkbox"
                          data-testid={`stack-toggle-${c.overlayId}`}
                          checked={enabled}
                          onChange={() => toggleCartridge(c.overlayId)}
                          className="accent-coral h-4 w-4 shrink-0 mt-0.5"
                        />
                      </label>
                      <select
                        value={tierId}
                        onChange={(e) => setCartridgeTier(c.overlayId, e.target.value)}
                        className="w-full rounded-lg bg-surface border border-line px-2 py-1 text-[12px] text-ink outline-none"
                      >
                        {c.tiers.map((t) => (
                          <option key={t.tierId} value={t.tierId}>{t.tierId.replace(/_/g, ' ')}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
              {stacked && previewItem && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-surface border border-emerald-300 p-3 space-y-1.5">
                    <div className="flex items-center justify-between font-semibold text-emerald-800">
                      <span>Perks you get ({stacked.appliedPerks.length})</span>
                      <span className="font-mono-tabular text-[12px] text-muted truncate max-w-[160px]">{previewItem.title}</span>
                    </div>
                    {stacked.appliedPerks.length === 0 ? (
                      <div className="text-[12px] text-muted">No active perks apply to this item yet.</div>
                    ) : stacked.appliedPerks.map((p) => (
                      <div key={p.sourceId} className="rounded-lg bg-sunk border border-line px-2.5 py-1.5 flex items-center justify-between gap-2 text-[12px]">
                        <div className="min-w-0">
                          <div className="text-ink font-medium truncate">{p.sourceLabel}</div>
                          <div className="text-muted font-mono-tabular text-[11px]">{p.slot}</div>
                        </div>
                        <span className="font-mono-tabular font-bold text-emerald-800 shrink-0">-${p.valueUsd}</span>
                      </div>
                    ))}
                  </div>
                  <div data-testid="stacked-superseded-perks" className="rounded-xl bg-surface border border-line-strong p-3 space-y-1.5">
                    <div className="font-semibold text-ink">
                      Not counted twice ({stacked.supersededPerks.length})
                    </div>
                    {stacked.supersededPerks.length === 0 ? (
                      <div className="text-[12px] text-muted">Turn on programs that overlap to see which perks cancel out.</div>
                    ) : stacked.supersededPerks.map((p) => (
                      <div key={`${p.sourceId}-sup`} className="rounded-lg bg-ink/[0.05] border border-line-strong px-2.5 py-1.5 text-[12px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-ink line-through truncate">{p.sourceLabel}</span>
                          <span className="font-mono-tabular text-ink shrink-0">-${p.valueUsd}</span>
                        </div>
                        <div className="text-[11px] text-muted truncate">
                          {p.slot} · Superseded by {p.supersededBy}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
