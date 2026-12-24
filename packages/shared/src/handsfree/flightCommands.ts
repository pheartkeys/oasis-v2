import { AXIS_META } from '../spatial/axisUtils';
import { FLIGHT_VERBS, type FlightCommand, type FlightVerb, type NumberedCard } from './flightTypes';
import type { FreeFallOperatingMode } from './handsfreeTypes';

const FLIGHT_VERB_SET: ReadonlySet<string> = new Set<string>(FLIGHT_VERBS);
const VALID_AXIS_KEYS: ReadonlySet<string> = new Set<string>(Object.keys(AXIS_META));
const BOOLEAN_FILTERS: ReadonlySet<string> = new Set(['refundable', 'step_free', 'pets', 'fast_wifi']);
const PAN_DIRECTIONS: ReadonlySet<string> = new Set(['left', 'right', 'up', 'down']);
const MODE_BY_ALIAS: ReadonlyMap<string, FreeFallOperatingMode> = new Map<string, FreeFallOperatingMode>([
  ['suggest', 'guide'],
  ['do', 'drive'],
  ['preview', 'dry_run'],
  ['quiet', 'background'],
]);
const PERSON_VERBS: ReadonlySet<FlightVerb> = new Set(['pin', 'dismiss', 'ask_group']);
const NON_VIEW_VERBS: ReadonlySet<FlightVerb> = new Set(['say', 'done', 'stop', 'point', 'highlight']);

const MAX_REF = 999;
const MAX_REFS_PER_CMD = 12;
const MAX_TEXT_CHARS = 240;
const MAX_STREAM_COMMANDS = 24;
const MAX_CARD_TITLE_CHARS = 40;

const SPOKEN_NUMBER_WORDS: ReadonlyMap<string, number> = new Map<string, number>([
  ['one', 1], ['two', 2], ['three', 3], ['four', 4], ['five', 5],
  ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9], ['ten', 10],
  ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15],
  ['sixteen', 16], ['seventeen', 17], ['eighteen', 18], ['nineteen', 19], ['twenty', 20],
]);

interface InstantPhraseGroup {
  readonly phrases: readonly string[];
  readonly verb: FlightVerb;
  readonly args?: Readonly<Record<string, string>>;
}

const INSTANT_PHRASE_GROUPS: readonly InstantPhraseGroup[] = [
  { phrases: ['next', 'next one', 'next card'], verb: 'next' },
  { phrases: ['previous', 'previous one', 'previous card'], verb: 'previous' },
  { phrases: ['home', 'go home', 'start over view', 'reset view', 'reset camera'], verb: 'home' },
  { phrases: ['stop', 'stop everything', 'stop now'], verb: 'stop' },
  { phrases: ['undo', 'undo that'], verb: 'undo' },
  { phrases: ['clear filters', 'reset filters'], verb: 'clear_filters' },
  { phrases: ['zoom in', 'zoom in a bit', 'zoom in a little'], verb: 'zoom', args: { direction: 'in' } },
  { phrases: ['zoom out', 'zoom out a bit', 'zoom out a little'], verb: 'zoom', args: { direction: 'out' } },
  { phrases: ['pan left', 'pan left a bit'], verb: 'pan', args: { direction: 'left' } },
  { phrases: ['pan right', 'pan right a bit'], verb: 'pan', args: { direction: 'right' } },
  { phrases: ['pan up', 'pan up a bit'], verb: 'pan', args: { direction: 'up' } },
  { phrases: ['pan down', 'pan down a bit'], verb: 'pan', args: { direction: 'down' } },
  { phrases: ['sort by price', 'cheapest first', 'lowest price'], verb: 'axis', args: { axis: 'x', key: 'price' } },
  { phrases: ['sort by effective cost', 'sort by net cost'], verb: 'axis', args: { axis: 'x', key: 'effectiveCost' } },
  { phrases: ['sort by rating', 'highest rated', 'best rated'], verb: 'axis', args: { axis: 'y', key: 'rating' } },
  { phrases: ['sort by duration'], verb: 'axis', args: { axis: 'x', key: 'durationHours' } },
  { phrases: ['sort by distance'], verb: 'axis', args: { axis: 'x', key: 'distanceToCenterMi' } },
  { phrases: ['only refundable', 'refundable only', 'free cancellation'], verb: 'filter', args: { name: 'refundable', value: 'on' } },
  { phrases: ['only step free', 'step free only', 'step free', 'wheelchair accessible'], verb: 'filter', args: { name: 'step_free', value: 'on' } },
  { phrases: ['only pets', 'pet friendly'], verb: 'filter', args: { name: 'pets', value: 'on' } },
  { phrases: ['only fast wifi', 'fast wifi only', 'fast wifi'], verb: 'filter', args: { name: 'fast_wifi', value: 'on' } },
];

