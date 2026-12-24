import type {
  TierXExtractionResult,
  TierYSpatialSteerResult,
  TierZDecisionResult,
  TripDnaV2,
  UserArchetypeId,
  VelocityMode,
} from '../types';
import type { SubscriptionId } from './subscriptions';

export type GovernanceTier =
  | 'reflex_zero'
  | 'gem2_jev_extract'
  | 'small_fast'
  | 'frontier_reasoning';

export type GovernanceTierLabel = 'Tier 0' | 'Tier X' | 'Tier Y' | 'Tier Z';

export const TIER_TO_LABEL: Record<GovernanceTier, GovernanceTierLabel> = {
  reflex_zero: 'Tier 0',
  gem2_jev_extract: 'Tier X',
  small_fast: 'Tier Y',
  frontier_reasoning: 'Tier Z',
};

export type ByosProviderId = 'claude' | 'codex' | 'antigravity' | 'grok' | 'local_http';

export type GovernanceTaskKind =
  | 'reflex_command'
  | 'untrusted_extract'
  | 'spatial_steer'
  | 'card_explain'
  | 'arbitrage_synthesis'
  | 'group_mediation'
  | 'scenario_compare'
  | 'disruption_audible'
  | 'compound_intake_dag';

export type GovernanceTargetSurface =
  | 'spatial_hud'
  | 'public_thread'
  | 'pairwise_dm'
  | 'card_workbench'
  | 'advisor_backstage'
  | 'mission_control';

export type GovernanceObjective =
  | 'min_latency'
  | 'balanced'
  | 'max_reasoning'
  | 'quota_conservation';

export type ActiveBotId = '@oasis' | '@scout' | '@concierge';
export type ThinkingEffort = 'none' | 'low' | 'medium' | 'high';
export type PoolStrategy = 'fillFirst' | 'spread';
export type ExecutionPattern =
  | 'reflex_direct'
  | 'single_model_direct'
  | 'speculative_dual_track'
  | 'multi_model_fanout_dag';

export interface GovernanceTripContext {
  velocityMode: VelocityMode;
  coupledConstraintCount: number;
  activeTraitCount: number;
  hasActiveDisruption?: boolean;
  hasBankingOrHoldingCliff?: boolean;
  containsRawEnclavePii?: boolean;
}

export interface GovernanceOpportunityValue {
  estimatedSavingsUsd: number;
  isBackgroundTask?: boolean;
  isCrisisOrCliff?: boolean;
}

export interface GovernanceRequest {
  tripId: string;
  task: GovernanceTaskKind;
  targetSurface: GovernanceTargetSurface;
  objective: GovernanceObjective;
  userArchetype: UserArchetypeId;
  tripContext: GovernanceTripContext;
  opportunityValue: GovernanceOpportunityValue;
  tripDna: TripDnaV2;
  activeBot?: ActiveBotId;
  userInput: string;
  commandSource?: 'voice' | 'text';
  untrustedSourceKind?: TierXExtractionResult['sourceKind'];
  hudSummary?: Record<string, unknown>;
  computedContext?: Record<string, unknown>;
  preferDualTrack?: boolean;
}

export interface CandidateModelSpec {
  id: string;
  provider: ByosProviderId;
  tier: Exclude<GovernanceTier, 'reflex_zero'>;
  displayName: string;
  latencyScore: number;
  reasoningScore: number;
  extractionScore: number;
  costEfficiency: number;
  supportsLocalEnclave: boolean;
  backupModels: readonly string[];
}

export interface PoolAccountRecord {
  accountId: string;
  provider: ByosProviderId;
  label: string;
  homeDir: string;
  authMode: 'oauth' | 'device_code' | 'api_key' | 'local';
  healthy: boolean;
  shortWindowRemainingPct: number;
  longWindowRemainingPct: number;
  activeRequests: number;
  lastUsedAt: number;
}

export interface Stage1SelectionResult {
  tier: GovernanceTier;
  tierLabel: GovernanceTierLabel;
  selectedModelId: string;
  provider: ByosProviderId | 'local_reflex';
  combinatorialCoupling: number;
  promotedToFrontier: boolean;
  dimensionScores: Record<string, number>;
  reason: string;
  routingDurationMs: number;
}

export interface Stage2ConfigurationResult {
  tier: GovernanceTier;
  sliceMode: 'none' | 'schema_only' | 'compact_hud' | 'full_skill_and_traits';
  loadedFiles: string[];
  estimatedTokens: number;
  temperature: number;
  thinkingEffort: ThinkingEffort;
  toolsAllowed: boolean;
  requireLocalEnclave: boolean;
  backstageRedacted: boolean;
  systemPrompt: string;
}

export interface Stage3AllocationResult {
  strategy: PoolStrategy;
  provider: ByosProviderId | 'local_reflex';
  modelId: string;
  accountId: string | null;
  accountLabel: string;
  usedFailover: boolean;
  failoverChain: string[];
  downgradedForCrisisReserve: boolean;
  frontierHeadroomPct: number;
  reason: string;
}

export interface GovernanceDagNodeTrace {
  nodeId: string;
  label: string;
  tier: GovernanceTierLabel;
  modelId: string;
  provider: ByosProviderId | 'local_reflex';
  durationMs: number;
  status: 'completed' | 'escalated' | 'blocked_injection';
  summary: string;
}

