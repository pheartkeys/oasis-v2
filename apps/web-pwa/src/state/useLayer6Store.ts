import { create } from 'zustand';
import {
  buildMicroQuantileTreemap, compileSaliencePolicy, createSeededAdvisorPortfolio, decodeGdsPnrText,
  DEFAULT_AGENCY_BRANDING, mintAdvisorCardAuthRequest, portfolioRecoveryToVirtualItems,
  simulatePortfolioIrregularOpsWave, SupervisedAutopilotQueue, syncCatalogFinancialsToBackstageDoc,
  type ClosingRoomBookmark, type CrdtActor,
} from '@oasis/shared';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { useGovernanceUiStore } from './useGovernanceUiStore';
import { useLayer4Store } from './useLayer4Store';
import { buildAttentionContext } from './attentionSignals';
import { useSpatialStore } from './useSpatialStore';
import type { DirectorUiState, Layer6StoreState } from './layer6Types';

export type { AdvisorSubMode, DirectorUiState, Layer6StoreState, SoloInGroupViewMode } from './layer6Types';

const seededClients = createSeededAdvisorPortfolio();
const autopilotQueue = new SupervisedAutopilotQueue();
autopilotQueue.seedFromPortfolio(seededClients);

const INITIAL_BOOKMARKS: ClosingRoomBookmark[] = [
  {
    id: 'bm-maui-shortlist',
    name: 'Maui Ring 1 vs. STARS Bridge',
    camera: { x: 80, y: 40, scale: 1.48 },
    lodStage: 'LOD 2A',
    compareItemIds: [],
    spotlightItemIds: [],
    clientNote: 'Highlight Sun–Thu MVC Club Villa alongside Marriott STARS perks.',
    createdAt: 1700000000000,
  },
];

const INITIAL_DIRECTOR: DirectorUiState = {
  active: false,
  playing: false,
  elapsedMs: 0,
  currentAct: 1,
  actTitle: 'Act 1 · Multi-Trip Workspace & Tier X Fan-In',
  caption: 'Press Cmd+Shift+D to launch the 120s Oasis v2 narrative showcase.',
  cleanCaptureChrome: false,
  pausedByHuman: false,
};

