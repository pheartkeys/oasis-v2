import { splitAtJson } from '../handsfree/flightCommands';
import { FLIGHT_VERBS } from '../handsfree/flightTypes';
import { ALL_AXIS_KEYS } from '../spatial/axisUtils';
import type { MosaicPriority, TierYSpatialSteerResult, TierZDecisionResult } from '../types';
import {
  buildLocalTierYResult,
  buildLocalTierZResult,
  DEFAULT_STEER_CONFIDENCE,
  type GovernanceModelExecutor,
} from './governanceDagExecutor';
import {
  failureNote,
  type CommandKind,
  type CommandModelChoice,
  type SubscriptionPromptRequest,
  type SubscriptionPromptResult,
} from './subscriptions';
import { WEB_ADDRESS } from './untrustedSandbox';

const TIMEOUT_MS: Record<CommandKind, number> = { voice: 15_000, utility: 45_000, reasoning: 150_000 };

export function createSubscriptionExecutor(deps: {
  /** May take a moment, while a program is still starting. */
  getChoice: (kind: CommandKind) => CommandModelChoice | null | Promise<CommandModelChoice | null>;
  prompt: (req: SubscriptionPromptRequest) => Promise<SubscriptionPromptResult>;
}): GovernanceModelExecutor {
  return async (invocation) => {
    const { tier, commandKind, requestId, systemPrompt, userInput, fallback } = invocation;
    if (tier !== 'small_fast' && tier !== 'frontier_reasoning') return {};
    const choice = await deps.getChoice(commandKind);
    if (!choice) return {};

    let result: SubscriptionPromptResult;
    try {
      result = await deps.prompt({
        requestId, choice, system: systemPrompt, text: userInput, timeoutMs: TIMEOUT_MS[commandKind],
      });
    } catch {
      return { note: 'I couldn’t reach your model.' };
    }
    if (!result.ok || !result.text.trim()) {
      return { note: failureNote(result, choice) ?? 'Your model didn’t reply.' };
    }

    const fields = readReply(tier, result.text);
    if (!fields || (tier === 'frontier_reasoning' && !fields.summary?.trim())) {
      return { note: 'I couldn’t read your model’s reply.' };
    }
    const local = tier === 'small_fast'
      ? fallback?.tierY ?? buildLocalTierYResult(invocation)
      : fallback?.tierZ ?? buildLocalTierZResult(invocation);
    const reply = withFallback(fields, local);
    const answeredBy = { subscription: choice.subscription, modelId: result.modelId || choice.modelId };
    return 'intentMode' in reply ? { tierY: reply, answeredBy } : { tierZ: reply, answeredBy };
  };
}

type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Pair braces first. A line starting with an object can restart a cut-off draft,
// but stays nested when the surrounding pretty-printed object actually closes.
// Only disjoint ranges are parsed, even for long runs of unmatched braces.
function lastObject(text: string): Fields | undefined {
  const ranges: { start: number; end: number }[] = [];
  const opens: number[] = [];
  const arrayDepths: number[] = [];
  const inlineObject = /\{\s*["}]/y;
  let quoted = false;
  let lineStart = true;
  let arrayItem = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r') {
      lineStart = true;
      quoted = false;
      continue;
    }
    if (!quoted && /\s/.test(ch)) continue;
    if (quoted) {
      if (ch === '\\' && text[i + 1] !== '\n' && text[i + 1] !== '\r') i++;
      else if (ch === '"') quoted = false;
    } else if (ch === '"' && opens.length) {
      quoted = true;
      arrayItem = false;
    } else if (ch === '{') {
      if (!lineStart && !opens.length) {
        inlineObject.lastIndex = i;
        if (!inlineObject.test(text)) continue;
      }
      if (!opens.length || (lineStart && !arrayItem)) {
        opens.push(ranges.length);
        ranges.push({ start: i, end: 0 });
      } else {
        opens.push(-1);
      }
    } else if (ch === '}' && opens.length) {
      const index = opens.pop()!;
      if (index >= 0) ranges[index].end = i + 1;
    }
    // A completed array item stays nested even if the draft never closes.
    // A comma inside a child object is not an array separator.
    if (!quoted) {
      if (ch === '[') arrayDepths.push(opens.length);
      if (ch === ']') arrayDepths.pop();
      arrayItem = ch === '[' || (ch === ',' && arrayDepths.at(-1) === opens.length);
    }
    lineStart = false;
  }

  let last: Fields | undefined;
  let consumed = 0;
  for (const { start, end } of ranges) {
    if (!end || start < consumed) continue;
    consumed = end;
    try {
      last = JSON.parse(text.slice(start, end), (key, value) =>
        key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value);
    } catch {
      // Ignore non-JSON fragments in the surrounding text.
    }
  }
  return last;
}

