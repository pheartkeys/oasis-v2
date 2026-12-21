import type { LodStage } from '../spatial/lod';
import type {
  AttributionChip,
  EnclaveSanitizedPolicy,
  MosaicItem,
  PortfolioRole,
  SalienceDimensionKey,
  SubTriggerId,
  TierXExtractionResult,
  TraitId,
  TripDnaV2,
  UserArchetypeId,
} from '../types';

export interface CoupledInteractionWeights {
  hardEvent_x_connectionFragility: number;
  expiringFifoPoints_x_weekendCashSpike: number;
  groupDivergence_x_leastMisery: number;
  bleisureWork_x_quietWifi: number;
}

export interface CompiledSalienceMetadata {
  compiledAt: number;
  compileDurationMs: number;
  payloadBytes: number;
  precedenceRulesApplied: string[];
  temporalRunwayBand: 'scarcity_270d_plus' | 'cliff_30_90d' | 'crisis_under_24h' | 'standard';
  resourcePressureActive: boolean;
  interactions: CoupledInteractionWeights;
}

export interface SalienceCompileInput {
  tripDna: TripDnaV2;
  daysUntilDeparture?: number;
  budgetCommittedRatio?: number;
  staminaCommittedRatio?: number;
  anonymousComfortCap?: number | null;
  vetoedItemIds?: readonly string[];
  minGuests?: number;
  groupDivergenceScore?: number;
  hasExpiringFifoPoints?: boolean;
  emaTendencies?: Partial<Record<SalienceDimensionKey, number>>;
  userWeightNudges?: Partial<Record<SalienceDimensionKey, number>>;
  agencyCuratedBoost?: number;
}

export interface CompiledSalienceBundle {
  policy: EnclaveSanitizedPolicy;
  meta: CompiledSalienceMetadata;
}

export interface SignedAttributionChip extends AttributionChip {
  sign: '+' | '-';
}

export interface SpotlightRadarPip {
  itemId: string;
  title: string;
  edge: 'left' | 'right' | 'top' | 'bottom';
  normalizedPos: number;
  score: number;
}

export interface OpportunityAlertPill {
  id: string;
  title: string;
  detail: string;
  category: 'banking_cliff' | 'holding_rescue' | 'reprice' | 'churn_61d' | 'price_drop' | 'schedule_collision';
  expectedValue: number;
  cliffUrgency: number;
  focusFriction: number;
  isCriticalCollision?: boolean;
  itemId?: string;
}

export interface HaloAnchor {
  query: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
  radiusKm: number;
  isochroneWalkMin: number;
  isochroneTransitMin: number;
  isochroneDriveMin: number;
  resolveMs: number;
}

export interface HaloBatchSearchResult {
  anchor: HaloAnchor;
  wave1Count: number;
  wave1Ms: number;
  wave2Ms: number;
  totalItems: number;
  centerChunkCount: number;
  surroundingChunksCount: number;
  deduplicatedCount: number;
  items: MosaicItem[];
}

export type EliminationReason =
  | 'just_this_one'
  | 'too_pricey'
  | 'too_far'
  | 'wrong_vibe';

export interface EliminationDecision {
  itemId: string;
  reason: EliminationReason;
  clusterTriggered: boolean;
  mutatedEma: boolean;
  sessionNudgeDimension?: SalienceDimensionKey;
  sessionNudgeDelta?: number;
  emaDimension?: SalienceDimensionKey;
  emaDelta?: number;
}

export interface DistilledDomPayload {
  sourceUrl: string;
  rawBytes: number;
  distilledText: string;
  estimatedTokens: number;
  jsonLdCount: number;
  requiresHumanAssist: boolean;
  wafSignature: string | null;
  extraction: TierXExtractionResult;
}

export type ScoutDutyKind =
  | 'hidden_resort_fee'
  | 'physical_clearance'
  | 'abound_61d_churn'
  | 'dining_waitlist';

export interface ScoutDutyTask {
  id: string;
  itemId: string;
  title: string;
  url: string;
  kind: ScoutDutyKind;
  expectedValueUsd: number;
  subTriggers?: readonly SubTriggerId[];
  rawHtmlOverride?: string;
}

export interface ScoutFinding {
  taskId: string;
  itemId: string;
  title: string;
  kind: ScoutDutyKind;
  badgeText: string;
  tokensUsed: number;
  requiresHumanAssist: boolean;
  verifiedSpecs: Record<string, unknown>;
  mandatoryLocalFee: number | null;
  verifiedAt: number;
}

export interface PortfolioMixSummary {
  counts: Record<PortfolioRole, number>;
  ratios: Record<PortfolioRole, number>;
  archetypeId: UserArchetypeId;
  activeTraits: readonly TraitId[];
  lodStage: LodStage;
}
