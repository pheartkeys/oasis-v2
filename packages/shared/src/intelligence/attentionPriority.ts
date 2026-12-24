import type { MosaicItem, ScarcityAnchor, Vertical } from '../types';
import {
  ATTENTION_BANDS, type AttentionBand, type AttentionContext, type CardActionId, type CardAttention,
} from './attentionTypes';

const URGENCY_SHARE = { crisis_triage: 0.8, express: 0.6, campaign: 0.4 };
const ANCHORS: Partial<Record<Vertical, ScarcityAnchor>> = {
  resort: 'club_or_villa_window',
  private_jet: 'award_flight_or_pet_quota',
  experience: 'hard_event_or_permit',
};

function actionsFor(item: MosaicItem, rank: number): CardActionId[] {
  if (rank > 40) return ['shortlist'];
  if (rank > 9) return ['shortlist', 'compare', 'dismiss'];
  if (rank > 1) return ['add_to_trip', 'compare', 'shortlist', 'ask_oasis', 'dismiss'];
  const actions: CardActionId[] = ['add_to_trip', 'ask_group'];
  const target = item.dateFlexCurve.find(day => day.offsetDays === 0);
  if (target && item.dateFlexCurve.some(day => day.price < target.price)) actions.push('best_date');
  return [...actions, 'compare', 'shortlist', 'ask_oasis', 'dismiss'];
}

/** Below the urgency threshold a signal contributes to the score without lifting its band. */
function precedence(band: AttentionBand, urgency: number): number {
  return urgency >= 0.5 ? ATTENTION_BANDS.indexOf(band) : ATTENTION_BANDS.length - 1;
}

export function rankAttention(params: {
  items: readonly MosaicItem[];
  scoreById: ReadonlyMap<string, number>;
  context?: AttentionContext;
}): Map<string, CardAttention> {
  const { items, scoreById, context } = params;
  const share = URGENCY_SHARE[context?.velocityMode ?? 'campaign'];
  const cards = new Map<string, CardAttention>();
  let min = Infinity;
  let max = -Infinity;

  for (const item of items) {
    const raw = scoreById.get(item.id) ?? 0;
    const score = Number.isFinite(raw) ? raw : 0;
    min = Math.min(min, score);
    max = Math.max(max, score);
    let left = Infinity;
    for (const tier of item.specs.tiers) {
      if (tier.remaining > 0 && tier.remaining < left) left = tier.remaining;
    }
    const boost = context && ANCHORS[item.vertical] === context.scarcityAnchor ? 1.25 : 1;
    cards.set(item.id, {
      score, urgency: left <= 3 ? Math.min(1, boost * (4 - left) / 3) : 0,
      band: left <= 3 ? 'cliff' : 'taste', reason: left <= 3 ? `Only ${left} left` : null,
      rank: 0, lead: false, actions: [],
    });
  }

  for (const signal of context?.signals ?? []) {
    if (!ATTENTION_BANDS.includes(signal.band) || !Number.isFinite(signal.urgency)) continue;
    const card = cards.get(signal.itemId);
    if (!card) continue;
    const urgency = Math.min(1, Math.max(0, signal.urgency));
    const order = precedence(signal.band, urgency) - precedence(card.band, card.urgency);
    if (order < 0 || (order === 0 && urgency > card.urgency)) {
      card.urgency = urgency;
      card.band = signal.band;
      card.reason = typeof signal.reason === 'string' ? signal.reason.slice(0, 60) : '';
    }
  }

  // Keep the higher scores in a band ahead of its last qualifying signal. This
  // preserves score order within a band without making the sort non-transitive.
  const cutoffs = ATTENTION_BANDS.map(() => Infinity);
  const ranked = items.map(item => {
    const card = cards.get(item.id)!;
    const importance = max > min ? (card.score - min) / (max - min) : 0;
    card.score = importance * (1 - share) + card.urgency * share;
    const order = ATTENTION_BANDS.indexOf(card.band);
    if (card.urgency >= 0.5) cutoffs[order] = Math.min(cutoffs[order], card.score);
    return { item, card, order };
  });
  for (const entry of ranked) {
    if (entry.card.score < cutoffs[entry.order]) entry.order = ATTENTION_BANDS.length - 1;
  }
  ranked.sort((a, b) => a.order - b.order || b.card.score - a.card.score || a.item.id.localeCompare(b.item.id));
  ranked.forEach(({ item, card }, i) => {
    card.rank = i + 1;
    card.lead = i === 0;
    card.actions = actionsFor(item, card.rank);
  });
  return cards;
}
