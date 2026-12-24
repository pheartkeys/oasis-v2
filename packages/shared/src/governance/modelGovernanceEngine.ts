import type {
  TierXExtractionResult,
  TierYSpatialSteerResult,
  TierZDecisionResult,
} from '../types';
import { AccountPoolAllocator } from './accountPool';
import {
  allocateEscalatedFrontier,
  buildLocalTierYResult,
  buildLocalTierZResult,
  delegateFrontier,
  delegateModel,
  runMultiModelFanoutDag,
  runSpeculativeDualTrack,
  type GovernanceModelExecutor,
  type ModelExecutorOutput,
} from './governanceDagExecutor';
import {
  CANDIDATE_MODELS,
  TIER_TO_LABEL,
  type CandidateModelSpec,
  type ExecutionPattern,
  type GovernanceDagNodeTrace,
  type GovernanceRequest,
  type GovernanceTier,
  type SkillFileLoader,
  type Stage1SelectionResult,
  type Stage2ConfigurationResult,
  type Stage3AllocationResult,
  type Stage4DelegationTrace,
} from './governanceTypes';
import { assembleTierSlicedPrompt } from './skillAssembler';
import { runZeroToolExtractionSandbox } from './untrustedSandbox';

export type { GovernanceModelExecutor, ModelExecutorInvocation, ModelExecutorOutput } from './governanceDagExecutor';
export type GovernanceTelemetryEmitter = (eventType: 'model_routed', payload: Record<string, unknown>) => void;

const COMBINATORIAL_PROMOTION_THRESHOLD = 4.5;
const SELF_ESCALATION_CONFIDENCE_FLOOR = 0.65;

export function shouldSelfEscalateResult(payload: {
  hasConstraintConflict?: boolean;
  confidence?: number;
  needsFrontierEscalation?: boolean;
}): { escalate: boolean; reason: string | null } {
  if (payload.hasConstraintConflict) {
    return { escalate: true, reason: 'Constraint conflict detected in Tier X/Y structured contract' };
  }
  if (typeof payload.confidence === 'number' && payload.confidence < SELF_ESCALATION_CONFIDENCE_FLOOR) {
    return { escalate: true, reason: `Confidence ${payload.confidence.toFixed(2)} below 0.65 escalation floor` };
  }
  if (payload.needsFrontierEscalation) {
    return { escalate: true, reason: 'Tier Y requested frontier escalation' };
  }
  return { escalate: false, reason: null };
}

function computeCombinatorialCoupling(req: GovernanceRequest): number {
  const ctx = req.tripContext;
  let score = ctx.coupledConstraintCount * 1.2 + ctx.activeTraitCount * 0.75;
  if (ctx.hasActiveDisruption || ctx.velocityMode === 'crisis_triage') score += 2.6;
  if (ctx.hasBankingOrHoldingCliff) score += 1.6;
  if (req.opportunityValue.estimatedSavingsUsd >= 400) score += 1.0;
  if (req.userArchetype === 'travel_agent' || req.userArchetype === 'vo_ts_vc_company_member') score += 0.4;
  return Number(score.toFixed(2));
}

function scoreCandidateModel(spec: CandidateModelSpec, req: GovernanceRequest, coupling: number): number {
  const obj = req.objective;
  const latW = obj === 'min_latency' ? 0.55 : obj === 'balanced' ? 0.3 : 0.15;
  const reaW = obj === 'max_reasoning' ? 0.6 : obj === 'balanced' ? 0.4 : 0.2;
  const extW = req.task === 'untrusted_extract' || req.task === 'compound_intake_dag' ? 0.55 : 0.15;
  const costW = obj === 'quota_conservation' ? 0.5 : 0.15;

  let score =
    spec.latencyScore * latW +
    spec.reasoningScore * reaW +
    spec.extractionScore * extW +
    spec.costEfficiency * costW;

  if (req.targetSurface === 'advisor_backstage' && spec.tier === 'frontier_reasoning') score += 0.18;
  if (req.userArchetype === 'oasis_company_member' && spec.provider === 'claude') score += 0.05;
  if (coupling >= COMBINATORIAL_PROMOTION_THRESHOLD && spec.tier === 'frontier_reasoning') score += 0.25;
  if (req.opportunityValue.estimatedSavingsUsd >= 500 && spec.tier === 'frontier_reasoning') score += 0.12;
  if (req.tripContext.containsRawEnclavePii && spec.supportsLocalEnclave) score += 1.0;
  return Number(score.toFixed(4));
}

