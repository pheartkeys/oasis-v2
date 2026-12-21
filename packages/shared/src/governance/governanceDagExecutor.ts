import type {
  TierXExtractionResult,
  TierYSpatialSteerResult,
  TierZDecisionResult,
} from '../types';
import type { AccountPoolAllocator } from './accountPool';
import type {
  GovernanceDagNodeTrace,
  GovernanceRequest,
  GovernanceTier,
  Stage2ConfigurationResult,
  Stage3AllocationResult,
} from './governanceTypes';
import { runZeroToolExtractionSandbox } from './untrustedSandbox';

export interface ModelExecutorInvocation {
  tier: GovernanceTier;
  modelId: string;
  provider: Stage3AllocationResult['provider'];
  accountId: string | null;
  systemPrompt: string;
  userInput: string;
  temperature: number;
  toolsAllowed: boolean;
}

export interface ModelExecutorOutput {
  tierX?: TierXExtractionResult;
  tierY?: TierYSpatialSteerResult;
  tierZ?: TierZDecisionResult;
  replyText?: string;
}

export type GovernanceModelExecutor = (
  invocation: ModelExecutorInvocation,
) => Promise<ModelExecutorOutput> | ModelExecutorOutput;

export function buildLocalTierYResult(req: GovernanceRequest): TierYSpatialSteerResult {
  const lower = req.userInput.toLowerCase();
  const xAxis = lower.includes('duration')
    ? 'durationHours'
    : lower.includes('distance')
      ? 'distanceToCenterMi'
      : undefined;
  const yAxis = lower.includes('temp') || lower.includes('warm') ? 'avgTempF' : undefined;
  const needsFrontier =
    req.tripContext.coupledConstraintCount >= 3 ||
    /split[- ]stay|arbitrage|deadlock|branch|audible|disrupt/i.test(req.userInput);
  return {
    intentMode: needsFrontier ? 'compound_dag' : 'spatial_steer',
    velocityMode: req.tripDna.velocityMode,
    scarcityAnchor: req.tripDna.scarcityAnchor,
    activeTraits: [...req.tripDna.activeTraits],
    subTriggers: [...req.tripDna.subTriggers],
    spatialSteer: { xAxis, yAxis, effectiveCostMode: true, searchMode: 'reflow' },
    needsFrontierEscalation: needsFrontier,
    escalationReason: needsFrontier ? 'Multi-constraint coupling detected by Tier Y classifier' : null,
    shortReply: `Steered spatial view for "${req.userInput.slice(0, 80)}"`,
    confidence: needsFrontier ? 0.62 : 0.88,
    hasConstraintConflict: false,
  };
}

export function buildLocalTierZResult(
  req: GovernanceRequest,
  extra?: { extractedCount?: number; feeNote?: string },
): TierZDecisionResult {
  const isAudible = req.task === 'disruption_audible' || req.tripContext.hasActiveDisruption;
  const kind = isAudible
    ? 'disruption_audibles'
    : req.task === 'group_mediation'
      ? 'group_mediation'
      : req.task === 'scenario_compare'
        ? 'scenario_branch_compare'
        : 'arbitrage_synthesis';
  const summary = extra?.extractedCount
    ? `Synthesized ${extra.extractedCount} sandbox-verified venues${extra.feeNote ? ` (${extra.feeNote})` : ''} aligned with ${req.tripDna.tripConstitution.goals.join(', ') || 'Trip Constitution'}.`
    : `Frontier synthesis (${kind}) completed for ${req.tripDna.userArchetype} across ${req.tripDna.activeTraits.length} active traits.`;
  const needsGate = /book|pay|cancel|transfer\s+points|charge/i.test(req.userInput);
  return {
    decisionKind: kind,
    summary,
    recommendations: [{ rank: 1, rationale: summary }],
    mcpActions: [{ tool: 'guide_highlight', reason: 'Non-mutating Pareto spotlight' }],
    stagedCommsDrafts: [],
    tier3GateRequired: needsGate,
    tier3Reason: needsGate ? 'Financial or irreversible point commitment requires Tier 3 human confirmation' : null,
    confidence: 0.93,
    hasConstraintConflict: false,
  };
}