export interface Stage4DelegationTrace {
  traceId: string;
  answeredBy: { subscription: SubscriptionId; modelId: string } | null;
  note: string | null;
  tripId: string;
  pattern: ExecutionPattern;
  stage1: Stage1SelectionResult;
  stage2: Stage2ConfigurationResult;
  stage3: Stage3AllocationResult;
  nodes: GovernanceDagNodeTrace[];
  escalatedToFrontier: boolean;
  escalationReason: string | null;
  totalDurationMs: number;
  tierXResult?: TierXExtractionResult;
  tierYResult?: TierYSpatialSteerResult;
  tierZResult?: TierZDecisionResult;
  replyText: string;
  createdAt: number;
}

export type SkillFileLoader = (relativePath: string) => string | null;

export const CANDIDATE_MODELS: readonly CandidateModelSpec[] = [
  {
    id: 'gemini-2.5-flash-lite',
    provider: 'antigravity',
    tier: 'gem2_jev_extract',
    displayName: 'Gemini 2.5 Flash-Lite (Tier X)',
    latencyScore: 0.98,
    reasoningScore: 0.62,
    extractionScore: 0.96,
    costEfficiency: 0.99,
    supportsLocalEnclave: false,
    backupModels: ['qwen-2.5-7b-local', 'claude-haiku-4-5', 'gpt-5-mini'],
  },
  {
    id: 'qwen-2.5-7b-local',
    provider: 'local_http',
    tier: 'gem2_jev_extract',
    displayName: 'Qwen 2.5 7B Local Enclave',
    latencyScore: 0.88,
    reasoningScore: 0.58,
    extractionScore: 0.86,
    costEfficiency: 1.0,
    supportsLocalEnclave: true,
    backupModels: ['llama-3.3-70b-local'],
  },
  {
    id: 'gemini-2.5-flash',
    provider: 'antigravity',
    tier: 'small_fast',
    displayName: 'Gemini 2.5 Flash (Tier Y)',
    latencyScore: 0.95,
    reasoningScore: 0.78,
    extractionScore: 0.9,
    costEfficiency: 0.94,
    supportsLocalEnclave: false,
    backupModels: ['claude-haiku-4-5', 'gpt-5-mini', 'grok-3-mini', 'qwen-2.5-7b-local'],
  },
  {
    id: 'claude-haiku-4-5',
    provider: 'claude',
    tier: 'small_fast',
    displayName: 'Claude 4.5 Haiku (Tier Y)',
    latencyScore: 0.91,
    reasoningScore: 0.82,
    extractionScore: 0.88,
    costEfficiency: 0.9,
    supportsLocalEnclave: false,
    backupModels: ['gemini-2.5-flash', 'gpt-5-mini', 'grok-3-mini'],
  },
  {
    id: 'gpt-5-mini',
    provider: 'codex',
    tier: 'small_fast',
    displayName: 'GPT-5 Mini (Tier Y)',
    latencyScore: 0.9,
    reasoningScore: 0.81,
    extractionScore: 0.87,
    costEfficiency: 0.91,
    supportsLocalEnclave: false,
    backupModels: ['gemini-2.5-flash', 'claude-haiku-4-5'],
  },
  {
    id: 'grok-3-mini',
    provider: 'grok',
    tier: 'small_fast',
    displayName: 'Grok 3 Mini (Tier Y)',
    latencyScore: 0.89,
    reasoningScore: 0.79,
    extractionScore: 0.83,
    costEfficiency: 0.9,
    supportsLocalEnclave: false,
    backupModels: ['gemini-2.5-flash', 'claude-haiku-4-5'],
  },
  {
    id: 'claude-opus-4-6',
    provider: 'claude',
    tier: 'frontier_reasoning',
    displayName: 'Claude Opus 4.6 (Tier Z)',
    latencyScore: 0.62,
    reasoningScore: 0.99,
    extractionScore: 0.92,
    costEfficiency: 0.55,
    supportsLocalEnclave: false,
    backupModels: ['gpt-5-codex', 'gemini-2.5-pro', 'grok-4', 'llama-3.3-70b-local'],
  },
  {
    id: 'gpt-5-codex',
    provider: 'codex',
    tier: 'frontier_reasoning',
    displayName: 'GPT-5 Codex (Tier Z)',
    latencyScore: 0.68,
    reasoningScore: 0.97,
    extractionScore: 0.93,
    costEfficiency: 0.64,
    supportsLocalEnclave: false,
    backupModels: ['claude-opus-4-6', 'gemini-2.5-pro', 'grok-4'],
  },
  {
    id: 'gemini-2.5-pro',
    provider: 'antigravity',
    tier: 'frontier_reasoning',
    displayName: 'Gemini 2.5 Pro (Tier Z)',
    latencyScore: 0.72,
    reasoningScore: 0.96,
    extractionScore: 0.95,
    costEfficiency: 0.72,
    supportsLocalEnclave: false,
    backupModels: ['claude-opus-4-6', 'gpt-5-codex', 'grok-4'],
  },
  {
    id: 'grok-4',
    provider: 'grok',
    tier: 'frontier_reasoning',
    displayName: 'Grok 4 (Tier Z)',
    latencyScore: 0.7,
    reasoningScore: 0.94,
    extractionScore: 0.89,
    costEfficiency: 0.68,
    supportsLocalEnclave: false,
    backupModels: ['claude-opus-4-6', 'gpt-5-codex', 'gemini-2.5-pro'],
  },
  {
    id: 'llama-3.3-70b-local',
    provider: 'local_http',
    tier: 'frontier_reasoning',
    displayName: 'Llama 3.3 70B Local Enclave',
    latencyScore: 0.58,
    reasoningScore: 0.85,
    extractionScore: 0.84,
    costEfficiency: 1.0,
    supportsLocalEnclave: true,
    backupModels: ['qwen-2.5-7b-local'],
  },
];
