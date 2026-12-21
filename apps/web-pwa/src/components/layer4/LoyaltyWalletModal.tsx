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
      onClick={() => setLoyaltyWalletOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[860px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.7)] text-[12px]"
      >
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setTab('cards')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold cursor-pointer ${tab === 'cards' ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.07] text-zinc-300 hover:text-white'}`}
            >
              <CreditCard className="h-3.5 w-3.5" /> Cards &amp; Loyalty
            </button>
            <button type="button" onClick={() => setTab('mvc')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold cursor-pointer ${tab === 'mvc' ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.07] text-zinc-300 hover:text-white'}`}
            >
              <Sparkles className="h-3.5 w-3.5" /> MVC Abound · {MVC_ABOUND_CARTRIDGE.overlayId}
            </button>
            <button type="button" data-testid="wallet-tab-stack" onClick={() => setTab('stack')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold cursor-pointer ${tab === 'stack' ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.07] text-zinc-300 hover:text-white'}`}
            >
              <Layers className="h-3.5 w-3.5" /> Cartridge Stack ({allCartridges.length})
            </button>
          </div>
          <button type="button" aria-label="Close loyalty wallet" onClick={() => setLoyaltyWalletOpen(false)} className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          {tab === 'cards' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between rounded-xl bg-black/45 border border-white/12 p-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-white">Chase Sapphire Reserve</div>
                    <div className="text-[11px] text-zinc-400">$300 annual travel statement credit</div>
                  </div>
                  <input type="checkbox" checked={wallet.hasChaseSapphireReserve} onChange={(e) => updateWallet({ hasChaseSapphireReserve: e.target.checked })} className="accent-amber-400 h-4 w-4" />
                </label>
                <label className="flex items-center justify-between rounded-xl bg-black/45 border border-white/12 p-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-white">Amex Platinum (FHR)</div>
                    <div className="text-[11px] text-zinc-400">$200 FHR credit + $100 prop + daily breakfast</div>
                  </div>
                  <input type="checkbox" checked={wallet.hasAmexPlatinum} onChange={(e) => updateWallet({ hasAmexPlatinum: e.target.checked })} className="accent-amber-400 h-4 w-4" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                  <span className="text-[10.5px] text-zinc-400">Marriott Bonvoy Tier</span>
                  <select value={wallet.marriottBonvoyTier} onChange={(e) => updateWallet({ marriottBonvoyTier: e.target.value as LoyaltyWalletProfile['marriottBonvoyTier'] })} className="bg-[#090A0F] text-white rounded-lg px-2 py-1 border border-white/12">
                    {BONVOY_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                  <span className="text-[10.5px] text-zinc-400">World of Hyatt Tier</span>
                  <select value={wallet.hyattTier} onChange={(e) => updateWallet({ hyattTier: e.target.value as LoyaltyWalletProfile['hyattTier'] })} className="bg-[#090A0F] text-white rounded-lg px-2 py-1 border border-white/12">
                    {HYATT_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                  <span className="text-[10.5px] text-zinc-400">Airline Elite Tier</span>
                  <select value={wallet.airlineEliteTier} onChange={(e) => updateWallet({ airlineEliteTier: e.target.value as LoyaltyWalletProfile['airlineEliteTier'] })} className="bg-[#090A0F] text-white rounded-lg px-2 py-1 border border-white/12">
                    {AIR_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5 font-mono-tabular">
                <label className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                  <span className="font-sans text-[10.5px] text-zinc-400">Bonvoy Points Balance</span>
                  <input type="number" value={wallet.bonvoyPointsBalance} onChange={(e) => updateWallet({ bonvoyPointsBalance: Math.max(0, Number(e.target.value) || 0) })} className="bg-[#090A0F] text-white rounded-lg px-2 py-1 border border-white/12" />
                </label>
                <label className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                  <span className="font-sans text-[10.5px] text-zinc-400">Bonvoy Free Night Awards (85k)</span>
                  <input type="number" value={wallet.bonvoyFnaCount} onChange={(e) => updateWallet({ bonvoyFnaCount: Math.max(0, Number(e.target.value) || 0) })} className="bg-[#090A0F] text-white rounded-lg px-2 py-1 border border-white/12" />
                </label>
              </div>

              {breakdown && previewItem && (
                <div className="rounded-2xl bg-black/50 border border-amber-400/35 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-200 flex items-center gap-1.5">
                      <Wallet className="h-4 w-4 text-amber-400" /> Live Effective Cost Preview · {previewItem.title}
                    </span>
                    <span className="font-mono-tabular text-[16px] font-bold text-emerald-300">
                      ${breakdown.netEffectiveCost.toLocaleString()} net (saves ${breakdown.savingsTotal.toLocaleString()})
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2 font-mono-tabular text-[11px] text-zinc-300">
                    <div>Retail: ${breakdown.retailPrice}</div><div>Local Tax: +${breakdown.mandatoryLocalFee}</div>
                    <div>Card Credits: -${breakdown.cardCreditOffset}</div><div>Elite Perks: -${breakdown.elitePerkValue}</div>
                    <div>Pts/FNA: -${breakdown.pointsOrFnaOffset}</div>
                  </div>
                  {breakdown.notes.map((n) => <div key={n} className="text-[11px] text-zinc-300">• {n}</div>)}
                </div>
              )}
            </>
          ) : tab === 'mvc' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-400/10 border border-amber-400/35 p-3">
                <div>
                  <div className="font-semibold text-amber-200">“Enrich, Don’t Wall Off” Spatial Scope</div>
                  <div className="text-[11px] text-zinc-300">Keep open market visible with Ring 1/2 member offsets, or isolate portfolio.</div>
                </div>
                <div className="flex items-center gap-1">
                  {([['all_market_enriched', 'All Open Market + Member Perks'], ['member_portfolio_only', 'Member Portfolio Only']] as const).map(([m, label]) => (
                    <button key={m} type="button" onClick={() => setPartnerScopeMode(m)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${scopeMode === m ? 'bg-amber-400 text-[#090A0F]' : 'bg-black/50 text-zinc-300 border border-white/12'}`}
                    >{label}</button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {MVC_ABOUND_CARTRIDGE.tiers.map((t) => (
                      <button key={t.tierId} type="button" onClick={() => updateWallet({ mvcAboundTier: t.tierId })}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${mvcTier === t.tierId ? 'bg-amber-400 text-[#090A0F] border-amber-300' : 'bg-black/45 text-zinc-300 border-white/12'}`}
                      >{t.tierId.replace('_', ' ')}</button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-200 cursor-pointer">
                    <input type="checkbox" checked={wallet.mvcDeveloperQualifying ?? true} onChange={(e) => updateWallet({ mvcDeveloperQualifying: e.target.checked })} className="accent-amber-400" />
                    Developer-Qualifying
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono-tabular text-[10.5px]">
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-amber-200">Linked: {tierRule.linkedHotelTier}</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-zinc-200">Bank Deadline: {tierRule.bankingDeadlineDaysBeforeUseYearEnd}d prior</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-zinc-200">Holding Window: &lt;={tierRule.holdingAccountWindowDays}d</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-emerald-200">Owner Cash Disc: {tierRule.ownerCashRentalDiscountPercent.min}–{tierRule.ownerCashRentalDiscountPercent.max}%</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-sky-200">Last-Min Pts Disc: {tierRule.lastMinuteDiscountPercent}% (&lt;={tierRule.lastMinuteDiscountWindowDays}d)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
                {([['holdingAccount', '1. Holding Acct'], ['bankedExpiring', '2. Banked Expiring'], ['currentUseYear', '3. Current Use-Year'], ['borrowableNextYear', '4. Borrowable Next']] as const).map(([key, label]) => (
                  <label key={key} className="rounded-xl bg-black/45 border border-white/12 p-2.5 flex flex-col gap-1">
                    <span className="font-sans text-[10px] text-zinc-400">{label}</span>
                    <input type="number" value={buckets[key] ?? 0} onChange={(e) => updateWallet({ mvcPointBuckets: { [key]: Math.max(0, Number(e.target.value) || 0) } })} className="bg-[#090A0F] text-white rounded-lg px-2 py-1 border border-white/12" />
                  </label>
                ))}
              </div>

              <div className="rounded-xl bg-black/45 border border-white/12 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    FIFO Burn Plan (4,200 pts · ${feePerPt}/pt dues · Effective {fifoPlan.effectiveTierId})
                  </span>
                  <span className="font-mono-tabular text-amber-300 font-semibold">
                    {fifoPlan.netPointsRequired.toLocaleString()} net pts (${fifoPlan.duesEquivalentUsd.toLocaleString()} dues)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5 font-mono-tabular text-[10.5px]">
                  {fifoPlan.steps.map((s) => {
                    const labelMap: Record<string, string> = {
                      holdingAccount: '1. Holding',
                      bankedExpiring: '2. Banked',
                      currentUseYearPastBanking: '3. Past-Bank',
                      currentUseYearBankable: '4. Use-Year',
                      ownerCashDiscountOrBorrow: '5. Cash/Borrow',
                    };
                    return (
                      <div key={s.bucket} className="rounded-lg bg-white/[0.04] border border-white/10 p-2">
                        <div className="text-[9.5px] text-zinc-400 truncate">{labelMap[s.bucket] ?? s.bucket}</div>
                        <div className="font-bold text-white">-{s.pointsBurned} pts</div>
                        <div className="text-zinc-400">${s.duesEquivalentUsd.toFixed(2)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-rose-500/10 border border-rose-400/35 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-rose-400" />
                    Bonvoy Conversion Dilution Check ({dilution.conversionRatio}:1 ratio · max {dilution.maxConversionPercent}%)
                  </span>
                  <input type="number" value={convertClubPts} onChange={(e) => setConvertClubPts(Math.max(0, Number(e.target.value) || 0))} className="w-28 bg-[#090A0F] text-white font-mono-tabular rounded-lg px-2 py-0.5 border border-white/15" />
                </div>
                <div className="text-[11px] text-rose-100/90 font-mono-tabular">
                  {dilution.warningMessage ?? `Converts to ${dilution.bonvoyPointsReceived.toLocaleString()} Bonvoy pts ($${dilution.bonvoyValueUsd}).`}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Bell className="h-3.5 w-3.5 text-amber-400" /> Live Proactive Portfolio Watchers ({watchers.length})
                </div>
                {watchers.map((w) => (
                  <div key={w.id} className="rounded-xl bg-black/45 border border-white/12 px-3 py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{w.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate">{w.detail}</div>
                    </div>
                    <span className="rounded-full bg-amber-400/15 border border-amber-400/40 px-2.5 py-0.5 font-mono-tabular text-[10.5px] font-semibold text-amber-200 shrink-0">
                      ${w.expectedValueUsd.toLocaleString()} · {w.actionLabel}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-amber-400/10 border border-amber-400/35 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-amber-200">Multi-Cartridge Stacking Engine</div>
                  <div className="text-[11px] text-zinc-300">Combine multiple memberships with strict exclusive-perk deduplication.</div>
                </div>
                {stacked && (
                  <span className="font-mono-tabular text-[13px] font-bold text-emerald-300">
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
                    <div key={c.overlayId} className={`rounded-xl border p-3 space-y-2 ${enabled ? 'bg-amber-400/10 border-amber-400/45' : 'bg-black/45 border-white/12'}`}>
                      <label className="flex items-start justify-between gap-2 cursor-pointer">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">{c.brandName}</div>
                          <div className="text-[10px] font-mono-tabular text-zinc-400 truncate">{c.overlayId}</div>
                        </div>
                        <input
                          type="checkbox"
                          data-testid={`stack-toggle-${c.overlayId}`}
                          checked={enabled}
                          onChange={() => toggleCartridge(c.overlayId)}
                          className="accent-amber-400 h-4 w-4 shrink-0 mt-0.5"
                        />
                      </label>
                      <select
                        value={tierId}
                        onChange={(e) => setCartridgeTier(c.overlayId, e.target.value)}
                        className="w-full rounded-lg bg-[#090A0F] border border-white/12 px-2 py-1 text-[11px] text-white outline-none"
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
                  <div className="rounded-xl bg-black/50 border border-emerald-400/35 p-3 space-y-1.5">
                    <div className="flex items-center justify-between font-semibold text-emerald-200">
                      <span>Applied Perks ({stacked.appliedPerks.length})</span>
                      <span className="font-mono-tabular text-[10.5px] text-zinc-400 truncate max-w-[160px]">{previewItem.title}</span>
                    </div>
                    {stacked.appliedPerks.length === 0 ? (
                      <div className="text-[11px] text-zinc-400">No active perks apply to this item yet.</div>
                    ) : stacked.appliedPerks.map((p) => (
                      <div key={p.sourceId} className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]">
                        <div className="min-w-0">
                          <div className="text-white font-medium truncate">{p.sourceLabel}</div>
                          <div className="text-zinc-400 font-mono-tabular text-[9.5px]">{p.slot}</div>
                        </div>
                        <span className="font-mono-tabular font-bold text-emerald-300 shrink-0">-${p.valueUsd}</span>
                      </div>
                    ))}
                  </div>
                  <div data-testid="stacked-superseded-perks" className="rounded-xl bg-black/50 border border-amber-400/30 p-3 space-y-1.5">
                    <div className="font-semibold text-amber-200">
                      Deduplicated / Superseded Perks ({stacked.supersededPerks.length})
                    </div>
                    {stacked.supersededPerks.length === 0 ? (
                      <div className="text-[11px] text-zinc-400">Enable overlapping cartridges to inspect non-double-counted deduplication.</div>
                    ) : stacked.supersededPerks.map((p) => (
                      <div key={`${p.sourceId}-sup`} className="rounded-lg bg-amber-400/8 border border-amber-400/20 px-2.5 py-1.5 text-[10.5px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-zinc-200 line-through truncate">{p.sourceLabel}</span>
                          <span className="font-mono-tabular text-amber-300 shrink-0">-${p.valueUsd}</span>
                        </div>
                        <div className="text-[9.5px] text-zinc-400 truncate">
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
