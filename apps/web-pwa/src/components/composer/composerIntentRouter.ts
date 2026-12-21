import {
  PUBLIC_CHANNELS,
  type ActiveBotId,
  type AxisKey,
  type ComposerTargetId,
  type CrdtActor,
  type EmbeddedCardTokenPayload,
  type GovernanceMessageBadge,
  type GovernanceRequest,
  type GovernanceTaskKind,
  type PublicChannelId,
  type Stage4DelegationTrace,
} from '@oasis/shared';
import { useTripRegistryStore, type TripRuntime } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { executeCardTransferCommand, toCardTokenPayload } from './cardChatBridge';
import { ingestOmnichannelPayload } from './omnichannelIntake';

export interface SubmitOmniComposerParams {
  text: string;
  target: ComposerTargetId;
  stagedTokens?: EmbeddedCardTokenPayload[];
}

export interface ComposerSubmitResult {
  route:
    | 'card_transfer'
    | 'spatial_steer'
    | 'shuttle_whisper'
    | 'room_message'
    | 'compound_dag'
    | 'spatial_guide';
  replyText: string;
  target: ComposerTargetId;
  trace?: Stage4DelegationTrace;
}

const AXIS_SYNONYMS: ReadonlyArray<[RegExp, AxisKey]> = [
  [/effective\s*cost|net\s*cost/i, 'effectiveCost'],
  [/price|retail|cost/i, 'price'],
  [/rating|stars?/i, 'rating'],
  [/duration|flight\s*time|hours/i, 'durationHours'],
  [/temp|climate|weather|warm/i, 'avgTempF'],
  [/distance|proximity|center|walk/i, 'distanceToCenterMi'],
  [/point\s*eff|pt\s*val|cpp|cents?\s*per\s*point/i, 'pointEfficiency'],
  [/perk|benefit|credit\s*val/i, 'perkValue'],
  [/salience|match\s*score|rank/i, 'salienceRank'],
  [/wi-?fi|mbps|internet|bandwidth/i, 'wifiMbps'],
  [/chronology|timeline|now\s*playhead/i, 'liveChronology'],
  [/gps|transit\s*min|live\s*transit/i, 'liveGpsTransitMin'],
  [/next\s*event|departure/i, 'nextEventHours'],
  [/service\s*tier|vip\s*tier|client\s*tier/i, 'clientServiceTier'],
  [/disruption|risk/i, 'disruptionRiskScore'],
];

function matchAxis(seg?: string): AxisKey | null {
  if (!seg) return null;
  for (const [re, key] of AXIS_SYNONYMS) if (re.test(seg)) return key;
  return null;
}

function extractWhisperDollarCap(text: string): number | null {
  const m =
    text.match(/\$\s*(\d{2,5})\b/) ??
    text.match(/\b(?:cap|max|maximum|ceiling|under|below|budget)\s*(?:is|of|:)?\s*\$?(\d{2,5})\b/i);
  const val = m ? Number(m[1]) : NaN;
  return Number.isFinite(val) && val > 0 ? val : null;
}

function resolvePublicChannel(target: ComposerTargetId): PublicChannelId {
  return (PUBLIC_CHANNELS as readonly string[]).includes(target) ? (target as PublicChannelId) : '#trip-general';
}

function postBotReplyToTarget(params: {
  rt: TripRuntime;
  botHandle: ActiveBotId;
  userId: string;
  target: ComposerTargetId;
  body: string;
  cardTokens?: EmbeddedCardTokenPayload[];
  governanceBadge: GovernanceMessageBadge;
}): void {
  const { rt, botHandle, userId, target, body, cardTokens, governanceBadge } = params;
  const botActor: CrdtActor = {
    peerId: botHandle,
    displayName: botHandle,
    role: 'Organizer',
    archetype: rt.tripDna.userArchetype,
  };
  if (target.startsWith('dm:')) {
    rt.multiDoc.sendDirectMessage(botActor, userId, { body, cardTokens, governanceBadge });
  } else {
    rt.multiDoc.appendChannelMessage(botActor, resolvePublicChannel(target), {
      body,
      authorKind: 'bot',
      authorName: botHandle,
      cardTokens,
      governanceBadge,
    });
  }
}