const EXACT_INSTANT_PHRASES: ReadonlyMap<string, InstantPhraseGroup> = new Map(
  INSTANT_PHRASE_GROUPS.flatMap((g) => g.phrases.map((p) => [p, g] as const)),
);

const SINGLE_REF_AFFIXES: ReadonlyArray<{
  readonly prefix: string;
  readonly suffix?: string;
  readonly verb: FlightVerb;
}> = [
  { prefix: 'add ', suffix: ' to my trip', verb: 'pin' },
  { prefix: 'add ', suffix: ' to trip', verb: 'pin' },
  { prefix: 'pin ', suffix: ' to my trip', verb: 'pin' },
  { prefix: 'pin ', suffix: ' to trip', verb: 'pin' },
  { prefix: 'ask the group about ', verb: 'ask_group' },
  { prefix: 'ask group about ', verb: 'ask_group' },
  { prefix: 'focus on ', verb: 'focus' },
  { prefix: 'focus ', verb: 'focus' },
  { prefix: 'open ', verb: 'open' },
  { prefix: 'shortlist ', verb: 'shortlist' },
  { prefix: 'dismiss ', verb: 'dismiss' },
  { prefix: 'remove ', verb: 'dismiss' },
  { prefix: 'throw away ', verb: 'dismiss' },
  { prefix: 'pin ', verb: 'pin' },
];

function parseRefToken(token: string): number | null {
  if (!/^#[1-9]\d{0,2}$/.test(token)) return null;
  const n = Number.parseInt(token.slice(1), 10);
  return n >= 1 && n <= MAX_REF ? n : null;
}

function parseQuotedText(input: string): string | null {
  if (input.length < 2 || input[0] !== '"') return null;
  let out = '';
  let i = 1;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\') {
      if (i + 1 >= input.length) return null;
      const next = input[i + 1];
      out += next === '"' || next === '\\' ? next : `\\${next}`;
      i += 2;
      continue;
    }
    if (ch === '"') {
      if (i !== input.length - 1) return null;
      return out.length <= MAX_TEXT_CHARS ? out : null;
    }
    out += ch;
    i += 1;
  }
  return null;
}

