import { create } from 'zustand';
import {
  audibleToVirtualMosaicItem, buildMvcRoomContinuityEmail, buildSevereAllergyChefBrief, buildStatutoryDelayClaimDraft,
  buildSubTriggerCommsQueue, computeSpatialFocusDuckingGains, computeVillaBedroomEquity, createSurprisePlan,
  CrossDayFairnessLedger, evaluateMultiOriginConvergence, evaluateRankedChoiceTieBreaker, executeAudibleCascade,
  matchReflexVoiceCommand, OutboundCommsService, resolveGroupDeadlock, revealSurprisePlan, submitShuttleDiplomacyWhisper,
  synthesizeDisruptionAudibles, type OutboundCommEntry, type VoicePeerFocusState,
} from '@oasis/shared';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { useGovernanceUiStore } from './useGovernanceUiStore';
import { useLayer4Store } from './useLayer4Store';
import { useSpatialStore } from './useSpatialStore';
import {
  DEFAULT_LAYER5_BEDROOMS, DEFAULT_LAYER5_ORIGINS,
  type Layer5StoreState, type TripLayer5Context, type TripLayer5Services,
} from './layer5Types';

export type { Layer5StoreState, TripLayer5Context } from './layer5Types';

const servicesByTrip = new Map<string, TripLayer5Services>();
const activeTripId = (): string => useSpatialStore.getState().activeTripId;

function getServices(tripId: string): TripLayer5Services {
  let svc = servicesByTrip.get(tripId);
  if (!svc) {
    svc = { fairness: new CrossDayFairnessLedger(), comms: new OutboundCommsService() };
    servicesByTrip.set(tripId, svc);
  }
  return svc;
}

function createDefaultContext(tripId: string): TripLayer5Context {
  const dest = useTripRegistryStore.getState().getActiveRuntime().destination || 'Maui, Hawaii';
  const convergence = evaluateMultiOriginConvergence({ destination: dest, travelers: DEFAULT_LAYER5_ORIGINS });
  const bedroomEquity = computeVillaBedroomEquity({
    totalCostUsd: 3850, totalClubPoints: 4200, villaType: '2BR Lock-Off', assignments: DEFAULT_LAYER5_BEDROOMS,
  });
  return {
    surprises: [], lastWhisperSummary: null, fairnessBoosts: {}, deadlockResolution: null, rankedChoiceWinnerId: null,
    originTravelers: DEFAULT_LAYER5_ORIGINS, convergence, villaType: '2BR Lock-Off', bedroomAssignments: DEFAULT_LAYER5_BEDROOMS, bedroomEquity,
    commsLogs: getServices(tripId).comms.listEntries(tripId), activeHoldCallId: null,
    onTripNowOffsetMin: 0, nowLocked: false, nowLockedIndex: 0,
    activeDisruption: null, audibleCompareItems: null, pendingTier3Audible: null, pendingTier3CommId: null,
    huddleJoined: false, aiCopilotInvited: false, vadBargeInCount: 0, lastReflexCommand: null,
    subHuddleActive: false, peerGains: {},
  };
}

function persistCommsDesktop(tripId: string, entries: OutboundCommEntry[]): void {
  const desktop = typeof window !== 'undefined'
    ? (window as unknown as { oasisDesktop?: { comms?: { saveLogs?: (r: { tripId: string; entries: unknown[] }) => Promise<unknown> } } }).oasisDesktop
    : undefined;
  void desktop?.comms?.saveLogs?.({ tripId, entries });
}