function buildGovernanceReq(
  task: GovernanceTaskKind,
  userInput: string,
  target: ComposerTargetId,
  activeBot: ActiveBotId,
  coupledConstraintCount: number,
): GovernanceRequest {
  const reg = useTripRegistryStore.getState();
  const rt = reg.getActiveRuntime();
  const sp = useSpatialStore.getState();
  return {
    tripId: rt.tripId,
    task,
    targetSurface:
      reg.viewMode === 'advisor_pro'
        ? 'advisor_backstage'
        : target.startsWith('dm:')
          ? 'pairwise_dm'
          : target === 'grid:@oasis'
            ? 'spatial_hud'
            : 'public_thread',
    objective: task === 'reflex_command' ? 'min_latency' : 'balanced',
    userArchetype: reg.activeArchetype,
    tripContext: {
      velocityMode: rt.tripDna.velocityMode,
      coupledConstraintCount,
      activeTraitCount: rt.tripDna.activeTraits.length,
      hasActiveDisruption: rt.watcherAlerts.length > 0,
    },
    opportunityValue: { estimatedSavingsUsd: rt.tripDna.activeTraits.includes('vacation_ownership') ? 540 : 220 },
    tripDna: rt.tripDna,
    activeBot,
    userInput,
    hudSummary: { xAxis: sp.xAxis, yAxis: sp.yAxis, lodStage: sp.lodStage, totalItems: sp.items.length },
  };
}

