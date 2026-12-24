import {
  AXIS_META,
  describeCards,
  PUBLIC_CHANNELS,
  type ActiveBotId,
  type AxisKey,
  type ComposerTargetId,
  type CrdtActor,
  type EmbeddedCardTokenPayload,
  type GovernanceMessageBadge,
  type GovernanceRequest,
  type GovernanceTaskKind,
  type NumberedCard,
  type PublicChannelId,
  type Stage4DelegationTrace,
} from '@oasis/shared';
import { askOasis } from '../../flight/askOasis';
import { runInstant } from '../../flight/instant';
import { useReplyStore } from '../../flight/useReplyStore';
import { useTripRegistryStore, type TripRuntime } from '../../runtime/tripRegistry';
import { getNumberedCards } from '../../state/mosaicAttention';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { executeCardTransferCommand, toCardTokenPayload } from './cardChatBridge';
import { ingestOmnichannelPayload } from './omnichannelIntake';

/** Marks a message a model really answered, so the thread can name it. */
export const ANSWERED_BY = 'Answered by';

export interface SubmitOmniComposerParams {
  text: string;
  /** The part of `text` that was pasted or dropped in, if any. The person may not have read it, so it can only be asked about. */
  pasted?: string;
  target: ComposerTargetId;
  stagedTokens?: EmbeddedCardTokenPayload[];
  commandSource?: 'voice' | 'text';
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

const DIRECT_COMMAND =
  /\b[xy][- ]?axis\b|^(?:\/steer\s+|(?:please|show|only|toggle|use)\s+)*(?:spotlight\b.*|reflow(?: mode)?|compare(?: (?:top|these|them|cards|top cards))?|step[- ]free(?: only)?|reset\s+filters|effective\s+cost)[.!]?$/i;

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
  governanceBadge?: GovernanceMessageBadge;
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

/** The cards a question can be about: the numbered ones on screen, then any open or attached card. */
function cardsInView(attached: readonly EmbeddedCardTokenPayload[]): { cards: NumberedCard[]; askingAbout: string[] } {
  const sp = useSpatialStore.getState();
  const cards = [...getNumberedCards()];
  const ids = new Set(attached.map((t) => t.itemId));
  if (sp.focusedItemId && sp.focusedLod === 3) ids.add(sp.focusedItemId);
  const askingAbout: string[] = [];
  for (const id of ids) {
    let card = cards.find((c) => c.itemId === id);
    const item = card ? undefined : sp.items.find((i) => i.id === id);
    if (item) {
      card = { n: Math.max(0, ...cards.map((c) => c.n)) + 1, itemId: id, title: item.title, price: item.price, reason: null };
      cards.push(card);
    }
    if (card) askingAbout.push(`#${card.n}`);
  }
  return { cards, askingAbout };
}

function buildGovernanceReq(
  task: GovernanceTaskKind,
  userInput: string,
  target: ComposerTargetId,
  activeBot: ActiveBotId,
  more: Pick<GovernanceRequest, 'commandSource' | 'hudSummary'> = {},
): GovernanceRequest {
  const reg = useTripRegistryStore.getState();
  const rt = reg.getActiveRuntime();
  const sp = useSpatialStore.getState();
  // A plain question stays with the quick model, however complicated the trip is. The model can still ask for more thought.
  const plain = task === 'spatial_steer';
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
      coupledConstraintCount: plain ? 0 : task === 'compound_intake_dag' ? 4 : 3,
      activeTraitCount: plain ? 0 : rt.tripDna.activeTraits.length,
      hasActiveDisruption: !plain && rt.watcherAlerts.length > 0,
    },
    opportunityValue: { estimatedSavingsUsd: rt.tripDna.activeTraits.includes('vacation_ownership') ? 540 : 220 },
    tripDna: rt.tripDna,
    activeBot,
    userInput,
    commandSource: more.commandSource,
    hudSummary: { ...more.hudSummary, xAxis: sp.xAxis, yAxis: sp.yAxis, lodStage: sp.lodStage, totalItems: sp.items.length },
  };
}