export function parseFlightLine(line: string): FlightCommand | null {
  if (line.includes('\n') || line.includes('\r')) return null;
  const raw = line.trim();
  if (!raw) return null;

  let body = raw;
  if (body.startsWith('- ') || body.startsWith('> ')) {
    body = body.slice(2).trimStart();
  }
  if (body.endsWith('.')) {
    body = body.slice(0, -1);
    if (!body || /[ \t]$/.test(body)) return null;
  }
  if (!body) return null;

  const sepMatch = /[ \t]/.exec(body);
  const verbToken = sepMatch ? body.slice(0, sepMatch.index) : body;
  const rest = sepMatch ? body.slice(sepMatch.index).replace(/^[ \t]+/, '') : '';

  if (!FLIGHT_VERB_SET.has(verbToken)) return null;
  const verb = verbToken as FlightVerb;

  switch (verb) {
    case 'clear_filters':
    case 'next':
    case 'previous':
    case 'home':
    case 'undo':
    case 'stop':
      return rest === '' ? { verb, refs: [], args: {}, text: null, raw } : null;

    case 'open':
    case 'focus':
    case 'shortlist':
    case 'pin':
    case 'dismiss':
    case 'ask_group': {
      const ref = parseRefToken(rest);
      return ref !== null ? { verb, refs: [ref], args: {}, text: null, raw } : null;
    }

    case 'highlight':
    case 'compare': {
      if (!rest) return null;
      const tokens = rest.split(/[ \t]+/);
      const minRefs = verb === 'compare' ? 2 : 1;
      if (tokens.length < minRefs || tokens.length > MAX_REFS_PER_CMD) return null;
      const refs: number[] = [];
      for (const tok of tokens) {
        const ref = parseRefToken(tok);
        if (ref === null) return null;
        refs.push(ref);
      }
      return { verb, refs, args: {}, text: null, raw };
    }

    case 'point': {
      const innerSep = /[ \t]/.exec(rest);
      if (!innerSep) return null;
      const ref = parseRefToken(rest.slice(0, innerSep.index));
      if (ref === null) return null;
      const text = parseQuotedText(rest.slice(innerSep.index).replace(/^[ \t]+/, ''));
      return text !== null ? { verb, refs: [ref], args: {}, text, raw } : null;
    }

    case 'search':
    case 'say':
    case 'done': {
      const text = parseQuotedText(rest);
      return text !== null ? { verb, refs: [], args: {}, text, raw } : null;
    }

    case 'axis': {
      if (!rest) return null;
      const parts = rest.split(/[ \t]+/);
      if (parts.length !== 2) return null;
      const [axis, key] = parts;
      if (!axis || !key || (axis !== 'x' && axis !== 'y') || !VALID_AXIS_KEYS.has(key)) return null;
      return { verb, refs: [], args: { axis, key }, text: null, raw };
    }

    case 'filter': {
      if (!rest) return null;
      const parts = rest.split(/[ \t]+/);
      if (parts.length !== 2) return null;
      const [name, value] = parts;
      if (!name || !value) return null;
      if (BOOLEAN_FILTERS.has(name)) {
        return value === 'on' || value === 'off' ? { verb, refs: [], args: { name, value }, text: null, raw } : null;
      }
      if (name === 'max_price') {
        return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
          ? { verb, refs: [], args: { name, value }, text: null, raw }
          : null;
      }
      return null;
    }

    case 'zoom':
      return rest === 'in' || rest === 'out' ? { verb, refs: [], args: { direction: rest }, text: null, raw } : null;

    case 'pan':
      return PAN_DIRECTIONS.has(rest) ? { verb, refs: [], args: { direction: rest }, text: null, raw } : null;

    case 'mode': {
      const mapped = MODE_BY_ALIAS.get(rest);
      return mapped !== undefined ? { verb, refs: [], args: { mode: mapped }, text: null, raw } : null;
    }
  }
}

function isContractBoundary(line: string): boolean {
  const trimmed = line.trimStart();
  return trimmed.startsWith('{') || trimmed.startsWith('```') || trimmed.startsWith('~~~');
}

export class FlightStream {
  private buffer = '';
  private finished = false;
  private emittedCount = 0;

