import { create } from 'zustand';
import {
  applyEliminationDecisionToWeights, AttentionGovernor, buildMicroQuantileTreemap, commandBus, compileSaliencePolicy,
  DEFAULT_LOYALTY_WALLET, EntityResolver, evaluateProactivePortfolioWatchers, FxAndExpenseLedger, MVC_ABOUND_CARTRIDGE,
  OrderOrchestrator, resetLearnedTendencies as createZeroTendencies, ScopedEliminationEngine, ScoutBotService, TwoTierBookingGateway,
  type AirlineECredit, type CommandSource, type CompiledSalienceMetadata, type EliminationDecision, type EliminationReason,
  type EnclaveSanitizedPolicy, type EscrowOrderRecord, type FxCurrency, type HorizonDirection, type HydratedLiveOffer,
  type IouSettlement, type LodStage, type LoyaltyWalletProfile, type MosaicItem, type ProactiveWatcherAlert,
  type SalienceDimensionKey, type ScoutDutyKind, type ScoutDutyTask, type ScoutFinding, type SharedExpenseEntry,
  type SplitPayMode, type SplitPayParticipant, type TripSegment,
} from '@oasis/shared';
import { buildAttentionContext } from './attentionSignals';
import { useSpatialStore } from './useSpatialStore';

export type PartnerScopeMode = 'all_market_enriched' | 'member_portfolio_only';
export interface HaloBounds { minX: number; maxX: number; minY: number; maxY: number; batchByDir: Record<HorizonDirection, number>; }
export interface EliminationRecord {
  id: string; tripId: string; itemId: string; title: string; reason: EliminationReason; decision: EliminationDecision;
  prevEmaTendencies: Record<SalienceDimensionKey, number>; prevUserWeightNudges: Partial<Record<SalienceDimensionKey, number>>; createdAt: number;
}
export interface ScoutTask extends ScoutDutyTask { status: 'queued' | 'running' | 'completed' | 'paused_human_assist'; }

export interface TripLayer4Context {
  wallet: LoyaltyWalletProfile; partnerScopeMode: PartnerScopeMode;
  emaTendencies: Record<SalienceDimensionKey, number>; userWeightNudges: Partial<Record<SalienceDimensionKey, number>>;
  compiledMeta: CompiledSalienceMetadata | null; eliminationHistory: EliminationRecord[];
  activeEliminationToast: { record: EliminationRecord; expiresAt: number } | null;
  haloBounds: HaloBounds; haloPrefetchCount: number; sharedExpenses: SharedExpenseEntry[]; displayCurrency: FxCurrency;
  escrowOrders: EscrowOrderRecord[]; eCredits: AirlineECredit[]; hydratedOffers: Record<string, HydratedLiveOffer>;
  scoutFindings: Record<string, ScoutFinding>; scoutTasks: ScoutTask[]; scoutHumanAssistPending: boolean; scoutTokenBudget: number;
  watcherAlerts: ProactiveWatcherAlert[]; snoozedPillIds: string[]; hoveredCardId: string | null;
}

export interface TripLayer4Services {
  elimination: ScopedEliminationEngine; governor: AttentionGovernor; gateway: TwoTierBookingGateway;
  orders: OrderOrchestrator; ledger: FxAndExpenseLedger; scout: ScoutBotService; resolver: EntityResolver;
}

interface DesktopLayer4Bridge {
  travel?: {
    hydrateLod3Offer?: (req: { item: MosaicItem; lodStage: LodStage; compareOverlayOpen?: boolean }) => Promise<{ offer?: HydratedLiveOffer } | HydratedLiveOffer | null>;
    cancelHydration?: (itemId: string) => unknown;
  };
  scout?: { setHumanAssist?: (req: boolean | { visible: boolean; resume?: boolean }) => unknown; setTokenBudget?: (budget: number) => unknown };
}

const servicesByTrip = new Map<string, TripLayer4Services>();
const getDesktop = (): DesktopLayer4Bridge | undefined =>
  typeof window !== 'undefined' ? (window as unknown as { oasisDesktop?: DesktopLayer4Bridge }).oasisDesktop : undefined;
const activeId = (): string => useSpatialStore.getState().activeTripId;

