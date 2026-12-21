import type {
  BedroomEquityAssignment,
  CrossDayFairnessLedger,
  DisruptionAudibleBundle,
  DisruptionKind,
  GroupDeadlockResolution,
  MosaicItem,
  MultiOriginConvergenceResult,
  OriginTravelerInput,
  OutboundCommEntry,
  OutboundCommsService,
  PeerAudioGainState,
  PreSolvedAudible,
  ReflexVoiceMatch,
  SurprisePlanRecord,
  VillaBedroomEquityResult,
} from '@oasis/shared';

export interface TripLayer5Context {
  surprises: SurprisePlanRecord[];
  lastWhisperSummary: string | null;
  fairnessBoosts: Record<string, number>;
  deadlockResolution: GroupDeadlockResolution | null;
  rankedChoiceWinnerId: string | null;
  originTravelers: OriginTravelerInput[];
  convergence: MultiOriginConvergenceResult;
  villaType: '2BR Lock-Off' | '3BR Villa';
  bedroomAssignments: BedroomEquityAssignment[];
  bedroomEquity: VillaBedroomEquityResult;
  commsLogs: OutboundCommEntry[];
  activeHoldCallId: string | null;
  onTripNowOffsetMin: number;
  nowLocked: boolean;
  nowLockedIndex: number;
  activeDisruption: DisruptionAudibleBundle | null;
  audibleCompareItems: MosaicItem[] | null;
  pendingTier3Audible: PreSolvedAudible | null;
  pendingTier3CommId: string | null;
  huddleJoined: boolean;
  aiCopilotInvited: boolean;
  vadBargeInCount: number;
  lastReflexCommand: ReflexVoiceMatch | null;
  subHuddleActive: boolean;
  peerGains: Record<string, PeerAudioGainState>;
}

export interface TripLayer5Services {
  fairness: CrossDayFairnessLedger;
  comms: OutboundCommsService;
}

export const DEFAULT_LAYER5_ORIGINS: OriginTravelerInput[] = [
  { userId: 'user-maya', name: 'Maya', originIata: 'ORD' },
  { userId: 'user-alex', name: 'Alex', originIata: 'LAX' },
  { userId: 'peer-sarah', name: 'Sarah', originIata: 'JFK' },
  { userId: 'peer-marcus', name: 'Marcus', originIata: 'AUS' },
];

export const DEFAULT_LAYER5_BEDROOMS: BedroomEquityAssignment[] = [
  { userId: 'user-maya', name: 'Maya (Lead)', roomTier: 'master_king', sponsorContributionUsd: 400 },
  { userId: 'user-alex', name: 'Alex', roomTier: 'guest_queen' },
  { userId: 'peer-sarah', name: 'Sarah', roomTier: 'studio_lockoff', familySubsidyReceivedUsd: 200 },
];

export interface Layer5StoreState {
  contexts: Record<string, TripLayer5Context>;
  mediatorOpen: boolean;
  commsDrawerOpen: boolean;
  exportModalOpen: boolean;
  voiceBarOpen: boolean;
  audibleDrawerOpen: boolean;

  setMediatorOpen: (open: boolean) => void;
  setCommsDrawerOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setVoiceBarOpen: (open: boolean) => void;
  setAudibleDrawerOpen: (open: boolean) => void;
  getContext: (tripId?: string) => TripLayer5Context;

  whisperToOasis: (input: { maxNightlyUsd?: number; pacingNote?: string; dietaryNote?: string }) => number | null;
  addSurprisePlan: (item: MosaicItem, hiddenFromUserIds: string[]) => SurprisePlanRecord;
  revealSurprise: (surpriseId: string) => void;
  recordFairnessDay: (winnerIds: string[], concedingIds: string[]) => void;
  runDeadlockResolution: (campALabel: string, campBLabel: string) => GroupDeadlockResolution;
  runRankedChoiceVote: (ballots: Record<string, string[]>) => string | null;
  updateOriginTravelers: (travelers: OriginTravelerInput[]) => void;
  updateVillaEquity: (villaType: '2BR Lock-Off' | '3BR Villa', totalCostUsd: number, assignments: BedroomEquityAssignment[]) => void;

  syncSubTriggerComms: () => OutboundCommEntry[];
  startSandboxHoldCall: (scenario: 'airline_irops_hold' | 'trattoria_booking' | 'roll_in_shower_check' | 'cabin_pet_quota_check', callerJur: string, calleeJur: string) => OutboundCommEntry;
  simulateAgentAnswered: (entryId: string) => void;
  takeOverSandboxCall: (entryId: string) => void;
  stageTemplateComm: (kind: 'mvc_continuity' | 'allergy_brief' | 'eu261_claim' | 'sms_driver' | 'tier3_paid_change') => OutboundCommEntry;
  approveTier2Comm: (entryId: string) => void;
  approveTier3CommWithToken: (entryId: string, token: string) => void;

  setOnTripNowOffsetMin: (min: number) => void;
  setNowLocked: (locked: boolean) => void;
  stepNowLocked: (delta: -1 | 1, total: number) => void;
  triggerDisruption: (kind: DisruptionKind, delayMinutes?: number) => DisruptionAudibleBundle;
  openAudibleCompareMatrix: () => void;
  closeAudibleCompareMatrix: () => void;
  applyAudibleOption: (audibleId: 'audible_a' | 'audible_b', tier3Token?: string) => { applied: boolean; requiresTier3?: boolean };

  setHuddleState: (patch: Partial<Pick<TripLayer5Context, 'huddleJoined' | 'aiCopilotInvited' | 'vadBargeInCount' | 'lastReflexCommand'>>) => void;
  recomputeVoiceDucking: () => void;
  executeReflexUtterance: (utterance: string) => ReflexVoiceMatch | null;
}
