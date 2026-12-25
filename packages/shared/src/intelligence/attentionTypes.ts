import type { ScarcityAnchor, VelocityMode } from '../types/dna';

/** The trip orchestrator's precedence order, most important first. */
export const ATTENTION_BANDS = ['safety', 'anchor', 'constraint', 'cliff', 'taste'] as const;
export type AttentionBand = (typeof ATTENTION_BANDS)[number];

/** One reason a card needs the person now. */
export interface AttentionSignal {
  itemId: string;
  band: AttentionBand;
  /** 0 = whenever, 1 = right now. */
  urgency: number;
  /** Shown on the card, plain words, 60 characters at most. */
  reason: string;
  source: 'skill' | 'trip' | 'group' | 'inventory';
}

/** What the mosaic needs to know, beyond the cards themselves, to decide what matters most. */
export interface AttentionContext {
  velocityMode: VelocityMode;
  scarcityAnchor: ScarcityAnchor;
  signals: AttentionSignal[];
  /** Cards this person may not see, such as a surprise planned for them. They get no place at all, so no gap hints at them. */
  hiddenIds?: string[];
  /** The only cards that show, while the person looks at just their shortlist. */
  onlyIds?: string[];
}

/** One-tap actions a card can offer. None of them books or pays. */
export const CARD_ACTION_IDS = ['open', 'shortlist', 'add_to_trip', 'compare', 'best_date', 'ask_group', 'ask_oasis', 'dismiss'] as const;
export type CardActionId = (typeof CARD_ACTION_IDS)[number];

/** How much attention one card gets, which sets its place, its size and its actions. */
export interface CardAttention {
  /** 0..1, priority and urgency together. */
  score: number;
  urgency: number;
  band: AttentionBand;
  reason: string | null;
  /** 1 = the most important card. */
  rank: number;
  /** The one card the view centres on. */
  lead: boolean;
  /** Best first. More important cards get more and richer ones. */
  actions: CardActionId[];
}