export function getTripLayer4Services(tripId: string): TripLayer4Services {
  let svc = servicesByTrip.get(tripId);
  if (!svc) {
    svc = {
      elimination: new ScopedEliminationEngine(), governor: new AttentionGovernor(), gateway: new TwoTierBookingGateway(),
      orders: new OrderOrchestrator(), ledger: new FxAndExpenseLedger(), scout: new ScoutBotService({ tokenBudgetPerMin: 2400 }), resolver: new EntityResolver(),
    };
    servicesByTrip.set(tripId, svc);
  }
  return svc;
}

const buildWatchers = (tripId: string, wallet: LoyaltyWalletProfile, scope: PartnerScopeMode): ProactiveWatcherAlert[] =>
  evaluateProactivePortfolioWatchers({
    tripId, daysUntilUseYearEnd: 48, daysUntilCheckIn: 45,
    overlay: {
      overlayId: MVC_ABOUND_CARTRIDGE.overlayId as `partner:${string}`, memberTier: wallet.mvcAboundTier ?? 'Reserve',
      developerQualifying: wallet.mvcDeveloperQualifying ?? true, pointBuckets: wallet.mvcPointBuckets,
      canvasScope: scope === 'member_portfolio_only' ? 'member_portfolio_only' : 'open_market_plus_member',
    },
  });

function createDefaultContext(tripId: string): TripLayer4Context {
  const sp = useSpatialStore.getState(), wallet: LoyaltyWalletProfile = { ...DEFAULT_LOYALTY_WALLET, mvcPointBuckets: { ...DEFAULT_LOYALTY_WALLET.mvcPointBuckets } };
  return {
    wallet, partnerScopeMode: 'all_market_enriched', emaTendencies: createZeroTendencies(), userWeightNudges: {},
    compiledMeta: null, eliminationHistory: [], activeEliminationToast: null,
    haloBounds: { minX: 0, maxX: sp.layout.worldWidth, minY: 0, maxY: sp.layout.worldHeight, batchByDir: { north: 0, south: 0, east: 0, west: 0 } },
    haloPrefetchCount: 0, sharedExpenses: [], displayCurrency: 'USD', escrowOrders: [], eCredits: [],
    hydratedOffers: {}, scoutFindings: {}, scoutTasks: [], scoutHumanAssistPending: false, scoutTokenBudget: 2400,
    watcherAlerts: buildWatchers(tripId, wallet, 'all_market_enriched'), snoozedPillIds: [], hoveredCardId: null,
  };
}

function applyPolicyAndLayout(policy: EnclaveSanitizedPolicy, eliminatedIds?: string[]): void {
  const sp = useSpatialStore.getState(), nextReqId = sp.layoutRequestSeq + 1;
  const nextLayout = buildMicroQuantileTreemap({
    requestId: nextReqId, items: sp.items, xAxis: sp.xAxis, yAxis: sp.yAxis, effectiveCostMode: sp.effectiveCostMode,
    searchMode: sp.searchMode, filters: sp.filters, eliminatedIds: eliminatedIds ?? sp.eliminatedIds,
    constitution: sp.tripDna.tripConstitution, saliencePolicy: policy, attention: buildAttentionContext(),
  });
  useSpatialStore.setState({ saliencePolicy: policy, layout: nextLayout, layoutRequestSeq: nextReqId });
}

