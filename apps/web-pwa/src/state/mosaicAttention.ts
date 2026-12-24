import type { MosaicPriority, NumberedCard } from '@oasis/shared';

/**
 * Cards on screen, most important first. These are the only card numbers in Oasis: the badges people see,
 * the numbers they say ("open three") and the `#3` a model writes all come from here.
 */
export function getNumberedCards(_max = 12): NumberedCard[] {
  return [];
}

/**
 * What the trip orchestrator thinks matters now. `#N` is looked up in `cards`, the list the model was given,
 * not in whatever is on screen by the time it answers. Undoable.
 */
export function setMosaicPriorities(_tripId: string, _priorities: readonly MosaicPriority[], _cards: readonly NumberedCard[]): void {}

/** Moves the view to a card, straight away because the person or their model asked for it. */
export function glideToCard(_itemId: string): void {}