/**
 * Single Unified 4-Stage Model Governance Engine (`Select -> Configure -> Allocate -> Delegate`).
 * Routes across Tier 0 (`reflex_zero`), Tier X (`gem2_jev_extract`), Tier Y (`small_fast`),
 * and Tier Z (`frontier_reasoning`) in < 2ms with zero router-LLM calls.
 */
export class ModelGovernanceEngine {
  private readonly skillLoader: SkillFileLoader;
  public readonly pool: AccountPoolAllocator;
  private readonly executor?: GovernanceModelExecutor;
  private readonly emitTelemetry?: GovernanceTelemetryEmitter;

  constructor(params: {
    skillLoader: SkillFileLoader;
    pool?: AccountPoolAllocator;
    executor?: GovernanceModelExecutor;
    emitTelemetry?: GovernanceTelemetryEmitter;
  }) {
    this.skillLoader = params.skillLoader;
    this.pool = params.pool ?? new AccountPoolAllocator();
    this.executor = params.executor;
    this.emitTelemetry = params.emitTelemetry;
  }

  public select(req: GovernanceRequest): Stage1SelectionResult {
    const t0 = performance.now();
    const coupling = computeCombinatorialCoupling(req);

    if (req.task === 'reflex_command') {
      return {
        tier: 'reflex_zero',
        tierLabel: 'Tier 0',
        selectedModelId: 'reflex-grammar-local',
        provider: 'local_reflex',
        combinatorialCoupling: coupling,
        promotedToFrontier: false,
        dimensionScores: { task: 1, targetSurface: 1, objective: 1, userArchetype: 1, tripContext: 1, opportunityValue: 0 },
        reason: 'Deterministic reflex grammar matched at Tier 0 (0 tokens)',
        routingDurationMs: Number((performance.now() - t0).toFixed(3)),
      };
    }

    let baseTier: Exclude<GovernanceTier, 'reflex_zero'> = 'small_fast';
    let promotedToFrontier = false;

    if (req.task === 'untrusted_extract') {
      baseTier = 'gem2_jev_extract';
    } else if (
      req.task === 'arbitrage_synthesis' ||
      req.task === 'group_mediation' ||
      req.task === 'scenario_compare' ||
      req.task === 'disruption_audible' ||
      req.task === 'compound_intake_dag'
    ) {
      baseTier = 'frontier_reasoning';
    } else if (coupling >= COMBINATORIAL_PROMOTION_THRESHOLD) {
      baseTier = 'frontier_reasoning';
      promotedToFrontier = true;
    }

    const requireEnclave = Boolean(req.tripContext.containsRawEnclavePii);
    const filtered = CANDIDATE_MODELS.filter((m) => m.tier === baseTier && (!requireEnclave || m.supportsLocalEnclave));
    const pool = filtered.length > 0 ? filtered : CANDIDATE_MODELS.filter((m) => (requireEnclave ? m.supportsLocalEnclave : m.tier === baseTier));

    let best = pool[0];
    let bestScore = -Infinity;
    for (const c of pool) {
      const sc = scoreCandidateModel(c, req, coupling);
      if (sc > bestScore) { bestScore = sc; best = c; }
    }

    return {
      tier: baseTier,
      tierLabel: TIER_TO_LABEL[baseTier],
      selectedModelId: best.id,
      provider: best.provider,
      combinatorialCoupling: coupling,
      promotedToFrontier,
      dimensionScores: {
        task: baseTier === 'frontier_reasoning' ? 0.95 : baseTier === 'gem2_jev_extract' ? 0.96 : 0.9,
        targetSurface: req.targetSurface === 'advisor_backstage' ? 0.94 : 0.85,
        objective: req.objective === 'max_reasoning' ? 0.95 : 0.88,
        userArchetype: 0.86,
        tripContext: Math.min(1, coupling / 6),
        opportunityValue: Math.min(1, req.opportunityValue.estimatedSavingsUsd / 800),
      },
      reason: promotedToFrontier
        ? `Promoted Tier Y -> Tier Z (${best.id}): combinatorial coupling ${coupling} >= ${COMBINATORIAL_PROMOTION_THRESHOLD}`
        : requireEnclave
          ? `Enforced local enclave (${best.id}) for raw PII protection`
          : `Selected ${best.id} (${TIER_TO_LABEL[baseTier]}) for ${req.task} on ${req.targetSurface}`,
      routingDurationMs: Number((performance.now() - t0).toFixed(3)),
    };
  }