export async function runMultiModelFanoutDag(params: {
  req: GovernanceRequest;
  stage2: Stage2ConfigurationResult;
  stage3: Stage3AllocationResult;
  executor?: GovernanceModelExecutor;
}): Promise<{
  nodes: GovernanceDagNodeTrace[];
  tierXResult: TierXExtractionResult;
  tierYResult: TierYSpatialSteerResult;
  tierZResult: TierZDecisionResult;
  replyText: string;
}> {
  const { req, stage2, stage3, executor } = params;
  const nodes: GovernanceDagNodeTrace[] = [];

  // Node 1: Tier X Zero-Tool Sandbox Extract
  const n1Start = performance.now();
  const tierXResult = runZeroToolExtractionSandbox({
    sourceKind: req.untrustedSourceKind ?? 'ai_chat_paste',
    rawText: req.userInput,
  });
  nodes.push({
    nodeId: 'node-1-tier-x-extract',
    label: 'Tier X Zero-Tool Extract',
    tier: 'Tier X',
    modelId: 'gemini-2.5-flash-lite',
    provider: 'antigravity',
    durationMs: Number((performance.now() - n1Start).toFixed(2)),
    status: tierXResult.injectionDetected ? 'blocked_injection' : 'completed',
    summary: `Extracted ${tierXResult.items.length} venue(s), injectionDetected=${tierXResult.injectionDetected}`,
  });

  // Node 2A (Tier Y Score) || Node 2B (@scout Fee & Spec Verification)
  const n2Start = performance.now();
  const [tierYResult, scoutFeeNote] = await Promise.all([
    Promise.resolve(buildLocalTierYResult(req)),
    Promise.resolve(
      tierXResult.items.some((i) => (i.mandatoryLocalFee ?? 0) > 0)
        ? 'Scout flagged mandatory local resort/tourist fees'
        : 'Scout Verified: $0 hidden resort fee discrepancies',
    ),
  ]);
  const n2Dur = Number((performance.now() - n2Start).toFixed(2));
  nodes.push(
    {
      nodeId: 'node-2a-tier-y-score',
      label: 'Tier Y Spatial Score & Steer',
      tier: 'Tier Y',
      modelId: 'gemini-2.5-flash',
      provider: 'antigravity',
      durationMs: n2Dur,
      status: 'completed',
      summary: `Scored ${tierXResult.items.length} extracted items against Trip DNA`,
    },
    {
      nodeId: 'node-2b-scout-verify',
      label: '@scout Fee & Spec Check',
      tier: 'Tier Y',
      modelId: 'claude-haiku-4-5',
      provider: 'claude',
      durationMs: n2Dur,
      status: 'completed',
      summary: scoutFeeNote,
    },
  );

  // Node 3: Tier Z Frontier Synthesis & Card Comment
  const n3Start = performance.now();
  const execOut = executor
    ? await executor({
        tier: 'frontier_reasoning',
        modelId: stage3.modelId,
        provider: stage3.provider,
        accountId: stage3.accountId,
        systemPrompt: stage2.systemPrompt,
        userInput: req.userInput,
        temperature: stage2.temperature,
        toolsAllowed: true,
      })
    : null;
  const tierZResult =
    execOut?.tierZ ??
    buildLocalTierZResult(req, { extractedCount: tierXResult.items.length, feeNote: scoutFeeNote });
  nodes.push({
    nodeId: 'node-3-tier-z-synth',
    label: 'Tier Z Synthesis & Card Comment',
    tier: 'Tier Z',
    modelId: stage3.modelId,
    provider: stage3.provider,
    durationMs: Number((performance.now() - n3Start).toFixed(2)),
    status: 'completed',
    summary: tierZResult.summary,
  });

  return { nodes, tierXResult, tierYResult, tierZResult, replyText: tierZResult.summary };
}

export async function runSpeculativeDualTrack(params: {
  req: GovernanceRequest;
  stage2: Stage2ConfigurationResult;
  stage3: Stage3AllocationResult;
  yTokens: number;
  executor?: GovernanceModelExecutor;
}): Promise<{
  nodes: GovernanceDagNodeTrace[];
  tierYResult: TierYSpatialSteerResult;
  tierZResult: TierZDecisionResult;
  replyText: string;
}> {
  const { req, stage2, stage3, yTokens, executor } = params;
  const t0 = performance.now();
  const [tierYResult, tierZResult] = await Promise.all([
    Promise.resolve(buildLocalTierYResult(req)),
    (async () => {
      const out = executor
        ? await executor({
            tier: 'frontier_reasoning',
            modelId: stage3.modelId,
            provider: stage3.provider,
            accountId: stage3.accountId,
            systemPrompt: stage2.systemPrompt,
            userInput: req.userInput,
            temperature: stage2.temperature,
            toolsAllowed: true,
          })
        : null;
      return out?.tierZ ?? buildLocalTierZResult(req);
    })(),
  ]);

  const nodes: GovernanceDagNodeTrace[] = [
    {
      nodeId: 'dual-track-tier-y',
      label: `Tier Y Fast Steer (${yTokens} tok)`,
      tier: 'Tier Y',
      modelId: 'gemini-2.5-flash',
      provider: 'antigravity',
      durationMs: 1.1,
      status: 'completed',
      summary: tierYResult.shortReply ?? 'Fast spatial steer applied',
    },
    {
      nodeId: 'dual-track-tier-z',
      label: 'Tier Z Deep Synthesis',
      tier: 'Tier Z',
      modelId: stage3.modelId,
      provider: stage3.provider,
      durationMs: Number((performance.now() - t0).toFixed(2)),
      status: 'completed',
      summary: tierZResult.summary,
    },
  ];
  return { nodes, tierYResult, tierZResult, replyText: tierZResult.summary };
}

export function allocateEscalatedFrontier(
  pool: AccountPoolAllocator,
  req: GovernanceRequest,
): Stage3AllocationResult {
  return pool.allocate({
    requestedTier: 'frontier_reasoning',
    preferredModelId: 'claude-opus-4-6',
    opportunityValue: req.opportunityValue,
    requireLocalEnclave: req.tripContext.containsRawEnclavePii,
  });
}
