import {
  COMMAND_KINDS,
  type CommandKind,
  type CommandModelAssignments,
  type CommandModelChoice,
  type SubscriptionEffort,
  type SubscriptionInfo,
  type SubscriptionModel,
} from './subscriptions';

/** Words that mark a model as right for each kind of command, best first. */
const SUGGESTION_WORDS: Record<CommandKind, readonly string[]> = {
  voice: ['flash', 'hydrogen', 'luna', 'haiku', 'mini', 'fast', 'neon'],
  utility: ['neon', 'sonnet', 'sol', 'opus'],
  reasoning: ['astra', 'fable', 'carbon', 'opus'],
};

/** Whole words of some text. Settings in brackets ("[fast=true]") are not part of a model's name. */
const words = (text: string): string[] => text.replace(/\[.*$/, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * ponytail: the version is the one- and two-digit numbers in the id ("gpt-6.3-astra" is 6.3), or in the name
 * when the id has none, so date stamps are skipped and "5p3" style versions count as none. Good enough to
 * order one family; parse per provider if a wrong pick ever shows up.
 */
function version(model: SubscriptionModel): number[] {
  const numbers = (text: string) => words(text).filter((w) => /^\d{1,2}$/.test(w)).map(Number);
  const fromId = numbers(model.id);
  return fromId.length > 0 ? fromId : numbers(model.name);
}

function newestFirst(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (b[i] ?? -1) - (a[i] ?? -1);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Thinking levels from least to most. Every provider lists its own in its own order, some with the highest first. */
const LEVELS = ['none', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'extra', 'max', 'ultra'];
const levelOf = (e: SubscriptionEffort): number => Math.max(...[...words(e.id), ...words(e.name)].map((w) => LEVELS.indexOf(w)), -1);

/**
 * How hard a model thinks when the person picked no level: as little as it can for quick answers, "medium" for deep
 * thinking. `null` leaves it to the provider.
 */
export function suggestedEffort(kind: CommandKind, efforts: readonly SubscriptionEffort[]): SubscriptionEffort | null {
  if (kind === 'reasoning') return efforts.find((e) => levelOf(e) === LEVELS.indexOf('medium')) ?? null;
  return efforts.filter((e) => levelOf(e) >= 0).sort((a, b) => levelOf(a) - levelOf(b))[0] ?? null;
}

/** A sensible model for each kind of command from what the person has connected. `null` when nothing is ready. */
export function suggestAssignments(infos: readonly SubscriptionInfo[]): CommandModelAssignments {
  const ready = infos.filter((info) => info.status === 'ready');
  const all = ready.flatMap((info) =>
    info.models.map((model) => ({ subscription: info.id, modelId: model.id, words: [...words(model.id), ...words(model.name)], version: version(model) })),
  );
  const first = ready[0];
  const fallbackId = first ? (first.defaultModelId ?? first.models[0]?.id ?? null) : null;
  const fallback: CommandModelChoice | null = first && fallbackId ? { subscription: first.id, modelId: fallbackId } : null;

  const out = {} as CommandModelAssignments;
  for (const kind of COMMAND_KINDS) {
    let pick: CommandModelChoice | null = null;
    for (const word of SUGGESTION_WORDS[kind]) {
      // Array.sort is stable, so equal versions keep the order the subscriptions came in.
      const best = all.filter((m) => m.words.includes(word)).sort((a, b) => newestFirst(a.version, b.version))[0];
      if (best) {
        pick = { subscription: best.subscription, modelId: best.modelId };
        break;
      }
    }
    out[kind] = pick ?? fallback;
  }
  return out;
}