export const useLayer6Store = create<Layer6StoreState>((set, get) => ({
  advisorSubMode: 'closing_room',
  clientFrontstagePreview: false,
  branding: { ...DEFAULT_AGENCY_BRANDING },
  agencyCuratedBoost: 1.35,
  hostSplitPercent: 80,
  planningFeeUsd: 450,
  receivedCommissionSegmentIds: [],
  cardAuthRequests: [],
  bookmarks: INITIAL_BOOKMARKS,
  lastDecodedPnr: null,

  portfolioClients: seededClients,
  autopilotActions: autopilotQueue.listActions(),
  focusedClientTripId: null,
  missionControlCompareItems: null,
  missionControlCompareClientId: null,

  roleConsoleOpen: false,
  advisorDrawerOpen: false,
  advisorLedgerOpen: false,
  coordinatorAttendeeCount: 16,
  coordinatorPerDiemUsd: 425,
  soloInGroupView: 'my_view',

  director: INITIAL_DIRECTOR,

  setAdvisorSubMode: (advisorSubMode) => set({ advisorSubMode }),

  setClientFrontstagePreview: (clientFrontstagePreview) => {
    set({ clientFrontstagePreview });
    useSpatialStore
      .getState()
      .setToast(
        clientFrontstagePreview
          ? 'Client Frontstage Preview ON — zero commissions/margins visible'
          : 'Advisor Backstage ON — consortium commissions & net rates active',
      );
  },

  updateBranding: (patch) => set((s) => ({ branding: { ...s.branding, ...patch } })),

  setAgencyCuratedBoost: (rawBoost) => {
    const boost = Number(Math.max(1.15, Math.min(1.6, rawBoost)).toFixed(2));
    set({ agencyCuratedBoost: boost });
    const sp = useSpatialStore.getState();
    const l4 = useLayer4Store.getState().getContext(sp.activeTripId);
    const compiled = compileSaliencePolicy({
      tripDna: sp.tripDna,
      emaTendencies: l4.emaTendencies,
      userWeightNudges: l4.userWeightNudges,
      agencyCuratedBoost: boost,
    }, sp.saliencePolicy.version);
    const nextReqId = sp.layoutRequestSeq + 1;
    const nextLayout = buildMicroQuantileTreemap({
      requestId: nextReqId, items: sp.items, xAxis: sp.xAxis, yAxis: sp.yAxis,
      effectiveCostMode: sp.effectiveCostMode, searchMode: sp.searchMode, filters: sp.filters,
      eliminatedIds: sp.eliminatedIds, constitution: sp.tripDna.tripConstitution, saliencePolicy: compiled.policy,
      attention: buildAttentionContext(),
    });
    useSpatialStore.setState({ saliencePolicy: compiled.policy, layout: nextLayout, layoutRequestSeq: nextReqId });
  },

  setHostSplitPercent: (hostSplitPercent) => set({ hostSplitPercent }),
  setPlanningFeeUsd: (planningFeeUsd) => set({ planningFeeUsd: Math.max(0, Math.round(planningFeeUsd)) }),

  toggleCommissionReceived: (segmentId) =>
    set((s) => ({
      receivedCommissionSegmentIds: s.receivedCommissionSegmentIds.includes(segmentId)
        ? s.receivedCommissionSegmentIds.filter((id) => id !== segmentId)
        : [...s.receivedCommissionSegmentIds, segmentId],
    })),

  issueCardAuthRequest: (input) => {
    const tripId = useSpatialStore.getState().activeTripId;
    const req = mintAdvisorCardAuthRequest({ ...input, tripId });
    set((s) => ({ cardAuthRequests: [req, ...s.cardAuthRequests] }));
    useSpatialStore.getState().setToast(`PCI Card Auth minted (${req.opaquePaymentToken})`);
    return req;
  },

  saveClosingRoomBookmark: (name, clientNote) => {
    const sp = useSpatialStore.getState();
    const bm: ClosingRoomBookmark = {
      id: `bm-${Date.now()}`,
      name: name.trim() || `Closing Room #${get().bookmarks.length + 1}`,
      camera: { ...sp.camera },
      lodStage: sp.lodStage,
      compareItemIds: [...sp.compareTrayIds],
      spotlightItemIds: sp.items.slice(0, 3).map((i) => i.id),
      clientNote: clientNote.trim(),
      createdAt: Date.now(),
    };
    set((s) => ({ bookmarks: [bm, ...s.bookmarks] }));
    sp.setToast(`Saved Closing Room bookmark "${bm.name}"`);
    return bm;
  },

  presentClosingRoomBookmark: (bookmarkId) => {
    const bm = get().bookmarks.find((b) => b.id === bookmarkId) ?? null;
    if (!bm) return null;
    const sp = useSpatialStore.getState();
    sp.setCamera({ ...bm.camera });
    sp.setCommittedScale(bm.camera.scale);
    useGovernanceUiStore.getState().setAgentExecutionMode('guide');
    const spots = bm.spotlightItemIds.length > 0 ? bm.spotlightItemIds : sp.items.slice(0, 3).map((i) => i.id);
    useGovernanceUiStore.getState().setGuideHighlights(spots, `Closing Room: ${bm.name}`);
    sp.setToast(`Presenting "${bm.name}" (Follow Me + Guide Mode spotlights)`);
    return bm;
  },

  decodeAndImportPnr: (rawPnr, importToDock = true) => {
    const sp = useSpatialStore.getState();
    const decoded = decodeGdsPnrText(rawPnr, sp.activeTripId);
    set({ lastDecodedPnr: decoded });
    if (importToDock && decoded.segments.length > 0) {
      useSpatialStore.setState({ tripSegments: [...sp.tripSegments, ...decoded.segments], sidePanel: 'trip' });
      sp.setToast(`Decoded GDS PNR ${decoded.recordLocator ?? ''}: imported ${decoded.segments.length} segment(s)`);
    }
    return decoded;
  },

  triggerPortfolioIropsWave: () => {
    const next = simulatePortfolioIrregularOpsWave(get().portfolioClients);
    autopilotQueue.seedFromPortfolio(next);
    const reg = useTripRegistryStore.getState();
    const user = reg.getActiveUser();
    const actor: CrdtActor = { peerId: user.id, displayName: user.name, role: 'Organizer', archetype: 'travel_agent' };
    if (reg.activeArchetype === 'travel_agent') {
      try {
        syncCatalogFinancialsToBackstageDoc(reg.getActiveRuntime().multiDoc, actor, useSpatialStore.getState().items.slice(0, 12), get().hostSplitPercent);
      } catch {
        // Non-fatal if current role is Viewer
      }
    }
    set({ portfolioClients: next, autopilotActions: autopilotQueue.listActions() });
    useSpatialStore.getState().setToast('Portfolio Irregular Ops Wave: 4 client trips staged for Advisor approval (Rule 4)');
  },

  setFocusedClientTripId: (focusedClientTripId) => set({ focusedClientTripId }),

  openMissionControlCompare: (clientTripId) => {
    const client = get().portfolioClients.find((c) => c.clientTripId === clientTripId);
    const base = useSpatialStore.getState().items[0];
    if (!client || !base) return;
    const [a, b] = portfolioRecoveryToVirtualItems(client, base);
    set({ missionControlCompareItems: [a, b], missionControlCompareClientId: clientTripId });
  },

  closeMissionControlCompare: () => set({ missionControlCompareItems: null, missionControlCompareClientId: null }),

  approveAutopilotActionAsAdvisor: (actionId, tier3Token) => {
    const user = useTripRegistryStore.getState().getActiveUser();
    const res = autopilotQueue.attemptDispatch({
      actionId, actorSource: 'advisor_human', advisorSignOff: true, advisorId: user.id, tier3ApprovalToken: tier3Token,
    });
    if (res.allowed && res.action) {
      set((s) => ({
        autopilotActions: autopilotQueue.listActions(),
        portfolioClients: s.portfolioClients.map((c) =>
          c.clientTripId === res.action!.clientTripId ? { ...c, status: 'resolved', activeDisruption: null, riskScore: Math.max(15, c.riskScore - 35) } : c,
        ),
      }));
      useSpatialStore.getState().setToast(`Rule 4 Approved & Dispatched: ${res.action.title}`);
    } else if (res.status === 'blocked_tier3_human_gate') {
      useLayer4Store.getState().openTier3Modal();
    }
    return { allowed: res.allowed, status: res.status, reason: res.reason };
  },

  rejectAutopilotAction: (actionId) => {
    autopilotQueue.rejectAction(actionId);
    set({ autopilotActions: autopilotQueue.listActions() });
  },

  setRoleConsoleOpen: (roleConsoleOpen) => set({ roleConsoleOpen }),
  setAdvisorDrawerOpen: (advisorDrawerOpen) => set({ advisorDrawerOpen }),
  setAdvisorLedgerOpen: (advisorLedgerOpen) => set({ advisorLedgerOpen }),
  setCoordinatorConfig: (attendeeCount, perDiemUsd) =>
    set({ coordinatorAttendeeCount: Math.max(10, Math.min(40, Math.round(attendeeCount))), coordinatorPerDiemUsd: Math.max(150, Math.round(perDiemUsd)) }),
  setSoloInGroupView: (soloInGroupView) => set({ soloInGroupView }),
  patchDirector: (patch) => set((s) => ({ director: { ...s.director, ...patch } })),
}));