export async function submitOmniComposerInput({
  text,
  pasted,
  target,
  stagedTokens = [],
  commandSource = 'text',
}: SubmitOmniComposerParams): Promise<ComposerSubmitResult> {
  const trimmed = text.trim();
  const reg = useTripRegistryStore.getState();
  const rt = reg.getActiveRuntime();
  const user = reg.getActiveUser();
  const actor: CrdtActor = { peerId: user.id, displayName: user.name, role: user.role, archetype: reg.activeArchetype };
  const sp = useSpatialStore.getState();
  const gov = useGovernanceUiStore.getState();

  if (!trimmed && stagedTokens.length === 0) return { route: 'room_message', replyText: '', target };

  // (0) "Next", "open three", "undo that": no model needed
  const own = pasted === undefined;
  if (own && target === 'grid:@oasis' && stagedTokens.length === 0 && runInstant(trimmed)) {
    return { route: 'spatial_steer', replyText: '', target };
  }

  // (1) Slash or natural card-transfer commands
  const transfer = own ? executeCardTransferCommand(trimmed, { rt, actor, target }) : null;
  if (transfer?.handled) {
    gov.clearStagedCardTokens();
    sp.setToast(transfer.summary ?? 'Card transferred');
    return { route: 'card_transfer', replyText: transfer.summary ?? 'Card transferred', target };
  }

  // (2) Direct commands (`x axis`, `spotlight`, `compare`, `step-free`). Sentences that only mention them are questions.
  const isDirectSpatial =
    own && (target === 'grid:@oasis' || trimmed.startsWith('/steer')) && !trimmed.includes('\n') && DIRECT_COMMAND.test(trimmed);

  if (isDirectSpatial) {
    const trace = await gov.engine.execute(buildGovernanceReq('reflex_command', trimmed, target, '@oasis'));
    gov.recordDagTrace(trace);
    let summary = 'Your cards already look like that';
    if (/step[- ]free/i.test(trimmed)) {
      sp.updateFilters({ onlyStepFree: true }, 'human');
      summary = 'Showing step-free places only';
    } else if (/reset\s+filters/i.test(trimmed)) {
      sp.resetFilters('human');
      summary = 'Filters cleared, and dismissed cards are back';
    } else if (/compare/i.test(trimmed)) {
      const ids = sp.compareTrayIds.length >= 2 ? sp.compareTrayIds : sp.items.slice(0, 2).map((i) => i.id);
      sp.openCompareOverlay(ids);
      summary = `Comparing ${ids.length} cards`;
    } else if (/spotlight/i.test(trimmed)) {
      const q = trimmed.replace(/.*spotlight\s*/i, '').trim();
      sp.setSearchMode('spotlight', 'human');
      if (q) sp.updateFilters({ query: q }, 'human');
      summary = q ? `Highlighting matches for “${q}”` : 'Search now highlights matches';
    } else if (/reflow/i.test(trimmed)) {
      sp.setSearchMode('reflow', 'human');
      summary = 'Search now rearranges your cards';
    } else {
      const nx = matchAxis(trimmed.match(/x[- ]?axis\s+([a-z\s]+)/i)?.[1]) ?? sp.xAxis;
      const ny = matchAxis(trimmed.match(/y[- ]?axis\s+([a-z\s]+)/i)?.[1]) ?? sp.yAxis;
      if (nx !== sp.xAxis || ny !== sp.yAxis) {
        sp.setAxes(nx, ny, 'human');
        summary = `Sorted by ${AXIS_META[nx].label} and ${AXIS_META[ny].label}`;
      } else if (/effective\s+cost/i.test(trimmed)) {
        sp.toggleEffectiveCostMode('human');
        summary = sp.effectiveCostMode ? 'Showing the listed price' : 'Showing the full cost';
      }
    }
    sp.setToast(summary);
    gov.clearStagedCardTokens();
    return { route: 'spatial_steer', replyText: summary, target, trace };
  }

  // (3) Private `1:1 DM @oasis` Shuttle Diplomacy comfort whispers (never says whose limit it is)
  const whisperCap = own ? extractWhisperDollarCap(trimmed) : null;
  if ((target === 'dm:@oasis' || /^\/whisper\b/i.test(trimmed)) && whisperCap !== null) {
    rt.multiDoc.sendDirectMessage(actor, '@oasis', {
      body: trimmed,
      cardTokens: stagedTokens.length > 0 ? [...stagedTokens] : undefined,
      whisperCapUsd: whisperCap,
    });
    const effectiveCap = rt.multiDoc.getPublicSnapshot().anonymousComfortCap ?? whisperCap;
    const oasisBot: CrdtActor = { peerId: '@oasis', displayName: '@oasis', role: 'Organizer', archetype: reg.activeArchetype };
    const privateReply = `Got it: $${whisperCap} a night at most. The group’s limit is now $${effectiveCap}, and nobody can see whose it is.`;
    rt.multiDoc.sendDirectMessage(oasisBot, user.id, { body: privateReply });
    rt.multiDoc.appendChannelMessage(oasisBot, '#trip-general', {
      body: `The group’s limit is now $${effectiveCap} a night.`,
      authorKind: 'bot',
      authorName: '@oasis',
    });
    const underCapIds = sp.items.filter((i) => i.effectiveCost <= effectiveCap).slice(0, 5).map((i) => i.id);
    if (underCapIds.length > 0) gov.setGuideHighlights(underCapIds, `Under $${effectiveCap} a night`);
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

  // (5) A question for Oasis or one of its helpers
  const question = trimmed || 'What do you think of this?';
  if (target.startsWith('dm:')) rt.multiDoc.sendDirectMessage(actor, target.slice(3), { body: question, cardTokens: tokensOpt });
  else if (target !== 'grid:@oasis') rt.multiDoc.appendChannelMessage(actor, resolvePublicChannel(target), { body: question, cardTokens: tokensOpt });
  gov.clearStagedCardTokens();
  gov.bumpThreadRevision();

  // What the person typed around a pasted list is about the places. It isn't one of them.
  const found = (pasted ?? trimmed).trim();
  const hasPlaces =
    found.split(/\r?\n/).filter((l) => l.trim().length > 4).length >= 2 || /\bhttps?:\/\//i.test(found) || /\bPNR:\s*[A-Z0-9]{6}\b/i.test(found);
  const isPasted = !own || hasPlaces;
  const toScout = /@scout\b/i.test(trimmed) || target === 'dm:@scout';
  const isCompound = toScout || isPasted || /\b(PNR:|split[- ]stay|lock[- ]off|resort\s+fee|banking\s+cliff)\b/i.test(trimmed);
  const added = hasPlaces
    ? ingestOmnichannelPayload({
        sourceKind: /\bPNR:/i.test(found) ? 'gds_pnr' : /\bhttps?:\/\//i.test(found) ? 'social_url' : 'ai_chat_paste',
        rawText: found,
        sourceLabel: 'your message',
      }).createdItems
    : [];

  // The answer says what was added, so the cards only need pointing out.
  if (added.length) gov.setGuideHighlights(added.map((i) => i.id));

  const botHandle: ActiveBotId = toScout
    ? '@scout'
    : /@concierge\b/i.test(trimmed) || target === 'dm:@concierge' ? '@concierge' : '@oasis';
  const task: GovernanceTaskKind = isCompound
    ? 'compound_intake_dag'
    : /\bdelay|audible|washout|\bcancel(?!lation)/i.test(trimmed)
      ? 'disruption_audible'
      : /deadlock|mediation|group|split/i.test(trimmed)
        ? 'group_mediation'
        : /abound|bonvoy|points|arbitrage/i.test(trimmed)
          ? 'arbitrage_synthesis'
          : 'spatial_steer';

  const { cards, askingAbout } = cardsInView(stagedTokens);
  const hudSummary = { cards: describeCards(cards), ...(askingAbout.length ? { askingAbout } : {}) };
  const trace = await askOasis(buildGovernanceReq(task, question, target, botHandle, { commandSource, hudSummary }), {
    cards,
    pasted: isPasted,
    builtIn: added.length ? `Added ${added.length} ${added.length === 1 ? 'place' : 'places'} to your cards.` : undefined,
  });
  const route = isCompound ? 'compound_dag' : 'spatial_guide';
  // Stopped, or replaced by a newer question: nothing of this answer may appear anywhere.
  if (!trace) return { route, replyText: '', target };

  if (isCompound && trace.tierZResult?.tier3GateRequired) {
    gov.recordTier3Gate({ id: `tier3-${Date.now()}`, toolName: task, reason: trace.tierZResult.tier3Reason ?? 'This needs your OK first' });
  }
  if (target !== 'grid:@oasis') {
    const { guideHighlightedIds } = useGovernanceUiStore.getState();
    const shown = added.length ? added.slice(0, 3) : sp.items.filter((i) => guideHighlightedIds.includes(i.id)).slice(0, 2);
    const { model, note, hint, offers, did, dismiss } = useReplyStore.getState();
    postBotReplyToTarget({
      rt,
      botHandle,
      userId: user.id,
      target,
      body: trace.replyText,
      cardTokens: shown.length ? shown.map(toCardTokenPayload) : undefined,
      governanceBadge: model ? { tier: trace.stage1.tierLabel, model, mode: ANSWERED_BY } : undefined,
    });
    gov.bumpThreadRevision();
    // The open thread shows the words as a message. Anything to tap stays with it.
    if (useGovernanceUiStore.getState().threadSheetOpen && !note && !hint && !offers.length && !did.length) dismiss();
    else useReplyStore.setState({ posted: target });
  }
  return { route, replyText: trace.replyText, target, trace };
}