  public configure(req: GovernanceRequest, tier: GovernanceTier): Stage2ConfigurationResult {
    return assembleTierSlicedPrompt({
      tier,
      loader: this.skillLoader,
      tripDna: req.tripDna,
      activeBot: req.activeBot ?? '@oasis',
      targetSurface: req.targetSurface,
      hudSummary: req.commandSource ? { ...req.hudSummary, commandSource: req.commandSource } : req.hudSummary,
      computedContext: req.computedContext,
      untrustedPayload: tier === 'gem2_jev_extract' ? req.userInput : undefined,
      containsRawEnclavePii: req.tripContext.containsRawEnclavePii,
    });
  }

  public allocate(req: GovernanceRequest, stage1: Stage1SelectionResult): Stage3AllocationResult {
    return this.pool.allocate({
      requestedTier: stage1.tier,
      preferredModelId: stage1.selectedModelId,
      opportunityValue: req.opportunityValue,
      requireLocalEnclave: req.tripContext.containsRawEnclavePii,
    });
  }

  public async execute(req: GovernanceRequest): Promise<Stage4DelegationTrace> {
    const t0 = performance.now();
    const stage1 = this.select(req);
    const stage2 = this.configure(req, stage1.tier);
    const stage3 = this.allocate(req, stage1);
    const nodes: GovernanceDagNodeTrace[] = [];

    const pattern: ExecutionPattern =
      stage1.tier === 'reflex_zero'
        ? 'reflex_direct'
        : req.task === 'compound_intake_dag'
          ? 'multi_model_fanout_dag'
          : req.preferDualTrack && stage1.tier === 'frontier_reasoning'
            ? 'speculative_dual_track'
            : 'single_model_direct';

    let tierXResult: TierXExtractionResult | undefined;
    let tierYResult: TierYSpatialSteerResult | undefined;
    let tierZResult: TierZDecisionResult | undefined;
    let escalatedToFrontier = false;
    let escalationReason: string | null = null;
    let replyText = '';
    let output: ModelExecutorOutput = {};
    const delegation = { req, stage2, stage3, executor: this.executor };

    if (pattern === 'multi_model_fanout_dag') {
      const dag = await runMultiModelFanoutDag(delegation);
      output = dag.output;
      nodes.push(...dag.nodes);
      tierXResult = dag.tierXResult;
      tierYResult = dag.tierYResult;
      tierZResult = dag.tierZResult;
      replyText = dag.replyText;
    } else if (pattern === 'speculative_dual_track') {
      const yCfg = this.configure(req, 'small_fast');
      const dual = await runSpeculativeDualTrack({ ...delegation, yTokens: yCfg.estimatedTokens });
      output = dual.output;
      nodes.push(...dual.nodes);
      tierYResult = dual.tierYResult;
      tierZResult = dual.tierZResult;
      replyText = dual.replyText;
    } else if (stage1.tier === 'gem2_jev_extract') {
      tierXResult = runZeroToolExtractionSandbox({
        sourceKind: req.untrustedSourceKind ?? 'dom_html',
        rawText: req.userInput,
      });
      nodes.push({
        nodeId: 'direct-tier-x',
        label: 'Tier X Zero-Tool Extract',
        tier: 'Tier X',
        modelId: stage3.modelId,
        provider: stage3.provider,
        durationMs: Number((performance.now() - t0).toFixed(2)),
        status: tierXResult.injectionDetected ? 'blocked_injection' : 'completed',
        summary: `Extracted ${tierXResult.items.length} item(s)`,
      });
      const esc = shouldSelfEscalateResult(tierXResult);
      if (esc.escalate) {
        escalatedToFrontier = true;
        escalationReason = esc.reason;
        const zAlloc = allocateEscalatedFrontier(this.pool, req);
        tierZResult = buildLocalTierZResult(req, { extractedCount: tierXResult.items.length });
        nodes.push({
          nodeId: 'escalated-tier-z',
          label: 'Confidence-Cascade Tier Z',
          tier: 'Tier Z',
          modelId: zAlloc.modelId,
          provider: zAlloc.provider,
          durationMs: 1.2,
          status: 'escalated',
          summary: esc.reason ?? 'Escalated from Tier X',
        });
      }
      replyText = tierZResult?.summary ?? `Extracted ${tierXResult.items.length} structured item(s).`;
    } else if (stage1.tier === 'small_fast') {
      const fallback = buildLocalTierYResult(req);
      output = await delegateModel(delegation, { tierY: fallback });
      tierYResult = output.tierY ?? fallback;
      replyText = tierYResult.shortReply ?? 'Updated spatial view.';
      nodes.push({
        nodeId: 'direct-tier-y',
        label: 'Tier Y Spatial Steer',
        tier: 'Tier Y',
        modelId: output.answeredBy?.modelId ?? stage3.modelId,
        provider: stage3.provider,
        durationMs: Number((performance.now() - t0).toFixed(2)),
        status: 'completed',
        summary: tierYResult.shortReply ?? 'Spatial steer applied',
      });
      const esc = shouldSelfEscalateResult(tierYResult);
      if (esc.escalate) {
        escalatedToFrontier = true;
        escalationReason = esc.reason;
        const started = performance.now();
        const zAlloc = allocateEscalatedFrontier(this.pool, req);
        const frontier = await delegateFrontier({
          ...delegation, stage2: this.configure(req, 'frontier_reasoning'), stage3: zAlloc,
        });
        tierZResult = frontier.tierZResult;
        if (frontier.output.answeredBy || !output.answeredBy) {
          output = frontier.output;
          replyText = tierZResult.summary;
        } else {
          output = { ...output, note: frontier.output.note ?? output.note };
        }
        nodes.push({
          nodeId: 'escalated-tier-z',
          label: 'Self-Escalated Tier Z',
          tier: 'Tier Z',
          modelId: frontier.output.answeredBy?.modelId ?? zAlloc.modelId,
          provider: zAlloc.provider,
          durationMs: Number((performance.now() - started).toFixed(2)),
          status: 'escalated',
          summary: esc.reason ?? 'Self-escalated from Tier Y',
        });
      }
    } else if (stage1.tier === 'frontier_reasoning') {
      ({ output, tierZResult } = await delegateFrontier(delegation));
      nodes.push({
        nodeId: 'direct-tier-z',
        label: 'Tier Z Frontier Orchestrator',
        tier: 'Tier Z',
        modelId: output.answeredBy?.modelId ?? stage3.modelId,
        provider: stage3.provider,
        durationMs: Number((performance.now() - t0).toFixed(2)),
        status: 'completed',
        summary: tierZResult.summary,
      });
      replyText = tierZResult.summary;
    } else {
      nodes.push({
        nodeId: 'reflex-tier-0',
        label: 'Tier 0 Reflex Grammar',
        tier: 'Tier 0',
        modelId: 'reflex-grammar-local',
        provider: 'local_reflex',
        durationMs: Number((performance.now() - t0).toFixed(2)),
        status: 'completed',
        summary: 'Deterministic reflex command executed locally',
      });
      replyText = 'Executed reflex command.';
    }

    const trace: Stage4DelegationTrace = {
      traceId: `gov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId: req.tripId,
      answeredBy: output.answeredBy ?? null,
      note: output.note ?? null,
      pattern,
      stage1,
      stage2,
      stage3,
      nodes,
      escalatedToFrontier,
      escalationReason,
      totalDurationMs: Number((performance.now() - t0).toFixed(3)),
      tierXResult,
      tierYResult,
      tierZResult,
      replyText,
      createdAt: Date.now(),
    };

    this.emitTelemetry?.('model_routed', {
      traceId: trace.traceId,
      tripId: req.tripId,
      task: req.task,
      tier: stage1.tierLabel,
      modelId: stage3.modelId,
      provider: stage3.provider,
      pattern,
      estimatedTokens: stage2.estimatedTokens,
      downgradedForCrisisReserve: stage3.downgradedForCrisisReserve,
      escalatedToFrontier,
      routingDurationMs: stage1.routingDurationMs,
    });
    return trace;
  }
}
