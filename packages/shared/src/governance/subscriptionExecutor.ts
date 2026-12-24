import { ALL_AXIS_KEYS } from '../spatial/axisUtils';
import type { MosaicPriority, TierYSpatialSteerResult, TierZDecisionResult } from '../types';
import { buildLocalTierYResult, buildLocalTierZResult, type GovernanceModelExecutor } from './governanceDagExecutor';
import type {
  CommandKind,
  CommandModelChoice,
  SubscriptionPromptRequest,
  SubscriptionPromptResult,
} from './subscriptions';

const TIMEOUT_MS: Record<CommandKind, number> = { voice: 15_000, utility: 45_000, reasoning: 150_000 };

export function createSubscriptionExecutor(deps: {
  getChoice: (kind: CommandKind) => CommandModelChoice | null;
  prompt: (req: SubscriptionPromptRequest) => Promise<SubscriptionPromptResult>;
}): GovernanceModelExecutor {
  return async (invocation) => {
    const { tier, commandKind, requestId, systemPrompt, userInput, fallback } = invocation;
    if (tier !== 'small_fast' && tier !== 'frontier_reasoning') return {};
    const choice = deps.getChoice(commandKind);
    if (!choice) return {};

    let result: SubscriptionPromptResult;
    try {
      result = await deps.prompt({
        requestId, choice, system: systemPrompt, text: userInput, timeoutMs: TIMEOUT_MS[commandKind],
      });
    } catch {
      return { note: 'I couldn’t reach your model, so I used the built-in answer.' };
    }
    if (!result.ok || !result.text.trim()) {
      return { note: 'Your model didn’t reply, so I used the built-in answer.' };
    }

    const answeredBy = { subscription: choice.subscription, modelId: result.modelId || choice.modelId };
    if (tier === 'small_fast') {
      const tierY = parseModelReply(tier, result.text, fallback?.tierY ?? buildLocalTierYResult(invocation));
      return { tierY, answeredBy };
    }
    const tierZ = parseModelReply(tier, result.text, fallback?.tierZ ?? buildLocalTierZResult(invocation));
    return { tierZ, answeredBy };
  };
}

type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Track string escapes and nesting so a brace in a reply or a truncated later draft
// cannot displace the most recent complete result.
function lastObject(text: string): Fields | undefined {
  let last: Fields | undefined;
  let start = 0;
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '\\') i++;
      else if (ch === '"' || ch === '\n') quoted = false;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === '{') {
      if (depth++ === 0) start = i;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth > 0) continue;
      try {
        last = JSON.parse(text.slice(start, i + 1), (key, value) =>
          key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value);
      } catch {
        // Ignore non-JSON fragments in the surrounding text.
      }
    }
  }
  return last;
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function priorities(entries: unknown[]): MosaicPriority[] {
  const result: MosaicPriority[] = [];
  for (const entry of entries) {
    if (!isObject(entry)) continue;
    const { ref, urgency, reason } = entry;
    if (typeof ref !== 'string' || !ref.trim() || !finite(urgency) || typeof reason !== 'string') continue;
    result.push({ ref, urgency: clamp(urgency), reason: reason.slice(0, 60) });
    if (result.length === 5) break;
  }
  return result;
}