  public push(chunk: string): FlightCommand[] {
    if (this.finished || chunk.length === 0) return [];
    this.buffer += chunk;
    const out: FlightCommand[] = [];

    while (!this.finished) {
      const nlIdx = this.buffer.indexOf('\n');
      if (nlIdx < 0) break;
      let line = this.buffer.slice(0, nlIdx);
      this.buffer = this.buffer.slice(nlIdx + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      this.consumeLine(line, out);
    }
    return out;
  }

  public end(): FlightCommand[] {
    if (this.finished) return [];
    const out: FlightCommand[] = [];
    let rest = this.buffer;
    this.buffer = '';
    if (rest.endsWith('\r')) rest = rest.slice(0, -1);
    if (rest.length > 0) this.consumeLine(rest, out);
    this.finished = true;
    return out;
  }

  private consumeLine(line: string, out: FlightCommand[]): void {
    if (isContractBoundary(line)) {
      this.finished = true;
      this.buffer = '';
      return;
    }
    const cmd = parseFlightLine(line);
    if (!cmd) return;

    out.push(cmd);
    this.emittedCount += 1;
    if (cmd.verb === 'stop' || cmd.verb === 'done' || this.emittedCount >= MAX_STREAM_COMMANDS) {
      this.finished = true;
      this.buffer = '';
    }
  }
}

function parseSpokenNumber(token: string | undefined): number | null {
  if (!token) return null;
  const wordVal = SPOKEN_NUMBER_WORDS.get(token);
  if (wordVal !== undefined) return wordVal;
  if (/^[1-9]\d{0,2}$/.test(token)) {
    const n = Number.parseInt(token, 10);
    return n >= 1 && n <= MAX_REF ? n : null;
  }
  return null;
}

function parseSingleSpokenRef(segment: string): number | null {
  if (!segment) return null;
  let tokens = segment.split(' ');
  if (tokens.length > 1 && tokens[0] === 'card') tokens = tokens.slice(1);
  if (tokens.length > 1 && tokens[0] === 'number') tokens = tokens.slice(1);
  return tokens.length === 1 ? parseSpokenNumber(tokens[0]) : null;
}

function parseSpokenRefList(segment: string): number[] | null {
  if (!segment) return null;
  const tokens = segment.split(' ');
  const refs: number[] = [];
  let i = 0;
  let allowAnd = false;

  while (i < tokens.length) {
    if (tokens[i] === 'and') {
      if (!allowAnd || i === tokens.length - 1) return null;
      allowAnd = false;
      i += 1;
      continue;
    }
    if (tokens[i] === 'card' && ++i >= tokens.length) return null;
    if (tokens[i] === 'number' && ++i >= tokens.length) return null;
    const n = parseSpokenNumber(tokens[i]);
    if (n === null) return null;
    refs.push(n);
    if (refs.length > MAX_REFS_PER_CMD) return null;
    allowAnd = true;
    i += 1;
  }
  return refs.length > 0 ? refs : null;
}

export function matchInstantCommand(utterance: string): FlightCommand | null {
  const raw = utterance.trim();
  if (!raw) return null;

  const normalized = raw
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return null;

  const exact = EXACT_INSTANT_PHRASES.get(normalized);
  if (exact) {
    return { verb: exact.verb, refs: [], args: exact.args ? { ...exact.args } : {}, text: null, raw };
  }

  if (normalized.startsWith('compare ')) {
    const refs = parseSpokenRefList(normalized.slice('compare '.length));
    return refs && refs.length >= 2 ? { verb: 'compare', refs, args: {}, text: null, raw } : null;
  }
  if (normalized.startsWith('highlight ')) {
    const refs = parseSpokenRefList(normalized.slice('highlight '.length));
    return refs ? { verb: 'highlight', refs, args: {}, text: null, raw } : null;
  }

  for (const rule of SINGLE_REF_AFFIXES) {
    if (!normalized.startsWith(rule.prefix)) continue;
    if (rule.suffix !== undefined && !normalized.endsWith(rule.suffix)) continue;
    const endIdx = rule.suffix !== undefined ? normalized.length - rule.suffix.length : normalized.length;
    if (endIdx <= rule.prefix.length) continue;
    const ref = parseSingleSpokenRef(normalized.slice(rule.prefix.length, endIdx));
    if (ref !== null) return { verb: rule.verb, refs: [ref], args: {}, text: null, raw };
  }
  return null;
}

export function flightNeedsPerson(command: FlightCommand): boolean {
  return PERSON_VERBS.has(command.verb);
}

export function flightChangesView(command: FlightCommand): boolean {
  return !NON_VIEW_VERBS.has(command.verb);
}

function sanitizeCardText(value: string): string {
  return value.replace(/[|"#]/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function describeCards(cards: readonly NumberedCard[], maxChars = 1200): string[] {
  if (maxChars <= 0) return [];
  const out: string[] = [];
  let usedChars = 0;

  for (const card of cards) {
    const cleanTitle = sanitizeCardText(card.title).slice(0, MAX_CARD_TITLE_CHARS).trimEnd();
    const cleanReason = card.reason !== null ? sanitizeCardText(card.reason) : '';
    const line = `#${card.n}${cleanTitle ? ` ${cleanTitle}` : ''} | $${Math.round(card.price)}${cleanReason ? ` | ${cleanReason}` : ''}`;

    const nextTotal = out.length === 0 ? line.length : usedChars + 1 + line.length;
    if (nextTotal > maxChars) break;
    out.push(line);
    usedChars = nextTotal;
  }
  return out;
}
