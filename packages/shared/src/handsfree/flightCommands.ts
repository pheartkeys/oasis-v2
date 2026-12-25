import { AXIS_META, VERTICAL_LABELS } from '../spatial/axisUtils';
import type { MosaicItem } from '../types';
import { FLIGHT_VERBS, type FlightCommand, type FlightVerb, type NumberedCard } from './flightTypes';
import type { FreeFallOperatingMode } from './handsfreeTypes';

const FLIGHT_VERB_SET: ReadonlySet<string> = new Set<string>(FLIGHT_VERBS);
const VALID_AXIS_KEYS: ReadonlySet<string> = new Set<string>(Object.keys(AXIS_META));
const BOOLEAN_FILTERS: ReadonlySet<string> = new Set(['refundable', 'step_free', 'pets', 'fast_wifi']);
const PAN_DIRECTIONS: ReadonlySet<string> = new Set(['left', 'right', 'up', 'down']);
const MODE_BY_ALIAS: ReadonlyMap<string, FreeFallOperatingMode> = new Map<string, FreeFallOperatingMode>([
  ['suggest', 'guide'], ['do', 'drive'], ['preview', 'dry_run'], ['quiet', 'background'],
]);
const PERSON_VERBS: ReadonlySet<FlightVerb> = new Set(['pin', 'dismiss', 'ask_group']);
const NON_VIEW_VERBS: ReadonlySet<FlightVerb> = new Set(['say', 'done', 'stop', 'point', 'highlight']);

const MAX_REFS_PER_CMD = 12;
const MAX_TEXT_CHARS = 240;
const MAX_STREAM_COMMANDS = 24;
const MAX_CARD_TITLE_CHARS = 40;
const MAX_CARD_PLACE_CHARS = 32;

const SPOKEN_NUMBER_WORDS: ReadonlyMap<string, number> = new Map<string, number>([
  ['one', 1], ['two', 2], ['three', 3], ['four', 4], ['five', 5],
  ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9], ['ten', 10],
  ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15],
  ['sixteen', 16], ['seventeen', 17], ['eighteen', 18], ['nineteen', 19], ['twenty', 20],
]);

interface InstantMatch {
  readonly verb: FlightVerb;
  readonly args?: Readonly<Record<string, string>>;
}

const EXACT_INSTANT_PHRASES: ReadonlyMap<string, InstantMatch> = new Map<string, InstantMatch>([
  ['next', { verb: 'next' }], ['next one', { verb: 'next' }], ['previous', { verb: 'previous' }],
  ['home', { verb: 'home' }], ['go home', { verb: 'home' }], ['start over view', { verb: 'home' }],
  ['stop', { verb: 'stop' }], ['stop everything', { verb: 'stop' }], ['stop listening', { verb: 'stop' }],
  ['undo', { verb: 'undo' }], ['undo that', { verb: 'undo' }], ['clear filters', { verb: 'clear_filters' }],
  ['zoom in', { verb: 'zoom', args: { direction: 'in' } }], ['zoom in a bit', { verb: 'zoom', args: { direction: 'in' } }],
  ['zoom out', { verb: 'zoom', args: { direction: 'out' } }],
  ['pan left', { verb: 'pan', args: { direction: 'left' } }], ['pan right', { verb: 'pan', args: { direction: 'right' } }],
  ['pan up', { verb: 'pan', args: { direction: 'up' } }], ['pan down', { verb: 'pan', args: { direction: 'down' } }],
  ['sort by price', { verb: 'axis', args: { axis: 'x', key: 'price' } }],
  ['cheapest first', { verb: 'axis', args: { axis: 'x', key: 'price' } }],
  ['sort by rating', { verb: 'axis', args: { axis: 'y', key: 'rating' } }],
  ['only refundable', { verb: 'filter', args: { name: 'refundable', value: 'on' } }],
  ['only step free', { verb: 'filter', args: { name: 'step_free', value: 'on' } }],
  ['only pets', { verb: 'filter', args: { name: 'pets', value: 'on' } }],
  ['only fast wifi', { verb: 'filter', args: { name: 'fast_wifi', value: 'on' } }],
  ...[...MODE_BY_ALIAS].map(([alias, mode]): [string, InstantMatch] => [`mode ${alias}`, { verb: 'mode', args: { mode } }]),
]);

const SINGLE_REF_AFFIXES: ReadonlyArray<{ prefix: string; suffix?: string; verb: FlightVerb }> = [
  { prefix: 'add ', suffix: ' to my trip', verb: 'pin' },
  { prefix: 'ask the group about ', verb: 'ask_group' },
  { prefix: 'focus on ', verb: 'focus' },
  { prefix: 'open ', verb: 'open' },
  { prefix: 'shortlist ', verb: 'shortlist' },
  { prefix: 'dismiss ', verb: 'dismiss' },
  { prefix: 'pin ', verb: 'pin' },
];