function splitReply(text: string) {
  const lines = text.split(/\r\n?|\n/);
  const prose: string[] = [];
  let spoken = '';
  for (let i = 0; i < lines.length; i++) {
    const [words, json] = splitAtJson(lines[i]);
    const line = words.trim();
    if (!line && json || line.startsWith('{') || line.startsWith('```') || line.startsWith('~~~')) break;
    const command = line.replace(/^[->]\s+/, '').replace(/\.$/, '');
    const [verb, arg] = command.split(/\s+/, 2);
    const commandArgs = !arg || /^[#"]/.test(arg) || /^(axis|filter|zoom|pan|mode)$/.test(verb);
    if (commandArgs && FLIGHT_VERBS.some((v) => v === verb)) {
      const match = /^(?:say|done)\s+"((?:[^"\\]|\\.)*)"$/.exec(command);
      if (match) spoken = match[1].replace(/\\"/g, '"').trim();
      lines[i] = json;
    } else {
      prose.push(words);
    }
    if (json) break;
  }
  return { object: lastObject(lines.join('\n')), prose: prose.join('\n').trim(), spoken };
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
    result.push({ ref, urgency: clamp(urgency), reason: WEB_ADDRESS.test(reason) ? '' : reason.slice(0, 60) });
    if (result.length === 5) break;
  }
  return result;
}

function readSteer(data: Fields): Partial<TierYSpatialSteerResult> {
  const result: Partial<TierYSpatialSteerResult> = {};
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
  if (typeof escalationReason === 'string' || escalationReason === null) result.escalationReason = escalationReason;
  if (typeof shortReply === 'string' || shortReply === null) result.shortReply = shortReply?.slice(0, 160) ?? null;
  return result;
}

function approvalReason(reason: string): string {
  if (reason.length <= 200) return reason;
  const prefix = reason.slice(0, 200);
  if (/\s/.test(reason[200])) return prefix.trimEnd();
  return prefix.replace(/\S+$/, '').trimEnd() || prefix;
}

function readDecision(data: Fields): Partial<TierZDecisionResult> {
  const result: Partial<TierZDecisionResult> = {};
  const { decisionKind, summary, tier3Reason } = data;
  if (decisionKind === 'arbitrage_synthesis' || decisionKind === 'scenario_branch_compare' ||
      decisionKind === 'group_mediation' || decisionKind === 'disruption_audibles' || decisionKind === 'supervised_autopilot') {
    result.decisionKind = decisionKind;
  }
  if (typeof summary === 'string') result.summary = summary;
  if (typeof data.tier3GateRequired === 'boolean') result.tier3GateRequired = data.tier3GateRequired;
  if (typeof tier3Reason === 'string') result.tier3Reason = approvalReason(tier3Reason);
  else if (tier3Reason === null) result.tier3Reason = null;
  return result;
}

type ReplyFields = Partial<TierYSpatialSteerResult & TierZDecisionResult>;

function readReply(tier: 'small_fast' | 'frontier_reasoning', text: string): ReplyFields | undefined {
  const { object, prose, spoken } = splitReply(text);
  const key = tier === 'small_fast' ? 'shortReply' : 'summary';
  const data: Fields = object ?? {};
  const words = data[key];
  if (typeof words !== 'string' || !words.trim()) {
    const alternative = object ? spoken : prose || spoken;
    if (alternative) data[key] = alternative;
    else if (typeof words === 'string') data[key] = null;
  }

  const fields = tier === 'small_fast' ? readSteer(data) : readDecision(data);
  if (finite(data.confidence)) fields.confidence = clamp(data.confidence);
  if (typeof data.hasConstraintConflict === 'boolean') fields.hasConstraintConflict = data.hasConstraintConflict;
  if (Array.isArray(data.mosaicPriorities)) fields.mosaicPriorities = priorities(data.mosaicPriorities);
  return Object.keys(fields).length ? fields : undefined;
}

function withFallback(
  fields: ReplyFields,
  fallback: TierYSpatialSteerResult | TierZDecisionResult,
): TierYSpatialSteerResult | TierZDecisionResult {
  if ('intentMode' in fallback) {
    // Only an explicit model signal should escalate a model answer.
    const defaults = fallback.needsFrontierEscalation
      ? { ...fallback, needsFrontierEscalation: false, escalationReason: null, confidence: DEFAULT_STEER_CONFIDENCE }
      : fallback;
    return { ...defaults, shortReply: null, ...fields };
  }
  const result = { ...fallback, ...fields };
  if (fallback.tier3GateRequired) {
    result.tier3GateRequired = true;
    result.tier3Reason = fallback.tier3Reason;
  }
  return result;
}

export function parseModelReply(tier: 'small_fast', text: string, fallback: TierYSpatialSteerResult): TierYSpatialSteerResult;
export function parseModelReply(tier: 'frontier_reasoning', text: string, fallback: TierZDecisionResult): TierZDecisionResult;
export function parseModelReply(
  tier: 'small_fast' | 'frontier_reasoning',
  text: string,
  fallback: TierYSpatialSteerResult | TierZDecisionResult,
): TierYSpatialSteerResult | TierZDecisionResult {
  const fields = readReply(tier, text);
  return fields ? withFallback(fields, fallback) : fallback;
}
