import type { SubscriptionId, SubscriptionModel } from '@oasis/shared';
import { asList, isJson, type Json } from './acpClient';

const MAX_OPTIONS = 1_000;
/** What cursor-agent sends as its answer when the account can't be used. */
const CURSOR_NOTICES = [
  'Please sign in to continue',
  'Upgrade your plan to continue',
  'Add a payment method to continue',
  'Check your settings to continue',
];
const clip = (value: unknown, max: number): string => (typeof value === 'string' ? value.slice(0, max) : '');

export interface SessionOption {
  configId: string;
  current: string | null;
  values: SubscriptionModel[];
}

function toValue(id: unknown, raw: Json): SubscriptionModel[] {
  if (typeof id !== 'string' || !id || id.length > 300) return [];
  const description = clip(raw.description, 500);
  return [{ id, name: clip(raw.name, 200) || id, ...(description ? { description } : {}) }];
}

/** Reads the setting of one category. Its choices may be grouped one level deep. */
export function readOption(configOptions: unknown, category: 'model' | 'thought_level'): SessionOption | null {
  const entry = asList(configOptions).find((o) => o.category === category && typeof o.id === 'string');
  if (!entry) return null;
  const values = asList(entry.options)
    .flatMap((o) => (Array.isArray(o.options) ? asList(o.options) : [o]))
    .flatMap((o) => toValue(o.value, o));
  return {
    configId: entry.id as string,
    current: clip(entry.currentValue, 300) || null,
    values: values.slice(0, MAX_OPTIONS),
  };
}

/** Every model on offer. The older `models` list is incomplete, so it only counts when there is no model setting. */
export function readModels(session: Json): Omit<SessionOption, 'configId'> & { configId: string | null } {
  const option = readOption(session.configOptions, 'model');
  if (option) return option;
  const models = isJson(session.models) ? session.models : {};
  return {
    configId: null,
    current: clip(models.currentModelId, 300) || null,
    values: asList(models.availableModels).flatMap((m) => toValue(m.modelId, m)).slice(0, MAX_OPTIONS),
  };
}

/** The mode that lets the program do the least, or null when it has no such mode. */
export function strictestMode(session: Json): string | null {
  const offered = asList(isJson(session.modes) ? session.modes.availableModes : null).map((m) => m.id);
  return ['read-only', 'ask', 'plan'].find((id) => offered.includes(id)) ?? null;
}

/** Whether a piece of answer text comes from the program itself, such as a warning, and not from the model. */
export function isNotice(id: SubscriptionId, update: Json, text: string): boolean {
  // The connector words its own warnings like this, and gives them no id. Any other text could be the answer.
  // ponytail: that includes the error text of some failed turns, which arrives the same way as an answer without an id.
  if (id === 'chatgpt') return typeof update.messageId !== 'string' && /^(Config warning|Warning): /.test(text);
  return id === 'cursor' && CURSOR_NOTICES.includes(text.trim());
}
