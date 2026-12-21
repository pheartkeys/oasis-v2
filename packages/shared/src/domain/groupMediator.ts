import type { CrdtActor, RoomThreadMessage } from '../crdt/crdtTypes';
import type { MultiDocTripRoom } from '../crdt/multiDocTripRoom';
import type { MosaicItem } from '../types';

export interface ShuttleDiplomacyWhisperInput { maxNightlyUsd?: number; pacingNote?: string; dietaryNote?: string; body?: string; }
export interface ShuttleDiplomacyWhisperResult { dmDocId: string; anonymousComfortCap: number | null; neutralAnnouncement: RoomThreadMessage; }
export interface SurprisePlanRecord {
  id: string; itemId: string; segmentId?: string; title: string; organizerId: string;
  hiddenFromUserIds: string[]; revealed: boolean; revealAtIso?: string; createdAt: number;
}
export interface DeadlockCampInput { label: string; memberIds: string[]; preferredTags: string[]; }
export interface SplitTrackProposal {
  channelId: '#dawn-hike-crew' | '#spa-brunch-crew'; label: string; memberIds: string[]; suggestedItems: MosaicItem[];
}

export interface GroupDeadlockResolution {
  paretoBridgeItems: MosaicItem[];
  guideHighlightIds: string[];
  splitAndRejoin: {
    windowLabel: string;
    durationHours: number;
    trackA: SplitTrackProposal & { channelId: '#dawn-hike-crew' };
    trackB: SplitTrackProposal & { channelId: '#spa-brunch-crew' };
    reuniteAnchor: { timeLabel: string; title: string; location: string };
  };
  rankedChoiceCandidateIds: string[];
}

export interface RankedChoiceRound { round: number; tallies: Record<string, number>; eliminatedId?: string; }
export interface RankedChoiceResult { winnerId: string | null; scores: Record<string, number>; rounds: RankedChoiceRound[]; }

const OASIS_MEDIATOR_ACTOR: CrdtActor = { peerId: '@oasis', displayName: '@oasis', role: 'Editor', archetype: 'oasis_company_member' };
const MAX_FAIRNESS_BOOST = 0.3;
const CONCESSION_STEP_BOOST = 0.12;
let surpriseSeq = 1;

/**
 * Private Shuttle Diplomacy whisper into `pairwiseDmDocs` (`actor <-> @oasis`).
 * Emits ONLY a derived anonymous scalar/neutral rule into `#trip-general`,
 * guaranteed to contain zero sender peerId, zero displayName, and zero raw DM body.
 */
export function submitShuttleDiplomacyWhisper(
  room: MultiDocTripRoom,
  actor: CrdtActor,
  input: ShuttleDiplomacyWhisperInput,
): ShuttleDiplomacyWhisperResult {
  const parts: string[] = [];
  if (input.body?.trim()) {
    parts.push(input.body.trim());
  } else {
    if (typeof input.maxNightlyUsd === 'number') parts.push(`Private nightly comfort cap: $${input.maxNightlyUsd}/night`);
    if (input.pacingNote?.trim()) parts.push(`Pacing note: ${input.pacingNote.trim()}`);
    if (input.dietaryNote?.trim()) parts.push(`Dietary note: ${input.dietaryNote.trim()}`);
  }
  const { docId: dmDocId } = room.sendDirectMessage(actor, '@oasis', {
    body: parts.join(' | ') || 'Confidential comfort preference update.',
    whisperCapUsd: input.maxNightlyUsd,
  });

  const { anonymousComfortCap } = room.getPublicSnapshot();
  const neutralBody =
    typeof anonymousComfortCap === 'number'
      ? `Updated group comfort envelope to <= $${anonymousComfortCap}/night (confidential Shuttle Diplomacy).`
      : input.pacingNote && input.dietaryNote
        ? 'Updated group pacing and dietary comfort guardrails (confidential Shuttle Diplomacy).'
        : input.pacingNote
          ? 'Updated group pacing comfort guardrails (confidential Shuttle Diplomacy).'
          : input.dietaryNote
            ? 'Updated group dietary comfort guardrails (confidential Shuttle Diplomacy).'
            : 'Updated group comfort envelope (confidential Shuttle Diplomacy).';

  const neutralAnnouncement = room.appendChannelMessage(OASIS_MEDIATOR_ACTOR, '#trip-general', {
    body: neutralBody,
    authorKind: 'bot',
    authorName: '@oasis',
    governanceBadge: { tier: 'Tier Y', model: 'gemini-2.5-flash', mode: 'shuttle_diplomacy' },
  });
  return { dmDocId, anonymousComfortCap, neutralAnnouncement };
}