function readSteer(data: Fields, fallback: TierYSpatialSteerResult): TierYSpatialSteerResult {
  const result = { ...fallback };
  const { intentMode, velocityMode, spatialSteer, salienceNudges, shortReply, escalationReason } = data;
  if (intentMode === 'spatial_steer' || intentMode === 'ai_guide' || intentMode === 'group_message' || intentMode === 'compound_dag') {
    result.intentMode = intentMode;
  }
  if (velocityMode === 'express' || velocityMode === 'campaign' || velocityMode === 'crisis_triage') {
    result.velocityMode = velocityMode;
  }
  if (typeof data.scarcityAnchor === 'string') result.scarcityAnchor = data.scarcityAnchor;
  for (const key of ['activeTraits', 'subTriggers'] as const) {
    const values = data[key];
    if (Array.isArray(values)) result[key] = values.filter((value) => typeof value === 'string');
  }
  if (isObject(data.filters)) result.filters = data.filters;
  if (isObject(spatialSteer)) {
    const steer: TierYSpatialSteerResult['spatialSteer'] = {};
    const { xAxis, yAxis, searchMode, effectiveCostMode, locationAnchorQuery } = spatialSteer;
    if (typeof xAxis === 'string' && ALL_AXIS_KEYS.some((axis) => axis === xAxis)) steer.xAxis = xAxis;
    if (typeof yAxis === 'string' && ALL_AXIS_KEYS.some((axis) => axis === yAxis)) steer.yAxis = yAxis;
    if (searchMode === 'reflow' || searchMode === 'spotlight') steer.searchMode = searchMode;
    if (typeof effectiveCostMode === 'boolean') steer.effectiveCostMode = effectiveCostMode;
    if (typeof locationAnchorQuery === 'string' || locationAnchorQuery === null) steer.locationAnchorQuery = locationAnchorQuery;
    result.spatialSteer = steer;
  }
  if (isObject(salienceNudges)) {
    result.salienceNudges = {};
    for (const [key, value] of Object.entries(salienceNudges)) {
      if (finite(value)) result.salienceNudges[key] = clamp(value, -0.25, 0.25);
    }
  }
  if (typeof data.needsFrontierEscalation === 'boolean') result.needsFrontierEscalation = data.needsFrontierEscalation;
  if (typeof escalationReason === 'string' || escalationReason === null) result.escalationReason = escalationReason?.slice(0, 60) ?? null;
  if (typeof shortReply === 'string' || shortReply === null) result.shortReply = shortReply?.slice(0, 160) ?? null;
  return result;
}

function readDecision(data: Fields, fallback: TierZDecisionResult): TierZDecisionResult {
  const result = { ...fallback };
  const { decisionKind, summary, tier3Reason } = data;
  if (decisionKind === 'arbitrage_synthesis' || decisionKind === 'scenario_branch_compare' ||
      decisionKind === 'group_mediation' || decisionKind === 'disruption_audibles' || decisionKind === 'supervised_autopilot') {
    result.decisionKind = decisionKind;
  }
  if (typeof summary === 'string') result.summary = summary;
  for (const key of ['recommendations', 'mcpActions', 'stagedCommsDrafts'] as const) {
    const entries = data[key];
    if (Array.isArray(entries)) result[key] = entries.filter(isObject);
  }
  result.tier3GateRequired = fallback.tier3GateRequired || data.tier3GateRequired === true;
  if (typeof tier3Reason === 'string' || tier3Reason === null) result.tier3Reason = tier3Reason?.slice(0, 60) ?? null;
  return result;
}

export function parseModelReply(tier: 'small_fast', text: string, fallback: TierYSpatialSteerResult): TierYSpatialSteerResult;
export function parseModelReply(tier: 'frontier_reasoning', text: string, fallback: TierZDecisionResult): TierZDecisionResult;
export function parseModelReply(
  tier: 'small_fast' | 'frontier_reasoning',
  text: string,
  fallback: TierYSpatialSteerResult | TierZDecisionResult,
): TierYSpatialSteerResult | TierZDecisionResult {
  const data = lastObject(text);
  if (!data) {
    const prose = text.trim();
    if (!prose) return fallback;
    return tier === 'small_fast' ? { ...fallback, shortReply: prose.slice(0, 160) } : { ...fallback, summary: prose };
  }
  const result = 'intentMode' in fallback ? readSteer(data, fallback) : readDecision(data, fallback);
  if (finite(data.confidence)) result.confidence = clamp(data.confidence);
  if (typeof data.hasConstraintConflict === 'boolean') result.hasConstraintConflict = data.hasConstraintConflict;
  if (Array.isArray(data.mosaicPriorities)) result.mosaicPriorities = priorities(data.mosaicPriorities);
  return result;
}