export interface Layer4StoreState {
  contexts: Record<string, TripLayer4Context>;
  loyaltyWalletOpen: boolean; salienceDrawerOpen: boolean; scoutPipOpen: boolean; tier3ModalOpen: boolean; tier3ModalItemId: string | null;
  getContext: (tripId?: string) => TripLayer4Context; recompileSalience: (tripId?: string) => EnclaveSanitizedPolicy;
  nudgeSalienceWeight: (dim: SalienceDimensionKey, delta: number, source?: CommandSource) => EnclaveSanitizedPolicy;
  resetLearnedTendencies: (tripId?: string) => void;
  eliminateItemScoped: (item: MosaicItem, reason?: EliminationReason, source?: CommandSource) => EliminationRecord | null;
  updateEliminationReason: (recordId: string, reason: EliminationReason) => void;
  dismissEliminationToast: (tripId?: string) => void; undoLastElimination: () => void;
  updateWallet: (patch: Partial<LoyaltyWalletProfile>) => void; setPartnerScopeMode: (mode: PartnerScopeMode) => void;
  hydrateLod3Offer: (item: MosaicItem, lodStage: LodStage, compareOpen?: boolean) => Promise<HydratedLiveOffer | null>;
  cancelLod3Hydration: (itemId: string) => void;
  stageEscrowCheckout: (segments: TripSegment[], participants: SplitPayParticipant[], splitMode: SplitPayMode) => EscrowOrderRecord;
  issueEscrowOrder: (orderId: string, approvalToken: string, simulatePartialFailure?: boolean) => EscrowOrderRecord;
  cancelBookedSegment: (orderId: string, segmentId: string) => AirlineECredit;
  shiftBookedSegmentDates: (orderId: string, segmentId: string, checkIn: string, checkOut: string) => void;
  addSharedExpense: (expense: Omit<SharedExpenseEntry, 'id' | 'tripId' | 'createdAt'>) => SharedExpenseEntry;
  setDisplayCurrency: (currency: FxCurrency) => void; computeNetIous: (tripId?: string) => IouSettlement[];
  runScoutAudit: (item: MosaicItem, opts?: { kind?: ScoutDutyKind; rawHtmlOverride?: string }) => Promise<ScoutFinding | null>;
  triggerScoutWafDemo: (item: MosaicItem) => Promise<ScoutFinding | null>; resolveScoutHumanAssist: () => Promise<ScoutFinding | null>;
  setScoutTokenBudget: (budget: number) => void; setHaloBounds: (bounds: HaloBounds, addedCount?: number, tripId?: string) => void;
  snoozeOpportunityPill: (id: string) => void; setHoveredCardId: (id: string | null) => void;
  setLoyaltyWalletOpen: (open: boolean) => void; setSalienceDrawerOpen: (open: boolean) => void; setScoutPipOpen: (open: boolean) => void;
  openTier3Modal: (itemId?: string | null) => void; closeTier3Modal: () => void; resetLayer4ForTesting: () => void;
}

const initId = activeId();