export function createSurprisePlan(input: {
  id?: string;
  itemId: string;
  segmentId?: string;
  title: string;
  organizerId: string;
  hiddenFromUserIds: readonly string[];
  revealAtIso?: string;
  createdAt?: number;
}): SurprisePlanRecord {
  return {
    id: input.id ?? `srp-${Date.now()}-${surpriseSeq++}`,
    itemId: input.itemId,
    segmentId: input.segmentId,
    title: input.title,
    organizerId: input.organizerId,
    hiddenFromUserIds: Array.from(new Set(input.hiddenFromUserIds.filter((u) => u && u !== input.organizerId))),
    revealed: false,
    revealAtIso: input.revealAtIso,
    createdAt: input.createdAt ?? Date.now(),
  };
}

export function revealSurprisePlan(record: SurprisePlanRecord): SurprisePlanRecord {
  return { ...record, revealed: true };
}

export function isSurpriseHiddenFromViewer(record: SurprisePlanRecord, viewerUserId?: string): boolean {
  if (!viewerUserId || record.revealed || viewerUserId === record.organizerId) return false;
  return record.hiddenFromUserIds.includes(viewerUserId);
}

export function filterVisibleForViewer<T extends { id: string; itemId?: string }>(
  entries: readonly T[],
  surprises: readonly SurprisePlanRecord[],
  viewerUserId?: string,
): T[] {
  if (!viewerUserId || surprises.length === 0) return [...entries];
  const hiddenIds = new Set<string>();
  for (const s of surprises) {
    if (isSurpriseHiddenFromViewer(s, viewerUserId)) {
      hiddenIds.add(s.id);
      hiddenIds.add(s.itemId);
      if (s.segmentId) hiddenIds.add(s.segmentId);
    }
  }
  if (hiddenIds.size === 0) return [...entries];
  return entries.filter((e) => !hiddenIds.has(e.id) && !(e.itemId && hiddenIds.has(e.itemId)));
}

/** Tracks multi-day compromise history and emits bounded turn-taking boosts in `[0, 0.30]`. */
export class CrossDayFairnessLedger {
  private readonly outcomes = new Map<number, { winnerUserIds: string[]; concedingUserIds: string[] }>();

  recordDayOutcome(dayIndex: number, winnerUserIds: readonly string[], concedingUserIds: readonly string[]): void {
    this.outcomes.set(dayIndex, {
      winnerUserIds: Array.from(new Set(winnerUserIds)),
      concedingUserIds: Array.from(new Set(concedingUserIds)),
    });
  }

  getConcessionScore(userId: string): number {
    let score = 0;
    for (const day of Array.from(this.outcomes.keys()).sort((a, b) => a - b)) {
      const outcome = this.outcomes.get(day)!;
      if (outcome.concedingUserIds.includes(userId)) score += 1;
      else if (outcome.winnerUserIds.includes(userId)) score = Math.max(0, score - 0.5);
    }
    return Math.round(score * 100) / 100;
  }

  getTurnTakingBoosts(): Record<string, number> {
    const users = new Set<string>();
    for (const o of this.outcomes.values()) {
      o.winnerUserIds.forEach((u) => users.add(u));
      o.concedingUserIds.forEach((u) => users.add(u));
    }
    const boosts: Record<string, number> = {};
    for (const u of users) {
      boosts[u] = Math.round(Math.min(MAX_FAIRNESS_BOOST, Math.max(0, this.getConcessionScore(u) * CONCESSION_STEP_BOOST)) * 1000) / 1000;
    }
    return boosts;
  }
}

function scoreCampFit(corpus: string, tags: readonly string[]): number {
  if (tags.length === 0) return 0.5;
  let hits = 0;
  for (const t of tags) {
    const norm = t.trim().toLowerCase();
    if (norm && corpus.includes(norm)) hits += 1;
  }
  return hits / tags.length;
}

function avgBoost(memberIds: readonly string[], boosts?: Record<string, number>): number {
  if (!boosts || memberIds.length === 0) return 0;
  return memberIds.reduce((sum, id) => sum + Math.max(0, boosts[id] ?? 0), 0) / memberIds.length;
}