export const useLayer5Store = create<Layer5StoreState>((set, get) => {
  const ensure = (tripId = activeTripId()): TripLayer5Context => get().contexts[tripId] ?? createDefaultContext(tripId);
  const patchCtx = (tripId: string, fn: (c: TripLayer5Context) => TripLayer5Context) =>
    set((s) => ({ contexts: { ...s.contexts, [tripId]: fn(s.contexts[tripId] ?? createDefaultContext(tripId)) } }));

  return {
    contexts: {}, mediatorOpen: false, commsDrawerOpen: false, exportModalOpen: false, voiceBarOpen: false, audibleDrawerOpen: false,
    setMediatorOpen: (mediatorOpen) => set({ mediatorOpen }),
    setCommsDrawerOpen: (commsDrawerOpen) => set({ commsDrawerOpen }),
    setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
    setVoiceBarOpen: (voiceBarOpen) => set({ voiceBarOpen }),
    setAudibleDrawerOpen: (audibleDrawerOpen) => set({ audibleDrawerOpen }),
    getContext: (tripId) => ensure(tripId),

    whisperToOasis: (input) => {
      const tid = activeTripId(), reg = useTripRegistryStore.getState(), rt = reg.getActiveRuntime(), user = reg.getActiveUser();
      const res = submitShuttleDiplomacyWhisper(rt.multiDoc, { peerId: user.id, displayName: user.name, role: user.role, archetype: reg.activeArchetype }, input);
      patchCtx(tid, (c) => ({ ...c, lastWhisperSummary: res.neutralAnnouncement.body }));
      useGovernanceUiStore.getState().bumpThreadRevision();
      useSpatialStore.getState().setToast(res.neutralAnnouncement.body);
      return res.anonymousComfortCap;
    },

    addSurprisePlan: (item, hiddenFromUserIds) => {
      const tid = activeTripId(), user = useTripRegistryStore.getState().getActiveUser();
      const rec = createSurprisePlan({ itemId: item.id, title: item.title, organizerId: user.id, hiddenFromUserIds });
      patchCtx(tid, (c) => ({ ...c, surprises: [rec, ...c.surprises] }));
      useSpatialStore.getState().setToast(`+surprise_element masked from ${hiddenFromUserIds.length} traveler(s)`);
      return rec;
    },

    revealSurprise: (surpriseId) => {
      patchCtx(activeTripId(), (c) => ({ ...c, surprises: c.surprises.map((s) => (s.id === surpriseId ? revealSurprisePlan(s) : s)) }));
      useSpatialStore.getState().setToast('Surprise revealed across canvas & TripDock');
    },

    recordFairnessDay: (winnerIds, concedingIds) => {
      const tid = activeTripId(), svc = getServices(tid);
      svc.fairness.recordDayOutcome(Date.now(), winnerIds, concedingIds);
      patchCtx(tid, (c) => ({ ...c, fairnessBoosts: svc.fairness.getTurnTakingBoosts() }));
    },

    runDeadlockResolution: (campALabel, campBLabel) => {
      const tid = activeTripId(), ctx = ensure(tid);
      const res = resolveGroupDeadlock({
        campA: { label: campALabel, memberIds: ['user-maya', 'peer-marcus'], preferredTags: ['adventure', 'scenic', 'beach'] },
        campB: { label: campBLabel, memberIds: ['user-alex', 'peer-sarah'], preferredTags: ['spa', 'culinary', 'luxury'] },
        catalog: useSpatialStore.getState().items, fairnessBoosts: ctx.fairnessBoosts,
      });
      patchCtx(tid, (c) => ({ ...c, deadlockResolution: res }));
      useGovernanceUiStore.getState().setGuideHighlights(res.guideHighlightIds, 'Pareto Bridge Deadlock Resolution');
      return res;
    },

    runRankedChoiceVote: (ballots) => {
      const tid = activeTripId(), ctx = ensure(tid);
      const candIds = ctx.deadlockResolution?.rankedChoiceCandidateIds ?? useSpatialStore.getState().items.slice(0, 3).map((i) => i.id);
      const result = evaluateRankedChoiceTieBreaker(ballots, candIds, ctx.fairnessBoosts);
      patchCtx(tid, (c) => ({ ...c, rankedChoiceWinnerId: result.winnerId }));
      return result.winnerId;
    },

    updateOriginTravelers: (travelers) => {
      const tid = activeTripId(), dest = useTripRegistryStore.getState().getActiveRuntime().destination || 'Maui, Hawaii';
      const convergence = evaluateMultiOriginConvergence({ destination: dest, travelers });
      patchCtx(tid, (c) => ({ ...c, originTravelers: travelers, convergence }));
    },

    updateVillaEquity: (villaType, totalCostUsd, assignments) => {
      const tid = activeTripId();
      const bedroomEquity = computeVillaBedroomEquity({ totalCostUsd, totalClubPoints: 4200, villaType, assignments });
      patchCtx(tid, (c) => ({ ...c, villaType, bedroomAssignments: assignments, bedroomEquity }));
    },

    syncSubTriggerComms: () => {
      const tid = activeTripId(), sp = useSpatialStore.getState(), svc = getServices(tid);
      const mode = useGovernanceUiStore.getState().agentExecutionMode;
      for (const q of buildSubTriggerCommsQueue(sp.tripDna, sp.tripSegments, tid)) {
        svc.comms.dispatchOrStage(q, { executionMode: mode, source: 'human' });
      }
      const entries = svc.comms.listEntries(tid);
      patchCtx(tid, (c) => ({ ...c, commsLogs: entries }));
      persistCommsDesktop(tid, entries);
      return entries;
    },

    startSandboxHoldCall: (scenario, callerJur, calleeJur) => {
      const tid = activeTripId(), user = useTripRegistryStore.getState().getActiveUser(), svc = getServices(tid);
      const vendors = {
        airline_irops_hold: 'United Airlines Irregular Ops Desk',
        trattoria_booking: 'Trattoria Da Adolfo Amalfi',
        roll_in_shower_check: "Marriott's Maui Ocean Club Accessibility Desk",
        cabin_pet_quota_check: 'Hawaiian Airlines Cabin Pet Desk',
      } as const;
      const entry = svc.comms.startHoldQueueSandboxCall({
        tripId: tid, scenario, vendorName: vendors[scenario], travelerName: user.name,
        callerJurisdiction: callerJur, calleeJurisdiction: calleeJur,
      });
      const entries = svc.comms.listEntries(tid);
      patchCtx(tid, (c) => ({ ...c, commsLogs: entries, activeHoldCallId: entry.id }));
      persistCommsDesktop(tid, entries);
      return entry;
    },

    simulateAgentAnswered: (entryId) => {
      const tid = activeTripId(), svc = getServices(tid);
      svc.comms.simulateHumanAgentAnswered(entryId);
      const entries = svc.comms.listEntries(tid);
      patchCtx(tid, (c) => ({ ...c, commsLogs: entries }));
      useSpatialStore.getState().setToast('Live Human Agent Connected — 1-Tap "Take Over Call" ready');
      persistCommsDesktop(tid, entries);
    },

    takeOverSandboxCall: (entryId) => {
      const tid = activeTripId(), user = useTripRegistryStore.getState().getActiveUser(), svc = getServices(tid);
      svc.comms.takeOverCall(entryId, user.name);
      const entries = svc.comms.listEntries(tid);
      patchCtx(tid, (c) => ({ ...c, commsLogs: entries }));
      useSpatialStore.getState().setToast(`Warm transfer live — ${user.name} connected to vendor agent`);
      persistCommsDesktop(tid, entries);
    },

    stageTemplateComm: (kind) => {
      const tid = activeTripId(), user = useTripRegistryStore.getState().getActiveUser(), svc = getServices(tid);
      const mode = useGovernanceUiStore.getState().agentExecutionMode;
      const input =
        kind === 'mvc_continuity'
          ? buildMvcRoomContinuityEmail({ tripId: tid, resortName: "Marriott's Maui Ocean Club", travelerName: user.name, sunThuConfirmation: 'MVC-88412', friSatCashConfirmation: 'BON-99210', checkIn: '2027-07-12', checkOut: '2027-07-19', villaLayout: '2BR Lock-Off' })
          : kind === 'allergy_brief'
            ? buildSevereAllergyChefBrief({ tripId: tid, venueName: "Mama's Fish House Maui", travelerName: user.name, allergens: ['tree nuts', 'shellfish'] })
            : kind === 'eu261_claim'
              ? buildStatutoryDelayClaimDraft({ tripId: tid, carrier: 'British Airways', flightNumber: 'BA294', delayMinutes: 195, regime: 'UK261', passengerName: user.name, pnrLocator: 'OAS77K' })
              : kind === 'sms_driver'
                ? { tripId: tid, segmentId: useSpatialStore.getState().tripSegments[0]?.id, channel: 'sms_whatsapp' as const, autonomyTier: 2 as const, category: 'driver_pickup_eta', recipientName: 'Maui Private Sprinter Driver', subject: 'OGG Curbside Pickup ETA', body: 'Group arrives OGG in 35m (Gate B4). Step-free ramp needed.' }
                : { tripId: tid, channel: 'email' as const, autonomyTier: 3 as const, category: 'paid_pnr_reissue', recipientName: 'Airline Ticketing Desk', subject: 'Authorize +$240 Paid Reissue & PNR Cancel', body: 'Authorize $240 fare difference and cancel original leg.', financialCommitmentUsd: 240, cancelsPnr: true };
      const entry = svc.comms.dispatchOrStage(input, { executionMode: mode, source: 'human' });
      const entries = svc.comms.listEntries(tid);
      patchCtx(tid, (c) => ({ ...c, commsLogs: entries, pendingTier3CommId: entry.status === 'blocked_tier3_gate' ? entry.id : c.pendingTier3CommId }));
      persistCommsDesktop(tid, entries);
      return entry;
    },

    approveTier2Comm: (entryId) => {
      const tid = activeTripId(), svc = getServices(tid);
      svc.comms.approveTier2Draft(entryId);
      const entries = svc.comms.listEntries(tid);
      patchCtx(tid, (c) => ({ ...c, commsLogs: entries }));
      persistCommsDesktop(tid, entries);
    },

    approveTier3CommWithToken: (entryId, token) => {
      const tid = activeTripId(), svc = getServices(tid);
      svc.comms.approveTier3Comm(entryId, token);
      const entries = svc.comms.listEntries(tid);
      patchCtx(tid, (c) => ({ ...c, commsLogs: entries, pendingTier3CommId: null }));
      persistCommsDesktop(tid, entries);
    },

    setOnTripNowOffsetMin: (min) => patchCtx(activeTripId(), (c) => ({ ...c, onTripNowOffsetMin: min })),
    setNowLocked: (locked) => patchCtx(activeTripId(), (c) => ({ ...c, nowLocked: locked })),
    stepNowLocked: (delta, total) => patchCtx(activeTripId(), (c) => ({ ...c, nowLockedIndex: total <= 0 ? 0 : Math.max(0, Math.min(total - 1, c.nowLockedIndex + delta)) })),

    triggerDisruption: (kind, delayMinutes = 165) => {
      const tid = activeTripId(), sp = useSpatialStore.getState();
      const bundle = synthesizeDisruptionAudibles({ tripId: tid, kind, delayMinutes, segments: sp.tripSegments, catalog: sp.items, tripDna: sp.tripDna });
      if (bundle.autoStagedStatutoryClaim) {
        getServices(tid).comms.dispatchOrStage(
          buildStatutoryDelayClaimDraft({ tripId: tid, carrier: 'United Airlines', flightNumber: 'UA219', delayMinutes, regime: bundle.autoStagedStatutoryClaim.regime, passengerName: useTripRegistryStore.getState().getActiveUser().name }),
          { executionMode: 'guide', source: 'human' },
        );
      }
      patchCtx(tid, (c) => ({ ...c, activeDisruption: bundle, commsLogs: getServices(tid).comms.listEntries(tid) }));
      set({ audibleDrawerOpen: true });
      sp.setToast(`CRISIS TRIAGE: ${bundle.headline} — 2 Pre-Solved Audibles ready`);
      return bundle;
    },

    openAudibleCompareMatrix: () => {
      const tid = activeTripId(), ctx = ensure(tid), sp = useSpatialStore.getState();
      if (!ctx.activeDisruption || sp.items.length === 0) return;
      const base = sp.items[0];
      patchCtx(tid, (c) => ({
        ...c,
        audibleCompareItems: [audibleToVirtualMosaicItem(ctx.activeDisruption!.audibleA, base), audibleToVirtualMosaicItem(ctx.activeDisruption!.audibleB, base)],
      }));
    },

    closeAudibleCompareMatrix: () => patchCtx(activeTripId(), (c) => ({ ...c, audibleCompareItems: null })),

    applyAudibleOption: (audibleId, tier3Token) => {
      const tid = activeTripId(), ctx = ensure(tid);
      if (!ctx.activeDisruption) return { applied: false };
      const audible = audibleId === 'audible_a' ? ctx.activeDisruption.audibleA : ctx.activeDisruption.audibleB;
      if ((audible.fareDeltaUsd > 0 || audible.irreversiblePoints || audible.requiresTier3Gate) && !tier3Token?.startsWith('tier3_approved_')) {
        patchCtx(tid, (c) => ({ ...c, pendingTier3Audible: audible }));
        useLayer4Store.getState().openTier3Modal(audible.replacementItem?.id);
        return { applied: false, requiresTier3: true };
      }
      const res = executeAudibleCascade({ audible, tier3ApprovalToken: tier3Token ?? 'tier3_approved_zero_delta' });
      useSpatialStore.setState({ tripSegments: res.updatedSegments });
      patchCtx(tid, (c) => ({ ...c, activeDisruption: null, audibleCompareItems: null, pendingTier3Audible: null }));
      set({ audibleDrawerOpen: false });
      useSpatialStore.getState().setToast(`Applied ${audible.title} (${res.updatedSegments.length} segments synced)`);
      return { applied: true };
    },

    setHuddleState: (patch) => patchCtx(activeTripId(), (c) => ({ ...c, ...patch })),

    recomputeVoiceDucking: () => {
      const tid = activeTripId(), sp = useSpatialStore.getState(), reg = useTripRegistryStore.getState(), ctx = ensure(tid);
      const peers: VoicePeerFocusState[] = reg.getActiveRuntime().presence.listPeers().map((p) => ({
        peerId: p.peerId, displayName: p.displayName, currentLod: p.currentLod, focusedItemId: p.focusedItemId,
      }));
      if (ctx.aiCopilotInvited) {
        peers.push({ peerId: '@oasis', displayName: '@oasis AI Copilot', currentLod: sp.lodStage, focusedItemId: sp.focusedItemId, isAiCopilot: true });
      }
      const res = computeSpatialFocusDuckingGains({ localPeerId: reg.activeUserId, localLod: sp.lodStage, localFocusedItemId: sp.focusedItemId, peers });
      patchCtx(tid, (c) => ({ ...c, subHuddleActive: res.subHuddleActive, peerGains: res.gainsByPeerId }));
    },

    executeReflexUtterance: (utterance) => {
      const match = matchReflexVoiceCommand(utterance);
      if (!match) return null;
      const tid = activeTripId(), reg = useTripRegistryStore.getState(), sp = useSpatialStore.getState();
      patchCtx(tid, (c) => ({ ...c, lastReflexCommand: match }));
      if (match.action === 'set_view_mode') reg.setViewMode(match.params.mode as 'planning' | 'on_trip' | 'advisor_pro');
      else if (match.action === 'toggle_vector_map') { if (reg.routeMapMode !== Boolean(match.params.enabled)) reg.toggleRouteMapMode(); }
      else if (match.action === 'set_now_locked') { reg.setViewMode('on_trip'); get().setNowLocked(Boolean(match.params.enabled)); }
      else if (match.action === 'open_mediator') set({ mediatorOpen: true });
      else if (match.action === 'open_comms') set({ commsDrawerOpen: true });
      else if (match.action === 'open_export') set({ exportModalOpen: true });
      else if (match.action === 'open_chat') useGovernanceUiStore.getState().setThreadSheetOpen(true);
      else if (match.action === 'dm_oasis') { useGovernanceUiStore.getState().setActiveComposerTarget('dm:@oasis'); useGovernanceUiStore.getState().setThreadSheetOpen(true); }
      else if (match.action === 'undo') sp.undoActiveTrip();
      else if (match.action === 'redo') sp.redoActiveTrip();
      else if (match.action === 'apply_audible') get().applyAudibleOption(match.params.audibleId as 'audible_a' | 'audible_b');
      else if (match.action === 'compare_audibles') get().openAudibleCompareMatrix();
      else if (match.action === 'trigger_scout') useLayer4Store.getState().setScoutPipOpen(true);
      sp.setToast(`Reflex Voice (${match.latencyMs.toFixed(1)}ms): ${match.matchedPhrase}`);
      return match;
    },
  };
});
