import type { FlightCommand, FlightVerb } from './flightTypes';

const MEMORY_WINDOW_MS = 15_000;

const REPEATABLE_VERBS: ReadonlySet<FlightVerb> = new Set([
  'zoom',
  'pan',
  'next',
  'previous',
  'highlight',
]);

const REPEAT_PHRASES: ReadonlySet<string> = new Set([
  'again',
  'do that again',
  'a little more',
  'a bit more',
  'more',
]);

const REVERSE_PHRASES: ReadonlySet<string> = new Set([
  'a little less',
  'back a bit',
  'the other way',
]);

const REVERSE_DIRECTION: ReadonlyMap<string, string> = new Map<string, string>([
  ['in', 'out'],
  ['out', 'in'],
  ['left', 'right'],
  ['right', 'left'],
  ['up', 'down'],
  ['down', 'up'],
]);

function normalizeMemoryPhrase(utterance: string): string {
  return utterance
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cloneCommand(command: FlightCommand, raw: string): FlightCommand {
  return {
    verb: command.verb,
    refs: [...command.refs],
    args: { ...command.args },
    text: command.text,
    raw,
  };
}

function reverseCommand(command: FlightCommand, raw: string): FlightCommand | null {
  if (command.verb === 'zoom' || command.verb === 'pan') {
    const flipped = REVERSE_DIRECTION.get(command.args.direction ?? '');
    if (!flipped) return null;
    return {
      verb: command.verb,
      refs: [...command.refs],
      args: { ...command.args, direction: flipped },
      text: command.text,
      raw,
    };
  }
  if (command.verb === 'next') {
    return { verb: 'previous', refs: [], args: {}, text: null, raw };
  }
  if (command.verb === 'previous') {
    return { verb: 'next', refs: [], args: {}, text: null, raw };
  }
  return null;
}

export class FlightMemory {
  private lastCommand: FlightCommand | null = null;
  private lastAtMs = 0;

  public remember(command: FlightCommand, nowMs: number): void {
    if (!REPEATABLE_VERBS.has(command.verb)) {
      this.lastCommand = null;
      this.lastAtMs = nowMs;
      return;
    }
    this.lastCommand = cloneCommand(command, command.raw);
    this.lastAtMs = nowMs;
  }

  public resolve(utterance: string, nowMs: number): FlightCommand | null {
    if (!this.lastCommand) return null;
    if (nowMs - this.lastAtMs > MEMORY_WINDOW_MS) {
      return null;
    }

    const phrase = normalizeMemoryPhrase(utterance);
    if (!phrase) return null;
    const raw = utterance.trim();

    let resolved: FlightCommand | null = null;
    if (REPEAT_PHRASES.has(phrase)) {
      resolved = cloneCommand(this.lastCommand, raw);
    } else if (REVERSE_PHRASES.has(phrase)) {
      resolved = reverseCommand(this.lastCommand, raw);
    }

    if (!resolved) return null;

    this.lastCommand = cloneCommand(resolved, resolved.raw);
    this.lastAtMs = nowMs;
    return resolved;
  }
}
