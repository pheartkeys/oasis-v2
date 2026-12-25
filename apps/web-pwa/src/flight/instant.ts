import { flightNeedsPerson, matchInstantCommand } from '@oasis/shared';
import { useReplyStore } from './useReplyStore';
import { useSpatialStore } from '../state/useSpatialStore';
import { stopOasis } from './askOasis';
import { flightMemory, runOwnCommand } from './runFlight';

const match = (phrase: string) => matchInstantCommand(phrase) ?? flightMemory.resolve(phrase, Date.now());

/** Runs a phrase that needs no model, like "next" or "open three". False when it isn't one. */
export function runInstant(phrase: string): boolean {
  const command = match(phrase);
  if (!command) return false;
  if (command.verb !== 'stop') runOwnCommand(command);
  else {
    stopOasis();
    // The answer's own place says "Stopped" when there was one on its way.
    if (useReplyStore.getState().status !== 'stopped') useSpatialStore.getState().setToast('Stopped');
  }
  return true;
}

/**
 * What to do with words that are still being spoken. Every instant phrase can be the start of a longer request:
 * "undo that and show me cabins", "open three of the cheapest hotels", "next to the beach", "clear filters except
 * pets". So all of them wait for a pause or the end of the sentence, and anything that touches the trip or other
 * people waits for the end. Only "stop" can't wait. It quiets Oasis at once and keeps listening, because the
 * sentence may be "stop by Kyoto".
 */
export function readPartial(words: string): 'stop' | 'after_pause' | null {
  const command = matchInstantCommand(words);
  if (!command || flightNeedsPerson(command)) return null;
  return command.verb === 'stop' ? 'stop' : 'after_pause';
}