export async function submitOmniComposerInput({
  text,
  target,
  stagedTokens = [],
}: SubmitOmniComposerParams): Promise<ComposerSubmitResult> {
  const trimmed = text.trim();
  const reg = useTripRegistryStore.getState();
  const rt = reg.getActiveRuntime();
  const user = reg.getActiveUser();
  const actor: CrdtActor = { peerId: user.id, displayName: user.name, role: user.role, archetype: reg.activeArchetype };
  const sp = useSpatialStore.getState();
  const gov = useGovernanceUiStore.getState();

  if (!trimmed && stagedTokens.length === 0) return { route: 'room_message', replyText: '', target };

  // (1) Slash or natural card-transfer commands
  const transfer = executeCardTransferCommand(trimmed, { rt, actor, target });
  if (transfer.handled) {
    gov.clearStagedCardTokens();
    sp.setToast(transfer.summary ?? 'Card transferred');
    return { route: 'card_transfer', replyText: transfer.summary ?? 'Card transferred', target };
  }

  // (2) Direct Spatial Steer (`x axis`, `y axis`, `spotlight`, `compare`, `step-free`)
  const isDirectSpatial =
    (target === 'grid:@oasis' || trimmed.startsWith('/steer')) &&
    /\b(x[- ]?axis|y[- ]?axis|spotlight|reflow|compare|step[- ]free|reset\s+filters|effective\s+cost)\b/i.test(trimmed) &&
    !trimmed.includes('\n');

  if (isDirectSpatial) {
    const trace = await gov.engine.execute(buildGovernanceReq('reflex_command', trimmed, target, '@oasis', 1));
    gov.recordDagTrace(trace);
    let summary = 'Applied deterministic Tier 0 spatial steer';
    if (/step[- ]free/i.test(trimmed)) {
      sp.updateFilters({ onlyStepFree: true }, 'human');
      summary = 'Filtered mosaic to verified step-free entrances (>=32" doorway)';
    } else if (/reset\s+filters/i.test(trimmed)) {
      sp.resetFilters('human');
      summary = 'Reset all spatial filters and restored dismissed tiles';
    } else if (/compare/i.test(trimmed)) {
      const ids = sp.compareTrayIds.length >= 2 ? sp.compareTrayIds : sp.items.slice(0, 2).map((i) => i.id);
      sp.openCompareOverlay(ids);
      summary = `Opened LOD 3-Compare matrix (${ids.length} finalists)`;
    } else if (/spotlight/i.test(trimmed)) {
      const q = trimmed.replace(/.*spotlight\s*/i, '').trim();
      sp.setSearchMode('spotlight', 'human');
      if (q) sp.updateFilters({ query: q }, 'human');
      summary = `Switched spatial search to Spotlight${q ? ` ("${q}")` : ''}`;
    } else if (/reflow/i.test(trimmed)) {
      sp.setSearchMode('reflow', 'human');
      summary = 'Switched spatial search to Micro-Quantile Reflow';
    } else {
      const nx = matchAxis(trimmed.match(/x[- ]?axis\s+([a-z\s]+)/i)?.[1]) ?? sp.xAxis;
      const ny = matchAxis(trimmed.match(/y[- ]?axis\s+([a-z\s]+)/i)?.[1]) ?? sp.yAxis;
      if (nx !== sp.xAxis || ny !== sp.yAxis) {
        sp.setAxes(nx, ny, 'human');
        summary = `Set spatial axes to ${nx} × ${ny}`;
      } else if (/effective\s+cost/i.test(trimmed)) {
        sp.toggleEffectiveCostMode('human');
        summary = 'Toggled Effective Cost valuation axis';
      }
    }
    sp.setToast(summary);
    gov.clearStagedCardTokens();
    return { route: 'spatial_steer', replyText: summary, target, trace };
  }

  // (3) Private `1:1 DM @oasis` Shuttle Diplomacy comfort whispers (ZERO sender name/ID leak!)
  const whisperCap = extractWhisperDollarCap(trimmed);
  if ((target === 'dm:@oasis' || /^\/whisper\b/i.test(trimmed)) && whisperCap !== null) {
    rt.multiDoc.sendDirectMessage(actor, '@oasis', {
      body: trimmed,
      cardTokens: stagedTokens.length > 0 ? [...stagedTokens] : undefined,
      whisperCapUsd: whisperCap,
    });
    const effectiveCap = rt.multiDoc.getPublicSnapshot().anonymousComfortCap ?? whisperCap;
    const oasisBot: CrdtActor = { peerId: '@oasis', displayName: '@oasis', role: 'Organizer', archetype: reg.activeArchetype };
    const privateReply = `Confidential comfort ceiling ($${whisperCap}/nt) sealed in isolated 1:1 DM. Derived anonymous group cap is now $${effectiveCap}/nt with zero identity disclosure.`;
    rt.multiDoc.sendDirectMessage(oasisBot, user.id, {
      body: privateReply,
      governanceBadge: { tier: 'Tier Z', model: 'claude-opus-4-6', mode: 'Shuttle Diplomacy' },
    });
    rt.multiDoc.appendChannelMessage(oasisBot, '#trip-general', {
      body: `Group comfort envelope calibrated to $${effectiveCap}/night via confidential Shuttle Diplomacy.`,
      authorKind: 'bot',
      authorName: '@oasis',
      governanceBadge: { tier: 'Tier Z', model: 'claude-opus-4-6', mode: 'Anonymous Consensus' },
    });
    const underCapIds = sp.items.filter((i) => i.effectiveCost <= effectiveCap).slice(0, 5).map((i) => i.id);
    if (underCapIds.length > 0) gov.setGuideHighlights(underCapIds, `Options within $${effectiveCap}/nt comfort envelope`);
    gov.clearStagedCardTokens();
    gov.setThreadSheetOpen(true);
    gov.bumpThreadRevision();
    return { route: 'shuttle_whisper', replyText: privateReply, target: 'dm:@oasis' };
  }

  const mentionsBot = /@(oasis|scout|concierge)\b/i.test(trimmed);
  const isBotDm = target === 'dm:@oasis' || target === 'dm:@scout' || target === 'dm:@concierge';
  const tokensOpt = stagedTokens.length > 0 ? [...stagedTokens] : undefined;

  // (4) Human / Cohort / 1:1 DM messaging
  if (target !== 'grid:@oasis' && !isBotDm && !mentionsBot) {
    const body = trimmed || `Shared ${stagedTokens.length} card(s)`;
    if (target.startsWith('dm:')) rt.multiDoc.sendDirectMessage(actor, target.slice(3), { body, cardTokens: tokensOpt });
    else rt.multiDoc.appendChannelMessage(actor, resolvePublicChannel(target), { body, cardTokens: tokensOpt });
    gov.clearStagedCardTokens();
    gov.setThreadSheetOpen(true);
    gov.bumpThreadRevision();
    return { route: 'room_message', replyText: body, target };
  }

  if (target.startsWith('dm:')) rt.multiDoc.sendDirectMessage(actor, target.slice(3), { body: trimmed, cardTokens: tokensOpt });
  else if (target !== 'grid:@oasis') rt.multiDoc.appendChannelMessage(actor, resolvePublicChannel(target), { body: trimmed, cardTokens: tokensOpt });

  // (5) Compound Multi-Model DAG delegation (`@scout` or multi-constraint/list input)
  const isMultiList = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 4).length >= 2 || /\bhttps?:\/\//i.test(trimmed);
  const isCompound = /@scout\b/i.test(trimmed) || target === 'dm:@scout' || isMultiList || /\b(PNR:|split[- ]stay|lock[- ]off|resort\s+fee|banking\s+cliff)\b/i.test(trimmed);

  if (isCompound) {
    let spotlightTokens: EmbeddedCardTokenPayload[] | undefined;
    if (isMultiList || /\bPNR:\s*[A-Z0-9]{6}\b/i.test(trimmed)) {
      const ingested = ingestOmnichannelPayload({
        sourceKind: /\bPNR:/i.test(trimmed) ? 'gds_pnr' : /\bhttps?:\/\//i.test(trimmed) ? 'social_url' : 'ai_chat_paste',
        rawText: trimmed,
        sourceLabel: 'OmniComposer Compound Paste',
      });
      spotlightTokens = ingested.createdItems.slice(0, 3).map(toCardTokenPayload);
    }
    const botHandle: ActiveBotId = /@scout\b/i.test(trimmed) || target === 'dm:@scout' ? '@scout' : '@oasis';
    const trace = await gov.engine.execute(buildGovernanceReq('compound_intake_dag', trimmed, target, botHandle, 4));
    gov.recordDagTrace(trace);
    if (trace.tierZResult?.tier3GateRequired) {
      gov.recordTier3Gate({ id: `tier3-${Date.now()}`, toolName: 'compound_intake_dag', reason: trace.tierZResult.tier3Reason ?? 'Tier 3 confirmation required' });
    }
    postBotReplyToTarget({
      rt,
      botHandle,
      userId: user.id,
      target,
      body: trace.replyText,
      cardTokens: spotlightTokens,
      governanceBadge: { tier: trace.stage1.tierLabel, model: trace.stage3.modelId, mode: '4-Node Fan-Out DAG' },
    });
    gov.clearStagedCardTokens();
    gov.bumpThreadRevision();
    return { route: 'compound_dag', replyText: trace.replyText, target, trace };
  }

  // (6) Conversational `@oasis` Spatial Guide
  const activeBot: ActiveBotId = /@concierge\b/i.test(trimmed) || target === 'dm:@concierge' ? '@concierge' : '@oasis';
  const task: GovernanceTaskKind = /delay|audible|cancel|washout/i.test(trimmed)
    ? 'disruption_audible'
    : /deadlock|mediation|group|split/i.test(trimmed)
      ? 'group_mediation'
      : /abound|bonvoy|points|arbitrage/i.test(trimmed)
        ? 'arbitrage_synthesis'
        : 'spatial_steer';

  const trace = await gov.engine.execute(buildGovernanceReq(task, trimmed, target, activeBot, task === 'spatial_steer' ? 1 : 3));
  gov.recordDagTrace(trace);
  const recommended = sp.items.slice(0, 3);
  gov.setGuideHighlights(recommended.map((i) => i.id), trace.replyText);

  if (gov.agentExecutionMode === 'drive' && trace.tierYResult?.spatialSteer) {
    const nx = (trace.tierYResult.spatialSteer.xAxis as AxisKey | undefined) ?? sp.xAxis;
    const ny = (trace.tierYResult.spatialSteer.yAxis as AxisKey | undefined) ?? sp.yAxis;
    if (nx !== sp.xAxis || ny !== sp.yAxis) sp.setAxes(nx, ny, 'ai_mcp');
  }

  postBotReplyToTarget({
    rt,
    botHandle: activeBot,
    userId: user.id,
    target,
    body: trace.replyText,
    cardTokens: recommended.slice(0, 2).map(toCardTokenPayload),
    governanceBadge: {
      tier: trace.stage1.tierLabel,
      model: trace.stage3.modelId,
      mode: gov.agentExecutionMode === 'drive' ? 'Drive Mode' : 'Guide Mode',
    },
  });
  gov.clearStagedCardTokens();
  gov.bumpThreadRevision();
  return { route: 'spatial_guide', replyText: trace.replyText, target, trace };
}
