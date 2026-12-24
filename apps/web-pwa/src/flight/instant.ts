import { flightNeedsPerson, matchInstantCommand, normalizeFlightPhrase } from '@oasis/shared';
import { stopOasis } from './askOasis';
import { flightMemory, runOwnCommand } from './runFlight';

/** Whole phrases nobody goes on from, so there is no need to wait for the end of the sentence. */
const COMPLETE: ReadonlySet<string> = new Set([
  'stop', 'stop everything', 'undo that', 'next one', 'clear filters', 'cheapest first', 'start over view',
]);

const match = (phrase: string) => matchInstantCommand(phrase) ?? flightMemory.resolve(phrase, Date.now());

/** Runs a phrase that needs no model, like "next" or "open three". False when it isn't one. */
export function runInstant(phrase: string): boolean {
  const command = match(phrase);
  if (!command) return false;
  if (command.verb === 'stop') stopOasis();
  else runOwnCommand(command);
  return true;
}

/**
 * What to do with words that are still being spoken. "Open three" may yet become "open three hundred", so it
 * waits for a short pause; anything that touches the trip or other people waits for the end of the sentence.
 */
export function readPartial(words: string): 'now' | 'after_pause' | null {
  if (COMPLETE.has(normalizeFlightPhrase(words))) return 'now';
  const command = matchInstantCommand(words);
  return command && !flightNeedsPerson(command) ? 'after_pause' : null;
}