export const useLayer4Store = create<Layer4StoreState>((set, get) => {
  const patchCtx = (tripId: string, fn: (prev: TripLayer4Context) => Partial<TripLayer4Context>): TripLayer4Context => {
    const base = get().contexts[tripId] ?? createDefaultContext(tripId), next = { ...base, ...fn(base) };
    set((s) => ({ contexts: { ...s.contexts, [tripId]: next } }));
    return next;
  };
  return {
    contexts: { [initId]: createDefaultContext(initId) },
    loyaltyWalletOpen: false, salienceDrawerOpen: false, scoutPipOpen: false, tier3ModalOpen: false, tier3ModalItemId: null,
    getContext: (tripId) => { const id = tripId ?? activeId(); return get().contexts[id] ?? createDefaultContext(id); },
    recompileSalience: (tripId) => {
      const sp = useSpatialStore.getState(), id = tripId ?? sp.activeTripId, ctx = get().getContext(id);
      const bundle = compileSaliencePolicy({
        tripDna: sp.tripDna, daysUntilDeparture: 45, vetoedItemIds: sp.eliminatedIds,
        hasExpiringFifoPoints: (ctx.wallet.mvcPointBuckets?.holdingAccount ?? 0) > 0, emaTendencies: ctx.emaTendencies, userWeightNudges: ctx.userWeightNudges,
      }, sp.saliencePolicy.version);
      patchCtx(id, () => ({ compiledMeta: bundle.meta }));
      if (id === sp.activeTripId) applyPolicyAndLayout(bundle.policy);
      return bundle.policy;
    },
    nudgeSalienceWeight: (dim, delta, source = 'human') => {
      const tripId = activeId(), prevNudges = { ...get().getContext(tripId).userWeightNudges };
      const nextNudges = { ...prevNudges, [dim]: Number(Math.max(-0.5, Math.min(0.5, (prevNudges[dim] ?? 0) + delta)).toFixed(3)) };
      let out = useSpatialStore.getState().saliencePolicy;
      commandBus.dispatchTransaction({
        tripId, source, kind: 'salience_nudge', label: `Nudge ${dim}`,
        apply: () => { patchCtx(tripId, () => ({ userWeightNudges: nextNudges })); out = get().recompileSalience(tripId); },
        revert: () => { patchCtx(tripId, () => ({ userWeightNudges: prevNudges })); get().recompileSalience(tripId); },
      });
      return out;
    },
    resetLearnedTendencies: (tripId) => {
      const id = tripId ?? activeId();
      getTripLayer4Services(id).elimination.resetSession();
      patchCtx(id, () => ({ emaTendencies: createZeroTendencies(), userWeightNudges: {} }));
      get().recompileSalience(id);
    },
    eliminateItemScoped: (item, reason = 'just_this_one', source = 'human') => {
      const sp = useSpatialStore.getState(), tripId = sp.activeTripId;
      if (sp.eliminatedIds.includes(item.id)) return null;
      const svc = getTripLayer4Services(tripId), ctx = get().getContext(tripId);
      const prevElim = [...sp.eliminatedIds], prevPolicy = sp.saliencePolicy, prevLayout = sp.layout;
      const prevEma = { ...ctx.emaTendencies }, prevNudges = { ...ctx.userWeightNudges }, prevHist = [...ctx.eliminationHistory];
      const decision = svc.elimination.recordDismissal({ item, catalog: sp.items, reason });
      const { nextSessionNudges, nextEmaTendencies } = applyEliminationDecisionToWeights({ decision, sessionNudges: { ...createZeroTendencies(), ...prevNudges }, emaTendencies: prevEma });
      const record: EliminationRecord = { id: `elim-${item.id}-${Date.now()}`, tripId, itemId: item.id, title: item.title, reason: decision.reason, decision, prevEmaTendencies: prevEma, prevUserWeightNudges: prevNudges, createdAt: Date.now() };
      const applied = { ema: nextEmaTendencies, nudges: nextSessionNudges, record }, nextElim = [...prevElim, item.id];
      commandBus.dispatchTransaction({
        tripId, source, kind: 'card_elimination', label: `Eliminate ${item.title}`,
        apply: () => {
          const b = compileSaliencePolicy({ tripDna: sp.tripDna, vetoedItemIds: nextElim, emaTendencies: applied.ema, userWeightNudges: applied.nudges }, useSpatialStore.getState().saliencePolicy.version);
          useSpatialStore.setState((s) => ({ eliminatedIds: nextElim, compareTrayIds: s.compareTrayIds.filter((x) => x !== item.id), historyRevision: s.historyRevision + 1 }));
          applyPolicyAndLayout(b.policy, nextElim);
          patchCtx(tripId, () => ({ emaTendencies: applied.ema, userWeightNudges: applied.nudges, compiledMeta: b.meta, eliminationHistory: [applied.record, ...prevHist], activeEliminationToast: { record: applied.record, expiresAt: Date.now() + 7000 } }));
        },
        revert: () => {
          svc.elimination.removeSampleOnUndo(item.id);
          useSpatialStore.setState((s) => ({ eliminatedIds: prevElim, saliencePolicy: prevPolicy, layout: prevLayout, historyRevision: s.historyRevision + 1 }));
          patchCtx(tripId, () => ({ emaTendencies: prevEma, userWeightNudges: prevNudges, eliminationHistory: prevHist, activeEliminationToast: null }));
        },
      });
      return record;
    },
    updateEliminationReason: (recordId, reason) => {
      const sp = useSpatialStore.getState(), tripId = sp.activeTripId, ctx = get().getContext(tripId);
      const found = ctx.eliminationHistory.find((r) => r.id === recordId), item = sp.items.find((i) => i.id === found?.itemId);
      if (!found || !item) return;
      const decision = reason === 'just_this_one' ? { itemId: item.id, reason, clusterTriggered: false, mutatedEma: false } : getTripLayer4Services(tripId).elimination.recordDismissal({ item, catalog: sp.items, reason });
      const { nextSessionNudges, nextEmaTendencies } = applyEliminationDecisionToWeights({ decision, sessionNudges: { ...createZeroTendencies(), ...found.prevUserWeightNudges }, emaTendencies: found.prevEmaTendencies });
      const updated: EliminationRecord = { ...found, reason: decision.reason, decision };
      patchCtx(tripId, (c) => ({ emaTendencies: nextEmaTendencies, userWeightNudges: nextSessionNudges, eliminationHistory: c.eliminationHistory.map((r) => (r.id === recordId ? updated : r)), activeEliminationToast: { record: updated, expiresAt: Date.now() + 5000 } }));
      get().recompileSalience(tripId);
    },
    dismissEliminationToast: (tripId) => { patchCtx(tripId ?? activeId(), () => ({ activeEliminationToast: null })); },
    undoLastElimination: () => { commandBus.undo(activeId()); },
    updateWallet: (patch) => {
      const tripId = activeId();
      patchCtx(tripId, (c) => {
        const wallet: LoyaltyWalletProfile = { ...c.wallet, ...patch, mvcPointBuckets: patch.mvcPointBuckets ? { ...c.wallet.mvcPointBuckets, ...patch.mvcPointBuckets } : c.wallet.mvcPointBuckets };
        return { wallet, watcherAlerts: buildWatchers(tripId, wallet, c.partnerScopeMode) };
      });
    },
    setPartnerScopeMode: (mode) => {
      const tripId = activeId();
      patchCtx(tripId, (c) => ({ partnerScopeMode: mode, watcherAlerts: buildWatchers(tripId, c.wallet, mode) }));
      useSpatialStore.getState().updateFilters({ rings: mode === 'member_portfolio_only' ? [1, 2] : [] });
    },
    hydrateLod3Offer: async (item, lodStage, compareOpen = false) => {
      const tripId = activeId(), svc = getTripLayer4Services(tripId), desktopTravel = getDesktop()?.travel;
      if (desktopTravel?.hydrateLod3Offer && (lodStage === 'LOD 3' || lodStage === 'LOD 4' || compareOpen)) {
        try {
          const ipcRes = await desktopTravel.hydrateLod3Offer({ item, lodStage, compareOverlayOpen: compareOpen });
          const offer = ipcRes && 'offerId' in ipcRes ? ipcRes : ipcRes?.offer;
          if (offer) { patchCtx(tripId, (c) => ({ hydratedOffers: { ...c.hydratedOffers, [item.id]: offer } })); return offer; }
        } catch { /* fallback to TwoTierBookingGateway */ }
      }
      const res = await svc.gateway.hydrateOffer({ item, lodStage, compareOverlayOpen: compareOpen });
      if (res.allowed && res.offer) { patchCtx(tripId, (c) => ({ hydratedOffers: { ...c.hydratedOffers, [item.id]: res.offer! } })); return res.offer; }
      return null;
    },
    cancelLod3Hydration: (itemId) => { getDesktop()?.travel?.cancelHydration?.(itemId); getTripLayer4Services(activeId()).gateway.cancelForItem(itemId); },
    stageEscrowCheckout: (segments, participants, splitMode) => {
      const tripId = activeId(), svc = getTripLayer4Services(tripId), order = svc.orders.stageOrder({ tripId, segments, participants, splitMode });
      patchCtx(tripId, () => ({ escrowOrders: svc.orders.listOrders() })); return order;
    },
    issueEscrowOrder: (orderId, approvalToken, simulatePartialFailure = false) => {
      const tripId = activeId(), svc = getTripLayer4Services(tripId), order = svc.orders.issueAtomicOrder({ orderId, tier3HumanApprovalToken: approvalToken, simulatePartialFailure });
      patchCtx(tripId, () => ({ escrowOrders: svc.orders.listOrders() })); return order;
    },
    cancelBookedSegment: (orderId, segmentId) => {
      const tripId = activeId(), svc = getTripLayer4Services(tripId), credit = svc.orders.cancelOrderSegment(orderId, segmentId);
      patchCtx(tripId, () => ({ escrowOrders: svc.orders.listOrders(), eCredits: svc.orders.listECredits() })); return credit;
    },
    shiftBookedSegmentDates: (orderId, segmentId, checkIn, checkOut) => {
      const tripId = activeId(), svc = getTripLayer4Services(tripId);
      svc.orders.shiftOrderSegmentDates(orderId, segmentId, checkIn, checkOut); patchCtx(tripId, () => ({ escrowOrders: svc.orders.listOrders() }));
    },
    addSharedExpense: (expense) => {
      const tripId = activeId(), svc = getTripLayer4Services(tripId), entry = svc.ledger.addExpense({ ...expense, tripId });
      patchCtx(tripId, () => ({ sharedExpenses: svc.ledger.listExpenses(tripId) })); return entry;
    },
    setDisplayCurrency: (displayCurrency) => { patchCtx(activeId(), () => ({ displayCurrency })); },
    computeNetIous: (tripId) => { const id = tripId ?? activeId(); return getTripLayer4Services(id).ledger.computeNetIouSettlements(get().getContext(id).displayCurrency, id); },
    runScoutAudit: async (item, opts) => {
      const sp = useSpatialStore.getState(), tripId = sp.activeTripId, svc = getTripLayer4Services(tripId);
      const task: ScoutTask = { id: `scout-${item.id}-${Date.now()}`, itemId: item.id, title: item.title, url: `https://oasis.verify.local/${item.id}`, kind: opts?.kind ?? (item.ring === 1 ? 'abound_61d_churn' : 'hidden_resort_fee'), expectedValueUsd: Math.max(75, item.mandatoryLocalFee * 5), subTriggers: sp.tripDna.subTriggers, rawHtmlOverride: opts?.rawHtmlOverride, status: 'running' };
      patchCtx(tripId, (c) => ({ scoutTasks: [task, ...c.scoutTasks.slice(0, 14)] }));
      svc.scout.enqueueDuties([task]);
      const out = await svc.scout.runNextDuty(), st = svc.scout.getStatus(), finalStatus: ScoutTask['status'] = st.status === 'paused_human_assist' ? 'paused_human_assist' : 'completed';
      patchCtx(tripId, (c) => ({ scoutHumanAssistPending: st.status === 'paused_human_assist', scoutTasks: c.scoutTasks.map((t) => (t.id === task.id ? { ...t, status: finalStatus } : t)), scoutFindings: out.finding && !out.finding.requiresHumanAssist ? { ...c.scoutFindings, [item.id]: out.finding } : c.scoutFindings }));
      return out.finding ?? null;
    },
    triggerScoutWafDemo: (item) => get().runScoutAudit(item, { kind: 'physical_clearance', rawHtmlOverride: `<html><title>${item.title}</title><body><div class="cf-turnstile">Verify you are human</div></body></html>` }),
    resolveScoutHumanAssist: async () => {
      const tripId = activeId(), svc = getTripLayer4Services(tripId);
      getDesktop()?.scout?.setHumanAssist?.({ visible: false, resume: true });
      svc.scout.resumeAfterHumanAssist();
      const out = await svc.scout.runNextDuty();
      patchCtx(tripId, (c) => ({ scoutHumanAssistPending: false, scoutFindings: out.finding ? { ...c.scoutFindings, [out.finding.itemId]: out.finding } : c.scoutFindings, scoutTasks: c.scoutTasks.map((t) => (t.status === 'paused_human_assist' ? { ...t, status: 'completed' } : t)) }));
      return out.finding ?? null;
    },
    setScoutTokenBudget: (budget) => { const id = activeId(), clamped = getTripLayer4Services(id).scout.setTokenBudgetPerMin(budget); getDesktop()?.scout?.setTokenBudget?.(clamped); patchCtx(id, () => ({ scoutTokenBudget: clamped })); },
    setHaloBounds: (haloBounds, added = 0, tripId) => { patchCtx(tripId ?? activeId(), (c) => ({ haloBounds, haloPrefetchCount: c.haloPrefetchCount + added })); },
    snoozeOpportunityPill: (id) => { const tid = activeId(); getTripLayer4Services(tid).governor.snoozeAlert(id); patchCtx(tid, (c) => ({ snoozedPillIds: Array.from(new Set([...c.snoozedPillIds, id])) })); },
    setHoveredCardId: (hoveredCardId) => { patchCtx(activeId(), () => ({ hoveredCardId })); },
    setLoyaltyWalletOpen: (loyaltyWalletOpen) => set({ loyaltyWalletOpen }),
    setSalienceDrawerOpen: (salienceDrawerOpen) => set({ salienceDrawerOpen }),
    setScoutPipOpen: (scoutPipOpen) => set({ scoutPipOpen }),
    openTier3Modal: (itemId = null) => set({ tier3ModalOpen: true, tier3ModalItemId: itemId }),
    closeTier3Modal: () => set({ tier3ModalOpen: false, tier3ModalItemId: null }),
    resetLayer4ForTesting: () => { servicesByTrip.clear(); const id = activeId(); set({ contexts: { [id]: createDefaultContext(id) }, loyaltyWalletOpen: false, salienceDrawerOpen: false, scoutPipOpen: false, tier3ModalOpen: false, tier3ModalItemId: null }); },
  };
});