function makeCommand(
  verb: FlightVerb, raw: string, refs: number[] = [], args: Record<string, string> = {}, text: string | null = null,
): FlightCommand {
  return { verb, refs, args, text, raw };
}

function parseRefToken(token: string): number | null {
  return /^#[1-9]\d{0,2}$/.test(token) ? Number.parseInt(token.slice(1), 10) : null;
}

function parseQuotedText(input: string): string | null {
  if (input.length < 2 || input[0] !== '"') return null;
  let out = '';
  for (let i = 1; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '\\') {
      if (i + 1 >= input.length) return null;
      const next = input[i + 1];
      out += next === '"' || next === '\\' ? next : `\\${next}`;
      i += 1;
    } else if (ch === '"') {
      if (i !== input.length - 1) return null;
      return out.trim().length > 0 && out.length <= MAX_TEXT_CHARS ? out : null;
    } else {
      out += ch;
    }
  }
  return null;
}

export function parseFlightLine(line: string): FlightCommand | null {
  if (line.includes('\n') || line.includes('\r')) return null;
  const raw = line.trim();
  if (!raw) return null;

  // A quoted line ("> open #1") is someone else's words, so it is never a command.
  let body = raw.startsWith('- ') ? raw.slice(2).trimStart() : raw;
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
    case 'clear_filters': case 'next': case 'previous': case 'home': case 'undo': case 'stop':
      return rest === '' ? makeCommand(verb, raw) : null;
    case 'open': case 'focus': case 'shortlist': case 'pin': case 'dismiss': case 'ask_group': {
      const ref = parseRefToken(rest);
      return ref !== null ? makeCommand(verb, raw, [ref]) : null;
    }
    case 'highlight': case 'compare': {
      if (!rest) return null;
      const tokens = rest.split(/[ \t]+/);
      if (tokens.length < (verb === 'compare' ? 2 : 1) || tokens.length > MAX_REFS_PER_CMD) return null;
      const refs: number[] = [];
      for (const tok of tokens) {
        const ref = parseRefToken(tok);
        if (ref === null) return null;
        refs.push(ref);
      }
      return makeCommand(verb, raw, refs);
    }
    case 'point': {
      const innerSep = /[ \t]/.exec(rest);
      if (!innerSep) return null;
      const ref = parseRefToken(rest.slice(0, innerSep.index));
      const text = ref !== null ? parseQuotedText(rest.slice(innerSep.index).replace(/^[ \t]+/, '')) : null;
      return ref !== null && text !== null ? makeCommand(verb, raw, [ref], {}, text) : null;
    }
    case 'search': case 'say': case 'done': {
      const text = parseQuotedText(rest);
      return text !== null ? makeCommand(verb, raw, [], {}, text) : null;
    }
    case 'axis': {
      const parts = rest ? rest.split(/[ \t]+/) : [];
      const [axis, key] = parts;
      if (parts.length !== 2 || !axis || !key || (axis !== 'x' && axis !== 'y') || !VALID_AXIS_KEYS.has(key)) {
        return null;
      }
      return makeCommand(verb, raw, [], { axis, key });
    }
    case 'filter': {
      const parts = rest ? rest.split(/[ \t]+/) : [];
      const [name, value] = parts;
      if (parts.length !== 2 || !name || !value) return null;
      if (BOOLEAN_FILTERS.has(name)) {
        return value === 'on' || value === 'off' ? makeCommand(verb, raw, [], { name, value }) : null;
      }
      return name === 'max_price' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
        ? makeCommand(verb, raw, [], { name, value })
        : null;
    }
    case 'zoom':
      return rest === 'in' || rest === 'out' ? makeCommand(verb, raw, [], { direction: rest }) : null;
    case 'pan':
      return PAN_DIRECTIONS.has(rest) ? makeCommand(verb, raw, [], { direction: rest }) : null;
    case 'mode': {
      const mapped = MODE_BY_ALIAS.get(rest);
      return mapped !== undefined ? makeCommand(verb, raw, [], { mode: mapped }) : null;
    }
  }
}

