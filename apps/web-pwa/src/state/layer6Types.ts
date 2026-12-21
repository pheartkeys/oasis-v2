import type {
  AdvisorCardAuthRequest,
  ClosingRoomBookmark,
  DecodedGdsPnrResult,
  MosaicItem,
  PortfolioClientTrip,
  SupervisedAutopilotAction,
  TripRoomBranding,
} from '@oasis/shared';

export type AdvisorSubMode = 'closing_room' | 'mission_control';
export type SoloInGroupViewMode = 'my_view' | 'group_view';

export interface DirectorUiState {
  active: boolean;
  playing: boolean;
  elapsedMs: number;
  currentAct: 1 | 2 | 3 | 4 | 5 | 6;
  actTitle: string;
  caption: string;
  cleanCaptureChrome: boolean;
  pausedByHuman: boolean;
}

export interface Layer6StoreState {
  advisorSubMode: AdvisorSubMode;
  clientFrontstagePreview: boolean;
  branding: TripRoomBranding;
  agencyCuratedBoost: number;
  hostSplitPercent: 80 | 90;
  planningFeeUsd: number;
  receivedCommissionSegmentIds: string[];
  cardAuthRequests: AdvisorCardAuthRequest[];
  bookmarks: ClosingRoomBookmark[];
  lastDecodedPnr: DecodedGdsPnrResult | null;

  portfolioClients: PortfolioClientTrip[];
  autopilotActions: SupervisedAutopilotAction[];
  focusedClientTripId: string | null;
  missionControlCompareItems: MosaicItem[] | null;
  missionControlCompareClientId: string | null;

  roleConsoleOpen: boolean;
  advisorDrawerOpen: boolean;
  advisorLedgerOpen: boolean;
  coordinatorAttendeeCount: number;
  coordinatorPerDiemUsd: number;
  soloInGroupView: SoloInGroupViewMode;

  director: DirectorUiState;

  setAdvisorSubMode: (mode: AdvisorSubMode) => void;
  setClientFrontstagePreview: (preview: boolean) => void;
  updateBranding: (patch: Partial<TripRoomBranding>) => void;
  setAgencyCuratedBoost: (boost: number) => void;
  setHostSplitPercent: (pct: 80 | 90) => void;
  setPlanningFeeUsd: (usd: number) => void;
  toggleCommissionReceived: (segmentId: string) => void;
  issueCardAuthRequest: (input: { clientName: string; amountUsd: number; supplierName: string; last4Hint: string; tier3ApprovalToken: string }) => AdvisorCardAuthRequest;
  saveClosingRoomBookmark: (name: string, clientNote: string) => ClosingRoomBookmark;
  presentClosingRoomBookmark: (bookmarkId: string) => ClosingRoomBookmark | null;
  decodeAndImportPnr: (rawPnr: string, importToDock?: boolean) => DecodedGdsPnrResult;

  triggerPortfolioIropsWave: () => void;
  setFocusedClientTripId: (id: string | null) => void;
  openMissionControlCompare: (clientTripId: string) => void;
  closeMissionControlCompare: () => void;
  approveAutopilotActionAsAdvisor: (actionId: string, tier3Token?: string) => { allowed: boolean; status: string; reason: string };
  rejectAutopilotAction: (actionId: string) => void;

  setRoleConsoleOpen: (open: boolean) => void;
  setAdvisorDrawerOpen: (open: boolean) => void;
  setAdvisorLedgerOpen: (open: boolean) => void;
  setCoordinatorConfig: (attendeeCount: number, perDiemUsd: number) => void;
  setSoloInGroupView: (mode: SoloInGroupViewMode) => void;
  patchDirector: (patch: Partial<DirectorUiState>) => void;
}