export function resolveGroupDeadlock(input: {
  campA: DeadlockCampInput;
  campB: DeadlockCampInput;
  catalog: readonly MosaicItem[];
  fairnessBoosts?: Record<string, number>;
  mealAnchorTitle?: string;
}): GroupDeadlockResolution {
  const boostA = avgBoost(input.campA.memberIds, input.fairnessBoosts);
  const boostB = avgBoost(input.campB.memberIds, input.fairnessBoosts);

  const scored = input.catalog.map((item) => {
    const corpus = [item.title, item.summary, item.vertical, item.location, item.specs.style, ...item.goalTags, ...item.perkBadges].join(' ').toLowerCase();
    const fitA = scoreCampFit(corpus, input.campA.preferredTags);
    const fitB = scoreCampFit(corpus, input.campB.preferredTags);
    const paretoScore = Math.min(fitA, fitB) * 1.4 + (fitA * (1 + boostA) + fitB * (1 + boostB)) * 0.5 + (fitA > 0 && fitB > 0 ? 0.5 : 0) + item.rating / 50;
    return { item, fitA, fitB, paretoScore };
  });

  const paretoBridgeItems = [...scored].sort((a, b) => b.paretoScore - a.paretoScore || a.item.id.localeCompare(b.item.id)).slice(0, 3).map((s) => s.item);
  const trackAItems = [...scored].sort((a, b) => b.fitA - a.fitA || b.item.rating - a.item.rating || a.item.id.localeCompare(b.item.id)).slice(0, 2).map((s) => s.item);
  const trackBItems = [...scored].sort((a, b) => b.fitB - a.fitB || b.item.rating - a.item.rating || a.item.id.localeCompare(b.item.id)).slice(0, 2).map((s) => s.item);
  const rankedChoiceCandidateIds = Array.from(new Set([...paretoBridgeItems, ...trackAItems, ...trackBItems].map((i) => i.id))).slice(0, 6);

  return {
    paretoBridgeItems,
    guideHighlightIds: paretoBridgeItems.map((i) => i.id),
    splitAndRejoin: {
      windowLabel: '08:30–12:00 Parallel Tracks',
      durationHours: 3.5,
      trackA: { channelId: '#dawn-hike-crew', label: input.campA.label, memberIds: [...input.campA.memberIds], suggestedItems: trackAItems },
      trackB: { channelId: '#spa-brunch-crew', label: input.campB.label, memberIds: [...input.campB.memberIds], suggestedItems: trackBItems },
      reuniteAnchor: {
        timeLabel: '13:00',
        title: input.mealAnchorTitle ?? 'Shared Waterfront Lunch & Afternoon Rejoin',
        location: paretoBridgeItems[0]?.location ?? input.catalog[0]?.location ?? 'Main Terrace',
      },
    },
    rankedChoiceCandidateIds,
  };
}

/** Deterministic fairness-weighted Instant-Runoff + Borda tie-breaker (`1 + (fairnessBoosts[voterId] ?? 0)`). */
export function evaluateRankedChoiceTieBreaker(
  ballots: Record<string, string[]>,
  candidateIds: readonly string[],
  fairnessBoosts?: Record<string, number>,
): RankedChoiceResult {
  const unique = Array.from(new Set(candidateIds.filter(Boolean)));
  if (unique.length === 0) return { winnerId: null, scores: {}, rounds: [] };

  const candSet = new Set(unique);
  const scores: Record<string, number> = Object.fromEntries(unique.map((c) => [c, 0]));
  const normalized = Object.keys(ballots).sort((a, b) => a.localeCompare(b)).map((voterId) => {
    const weight = 1 + Math.max(0, fairnessBoosts?.[voterId] ?? 0);
    const prefs = Array.from(new Set((ballots[voterId] ?? []).filter((c) => candSet.has(c))));
    prefs.forEach((cid, idx) => { scores[cid] += (unique.length - idx) * weight; });
    return { weight, prefs };
  });
  for (const cid of unique) scores[cid] = Math.round(scores[cid] * 1000) / 1000;

  let active = [...unique];
  const rounds: RankedChoiceRound[] = [];
  let winnerId = active[0];

  for (let round = 1; round <= unique.length; round++) {
    const activeSet = new Set(active);
    const tallies: Record<string, number> = Object.fromEntries(active.map((c) => [c, 0]));
    let totalWeight = 0;
    for (const b of normalized) {
      const top = b.prefs.find((cid) => activeSet.has(cid));
      if (top) { tallies[top] += b.weight; totalWeight += b.weight; }
    }
    for (const cid of active) tallies[cid] = Math.round(tallies[cid] * 1000) / 1000;

    const ranked = [...active].sort((a, b) => tallies[b] - tallies[a] || scores[b] - scores[a] || a.localeCompare(b));
    winnerId = ranked[0];
    if (active.length === 1 || (totalWeight > 0 && tallies[winnerId] > totalWeight / 2)) {
      rounds.push({ round, tallies });
      break;
    }
    const eliminatedId = ranked[ranked.length - 1];
    rounds.push({ round, tallies, eliminatedId });
    active = active.filter((cid) => cid !== eliminatedId);
  }
  return { winnerId, scores, rounds };
}