/** A line and the JSON that runs on after its words, if any. Models don't always start a new line for it. */
export function splitAtJson(line: string): [words: string, json: string] {
  const at = line.search(/\{\s*"/);
  return at < 0 ? [line, ''] : [line.slice(0, at), line.slice(at)];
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
    const [words, json] = splitAtJson(line);
    const cmd = parseFlightLine(words);
    if (cmd) {
      out.push(cmd);
      this.emittedCount += 1;
    }
    if (json || cmd?.verb === 'stop' || cmd?.verb === 'done' || this.emittedCount >= MAX_STREAM_COMMANDS) {
      this.finished = true;
      this.buffer = '';
    }
  }
}

export function normalizeFlightPhrase(utterance: string): string {
  return utterance
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSpokenNumber(token: string | undefined): number | null {
  if (!token) return null;
  return SPOKEN_NUMBER_WORDS.get(token) ?? (/^[1-9]\d{0,2}$/.test(token) ? Number.parseInt(token, 10) : null);
}

function parseSpokenRefList(segment: string): number[] | null {
  if (!segment) return null;
  const tokens = segment.split(' ');
  const refs: number[] = [];
  let allowAnd = false;

  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] === 'and') {
      if (!allowAnd || i === tokens.length - 1) return null;
      allowAnd = false;
      continue;
    }
    if (tokens[i] === 'number' && ++i >= tokens.length) return null;
    const n = parseSpokenNumber(tokens[i]);
    if (n === null) return null;
    refs.push(n);
    if (refs.length > MAX_REFS_PER_CMD) return null;
    allowAnd = true;
  }
  return refs.length > 0 ? refs : null;
}

function parseSingleSpokenRef(segment: string): number | null {
  const refs = parseSpokenRefList(segment);
  return refs !== null && refs.length === 1 ? (refs[0] ?? null) : null;
}

export function matchInstantCommand(utterance: string): FlightCommand | null {
  const raw = utterance.trim();
  if (!raw) return null;
  const normalized = normalizeFlightPhrase(raw);
  if (!normalized) return null;

  const exact = EXACT_INSTANT_PHRASES.get(normalized);
  if (exact) return makeCommand(exact.verb, raw, [], exact.args ? { ...exact.args } : {});

  if (normalized.startsWith('compare ')) {
    const refs = parseSpokenRefList(normalized.slice('compare '.length));
    return refs && refs.length >= 2 ? makeCommand('compare', raw, refs) : null;
  }
  if (normalized.startsWith('highlight ')) {
    const refs = parseSpokenRefList(normalized.slice('highlight '.length));
    return refs ? makeCommand('highlight', raw, refs) : null;
  }

  for (const rule of SINGLE_REF_AFFIXES) {
    if (!normalized.startsWith(rule.prefix)) continue;
    if (rule.suffix !== undefined && !normalized.endsWith(rule.suffix)) continue;
    const endIdx = rule.suffix !== undefined ? normalized.length - rule.suffix.length : normalized.length;
    if (endIdx <= rule.prefix.length) continue;
    const ref = parseSingleSpokenRef(normalized.slice(rule.prefix.length, endIdx));
    if (ref !== null) return makeCommand(rule.verb, raw, [ref]);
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
  return value.replace(/[|"#]/g, '').replace(/\s+/g, ' ').trim();
}

/** What a question about a card is usually about. A pasted place comes with a made-up rating, which stays out. */
export function cardFacts({ id, vertical, location, rating }: Pick<MosaicItem, 'id' | 'vertical' | 'location' | 'rating'>) {
  return { type: VERTICAL_LABELS[vertical], place: location, rating: id.startsWith('intake-') ? undefined : rating };
}

const cut = (value: string, max: number) => sanitizeCardText(value).slice(0, max).trimEnd();

/** One line for each card, as a model reads it: `#2 Glass Villa | Cabin | Turks & Caicos | $410 | 4.96 stars`. */
export function describeCards(cards: readonly NumberedCard[], maxChars = 2000): string[] {
  if (maxChars <= 0) return [];
  const out: string[] = [];
  let usedChars = 0;

  for (const card of cards) {
    // A catalogue title ends in " · Place #12", which looks like a card number.
    const title = cut(card.title.split(' · ')[0], MAX_CARD_TITLE_CHARS);
    const line = [
      `#${card.n}${title ? ` ${title}` : ''}`,
      card.type,
      cut(card.place ?? '', MAX_CARD_PLACE_CHARS),
      `$${Math.round(card.price)}`,
      card.rating && card.rating > 0 && `${Number(card.rating.toFixed(2))} stars`,
      sanitizeCardText(card.reason ?? ''),
    ].filter(Boolean).join(' | ');
    const nextTotal = out.length === 0 ? line.length : usedChars + 1 + line.length;
    if (nextTotal > maxChars) break;
    out.push(line);
    usedChars = nextTotal;
  }
  return out;
}
