import type {
  LookAndSpeakAction,
  LookAndSpeakResolution,
  NumberedOverlayTarget,
  NumberedVoiceCommand,
} from './handsfreeTypes';

const ROW_BUCKET_TOLERANCE_PX = 12;

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

type NumberedVerb = NonNullable<NumberedVoiceCommand['verb']>;

const NUMBERED_VERB_PATTERNS: ReadonlyArray<{ verb: NumberedVerb; pattern: string }> = [
  { verb: 'throw_away', pattern: 'throw away' },
  { verb: 'shortlist', pattern: 'shortlist' },
  { verb: 'compare', pattern: 'compare' },
  { verb: 'focus', pattern: 'focus' },
  { verb: 'click', pattern: 'click' },
  { verb: 'open', pattern: 'open' },
  { verb: 'pin', pattern: 'pin' },
];

const LOOK_AND_SPEAK_RULES: ReadonlyArray<{
  phrases: readonly string[];
  action: LookAndSpeakAction;
  requiresTarget: boolean;
}> = [
  { phrases: ['drop in general chat', 'send to general chat'], action: 'drop_in_general_chat', requiresTarget: true },
  { phrases: ['pin to trip', 'pin card', 'pin this'], action: 'pin_to_trip', requiresTarget: true },
  { phrases: ['throw away', 'discard card', 'toss this'], action: 'throw_away', requiresTarget: true },
  { phrases: ['zoom in'], action: 'zoom_in', requiresTarget: false },
  { phrases: ['shortlist', 'shortlist card', 'shortlist this'], action: 'shortlist', requiresTarget: true },
  { phrases: ['compare', 'compare card', 'compare this'], action: 'compare', requiresTarget: true },
  { phrases: ['open', 'open card', 'open this'], action: 'open', requiresTarget: true },
  { phrases: ['back', 'go back'], action: 'back', requiresTarget: false },
];

function normalizeSpeech(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseOverlayIndex(token: string): number | null {
  if (/^\d+$/.test(token)) {
    const num = Number.parseInt(token, 10);
    return num > 0 ? num : null;
  }
  return NUMBER_WORDS[token] ?? null;
}

function measureMs(start: number): number {
  return Number((performance.now() - start).toFixed(3));
}

/**
 * Assigns deterministic 1-based Opensky-style numbered badges ordered top-to-bottom, left-to-right.
 */
export function buildNumberedTargets(
  items: ReadonlyArray<Omit<NumberedOverlayTarget, 'index'>>,
): NumberedOverlayTarget[] {
  const sorted = [...items].sort((a, b) => {
    const rowDiff = a.rect.y - b.rect.y;
    if (Math.abs(rowDiff) > ROW_BUCKET_TOLERANCE_PX) return rowDiff;
    const colDiff = a.rect.x - b.rect.x;
    if (colDiff !== 0) return colDiff;
    if (rowDiff !== 0) return rowDiff;
    return a.id.localeCompare(b.id);
  });

  return sorted.map((item, idx) => ({
    ...item,
    index: idx + 1,
  }));
}

/**
 * Resolves Opensky-style numbered overlay commands (`"show numbers"`, `"click 4"`, `"throw away 3"`, etc.).
 */
export function resolveNumberedVoiceCommand(utterance: string): NumberedVoiceCommand | null {
  const t0 = performance.now();
  const normalized = normalizeSpeech(utterance);
  if (!normalized) return null;

  if (normalized === 'show numbers' || normalized === 'display numbers' || normalized === 'number overlay') {
    return { kind: 'show_numbers', latencyMs: measureMs(t0) };
  }
  if (normalized === 'hide numbers' || normalized === 'clear numbers' || normalized === 'close numbers') {
    return { kind: 'hide_numbers', latencyMs: measureMs(t0) };
  }
  if (normalized === 'allow' || normalized === 'confirm') {
    return { kind: 'confirm_allow', latencyMs: measureMs(t0) };
  }
  if (normalized === 'cancel' || normalized === 'never mind') {
    return { kind: 'confirm_cancel', latencyMs: measureMs(t0) };
  }

  for (const { verb, pattern } of NUMBERED_VERB_PATTERNS) {
    const prefix = `${pattern} `;
    if (!normalized.startsWith(prefix)) continue;
    const rest = normalized.slice(prefix.length).trim();
    const firstToken = rest.split(' ')[0];
    const index = parseOverlayIndex(firstToken);
    if (index !== null && rest === firstToken) {
      return { kind: 'activate_number', index, verb, latencyMs: measureMs(t0) };
    }
  }

  return null;
}

/**
 * Enforces explicit allow/cancel voice confirmation for mutating or sensitive overlay actions.
 */
export function requiresOverlaySafetyConfirmation(
  target: NumberedOverlayTarget,
  verb?: NumberedVoiceCommand['verb'],
): boolean {
  if (target.mutating || target.sensitive === true) return true;
  return verb === 'throw_away' || verb === 'pin';
}

/**
 * Fuses the currently gazed card ID with short Look+Speak commands (`"throw away"`, `"pin to trip"`, etc.).
 */
export function resolveLookAndSpeakCommand(
  utterance: string,
  gazeFocusedItemId: string | null,
): LookAndSpeakResolution | null {
  const t0 = performance.now();
  const normalized = normalizeSpeech(utterance);
  if (!normalized) return null;

  for (const rule of LOOK_AND_SPEAK_RULES) {
    for (const phrase of rule.phrases) {
      if (normalized === phrase) {
        return {
          action: rule.action,
          targetItemId: gazeFocusedItemId,
          requiresTarget: rule.requiresTarget,
          matchedPhrase: phrase,
          latencyMs: measureMs(t0),
        };
      }
    }
  }

  return null;
}
