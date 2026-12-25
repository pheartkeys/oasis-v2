/** Freefall-style commands: short lines a person says or a model streams, run one at a time as they arrive. */
export const FLIGHT_VERBS = [
  'open', 'focus', 'point', 'highlight', 'shortlist', 'compare', 'pin', 'dismiss', 'ask_group',
  'axis', 'filter', 'clear_filters', 'search', 'zoom', 'pan', 'next', 'previous', 'home',
  'mode', 'undo', 'stop', 'say', 'done',
] as const;
export type FlightVerb = (typeof FLIGHT_VERBS)[number];

export interface FlightCommand {
  verb: FlightVerb;
  /** Card numbers, as in `open #3`. */
  refs: number[];
  /** Named values, such as { axis: 'x', key: 'price' } or { direction: 'in' }. */
  args: Record<string, string>;
  /** The quoted words of `say`, `done` and `point`. */
  text: string | null;
  raw: string;
}

/** A card on screen and the number people and models call it by. #1 is the most important one. */
export interface NumberedCard {
  n: number;
  itemId: string;
  title: string;
  price: number;
  reason: string | null;
  type?: string;
  place?: string;
  rating?: number;
}
