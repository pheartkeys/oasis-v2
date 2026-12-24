import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  suggestAssignments,
  type CommandModelChoice,
  type SubscriptionId,
  type SubscriptionInfo,
  type SubscriptionsBridge,
} from '@oasis/shared';

const info = (
  id: SubscriptionId,
  models: string[],
  over: Partial<SubscriptionInfo> = {},
): SubscriptionInfo => ({
  id,
  status: 'ready',
  models: models.map((m) => ({ id: m, name: m.replace(/\[.*$/, '') })),
  defaultModelId: models[0] ?? null,
  detail: null,
  checkedAt: 1,
  ...over,
});

const CHATGPT = info('chatgpt', ['gpt-6.3-astra', 'gpt-6-astra', 'gpt-5.6-luna']);
/** A slice of Cursor's real list: ids carry settings in brackets, and "gemini" contains "mini". */
const CURSOR = info('cursor', [
  'default[]',
  'grok-4.7[context=256k,reasoning_effort=high,fast=true]',
  'claude-opus-5-6[context=300k,reasoning_effort=high]',
  'claude-opus-4-8[thinking=true,context=300k,effort=high]',
  'gemini-4-neon[context=300k,reasoning_effort=high]',
  'gpt-6.2-sol[context=272k,reasoning=high,fast=false]',
  'gpt-6.2-astra[context=272k,reasoning=high,fast=false]',
  'gpt-6.3-astra[context=272k,reasoning=high,fast=false]',
  'claude-fable-5-2[context=300k,effort=high,fast=false]',
  'gemini-3-flash[]',
  'gemini-3.8-flash[reasoning_effort=high]',
  'deepseek-v41-flash-1017[reasoning_effort=high]',
  'gpt-5.4-mini[reasoning=medium]',
  'claude-haiku-5-5[thinking=true,context=300k,reasoning_effort=high]',
]);

describe('suggestAssignments', () => {
  it('takes the first matching word in order, newest version first', () => {
    expect(suggestAssignments([CURSOR])).toEqual({
      voice: { subscription: 'cursor', modelId: 'gemini-3.8-flash[reasoning_effort=high]' },
      utility: { subscription: 'cursor', modelId: 'gemini-4-neon[context=300k,reasoning_effort=high]' },
      reasoning: { subscription: 'cursor', modelId: 'gpt-6.3-astra[context=272k,reasoning=high,fast=false]' },
    });
  });

  it('matches whole words only and ignores settings in brackets and date stamps', () => {
    // "fast=true" and "gemini" must not count as "fast" and "mini".
    const sub = info('cursor', ['grok-4.7[fast=true]', 'gemini-3.1-pro[]', 'claude-haiku-4-5-20251001', 'claude-haiku-5-5']);
    expect(suggestAssignments([sub]).voice).toEqual({ subscription: 'cursor', modelId: 'claude-haiku-5-5' });
  });

  it('falls back to the first ready subscription default model', () => {
    const out = suggestAssignments([info('claude', ['x'], { status: 'signed_out' }), CHATGPT]);
    expect(out.voice).toEqual({ subscription: 'chatgpt', modelId: 'gpt-5.6-luna' });
    expect(out.utility).toEqual({ subscription: 'chatgpt', modelId: 'gpt-6.3-astra' });
    expect(out.reasoning).toEqual({ subscription: 'chatgpt', modelId: 'gpt-6.3-astra' });
  });

  it('prefers the earlier subscription when two offer the same model, and skips ones that are not ready', () => {
    const claude = info('claude', ['claude-opus-5-6', 'claude-sonnet-5-6']);
    const viaCursor = info('cursor', ['claude-sonnet-5-6[context=300k]', 'claude-sonnet-5-5[context=300k]']);
    expect(suggestAssignments([claude, viaCursor]).utility).toEqual({ subscription: 'claude', modelId: 'claude-sonnet-5-6' });
    expect(suggestAssignments([viaCursor, claude]).utility?.subscription).toBe('cursor');
    expect(suggestAssignments([{ ...claude, status: 'error' }, { ...CURSOR, status: 'available' }])).toEqual({
      voice: null, utility: null, reasoning: null,
    });
    expect(suggestAssignments([info('grok', [], { defaultModelId: null })]).voice).toBeNull();
  });
});

const KEY = 'oasis-command-models';

function fakeBridge(infos: SubscriptionInfo[], over: Partial<SubscriptionsBridge> = {}): SubscriptionsBridge {
  const find = (id: SubscriptionId) => infos.find((i) => i.id === id)!;
  return {
    list: async () => infos,
    connect: async (id) => ({ ...find(id), status: 'ready' }),
    disconnect: async (id) => ({ ...find(id), status: 'available', models: [], defaultModelId: null }),
    installConnector: async (id) => ({ ...find(id), status: 'available' }),
    efforts: async () => [],
    prewarm: async () => {},
    prompt: async (req) => ({ ok: true, text: 'hi', modelId: req.choice.modelId, stopReason: null, firstTokenMs: 1, totalMs: 2 }),
    cancel: async () => {},
    onChunk: () => () => {},
    ...over,
  };
}

async function loadStore(opts: { saved?: string; bridge?: SubscriptionsBridge } = {}) {
  const data = new Map<string, string>();
  if (opts.saved !== undefined) data.set(KEY, opts.saved);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  vi.stubGlobal('window', opts.bridge ? { oasisDesktop: { subscriptions: opts.bridge } } : {});
  vi.resetModules();
  const mod = await import('../../apps/web-pwa/src/state/useCommandModelsStore');
  return { ...mod, data, state: () => mod.useCommandModelsStore.getState() };
}

describe('useCommandModelsStore', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it('throws away saved data that is not a valid choice', async () => {
    const { parseSavedChoices } = await loadStore();
    const none = { voice: null, utility: null, reasoning: null };
    expect(parseSavedChoices('{not json')).toEqual(none);
    expect(parseSavedChoices('[1,2]')).toEqual(none);
    expect(parseSavedChoices(null)).toEqual(none);
    expect(
      parseSavedChoices(
        JSON.stringify({
          voice: { subscription: 'evil', modelId: 'x' },
          utility: { subscription: 'claude', modelId: 42 },
          reasoning: { subscription: 'claude', modelId: 'claude-fable-5-2', effort: 7, extra: '<script>' },
          __proto__: { polluted: true },
        }),
      ),
    ).toEqual({ ...none, reasoning: { subscription: 'claude', modelId: 'claude-fable-5-2' } });
    expect(parseSavedChoices(JSON.stringify({ voice: { subscription: 'claude', modelId: 'x'.repeat(500) } }))).toEqual(none);
  });

  it('in a browser there is nothing to connect, and nothing breaks', async () => {
    const s = await loadStore({ saved: JSON.stringify({ voice: { subscription: 'claude', modelId: 'claude-haiku-5-5' } }) });
    expect(s.getSubscriptionsBridge()).toBeNull();
    await s.state().refresh();
    await s.state().connect('claude');
    expect(s.state().subscriptions).toEqual([]);
    expect(s.state().errors.claude).toMatch(/Mac app/);
    expect(s.getChoice('voice')).toBeNull();
  });

  it('uses suggestions until the person chooses, then saves the choice', async () => {
    const s = await loadStore({ bridge: fakeBridge([CHATGPT]) });
    await s.state().refresh();
    expect(s.getChoice('voice')).toEqual({ subscription: 'chatgpt', modelId: 'gpt-5.6-luna' });
    expect(s.resolveChoices(s.state().subscriptions, s.state().saved).voice.source).toBe('suggested');

    const pick: CommandModelChoice = { subscription: 'chatgpt', modelId: 'gpt-6-astra', effort: 'high' };
    s.state().setChoice('voice', pick);
    expect(s.getChoice('voice')).toEqual(pick);
    expect(s.resolveChoices(s.state().subscriptions, s.state().saved).voice.source).toBe('chosen');
    expect(JSON.parse(s.data.get(KEY)!).voice).toEqual(pick);

    s.state().setChoice('voice', null);
    expect(s.getChoice('voice')).toEqual({ subscription: 'chatgpt', modelId: 'gpt-5.6-luna' });
    expect(JSON.parse(s.data.get(KEY)!).voice).toBeNull();
  });

  it('falls back to the suggestion, and says so, when the saved model or subscription is gone', async () => {
    const saved = JSON.stringify({
      voice: { subscription: 'chatgpt', modelId: 'gpt-4-retired' },
      reasoning: { subscription: 'claude', modelId: 'claude-fable-5-2' },
    });
    const claudeOff = info('claude', [], { status: 'signed_out', defaultModelId: null });
    const s = await loadStore({ saved, bridge: fakeBridge([claudeOff, CHATGPT]) });
    await s.state().refresh();
    const resolved = s.resolveChoices(s.state().subscriptions, s.state().saved);
    expect(resolved.voice).toEqual({ choice: { subscription: 'chatgpt', modelId: 'gpt-5.6-luna' }, source: 'unavailable' });
    expect(resolved.reasoning).toEqual({ choice: { subscription: 'chatgpt', modelId: 'gpt-6.3-astra' }, source: 'unavailable' });
    expect(resolved.utility.source).toBe('suggested');
    // The pick is kept, so it comes back when the subscription does.
    expect(JSON.parse(s.data.get(KEY)!)).toMatchObject(JSON.parse(saved));
  });

  it('marks a subscription busy while it works and swaps in the result', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const claude = info('claude', ['claude-sonnet-5-6'], { status: 'available' });
    const bridge = fakeBridge([claude, CHATGPT], {
      connect: async (id) => { await gate; return { ...claude, id, status: 'ready' }; },
    });
    const s = await loadStore({ bridge });
    await s.state().refresh();
    const pending = s.state().connect('claude');
    expect(s.state().busy.claude).toBe(true);
    expect(s.state().busy.chatgpt).toBeFalsy();
    release();
    await pending;
    expect(s.state().busy.claude).toBe(false);
    expect(s.state().subscriptions.find((i) => i.id === 'claude')?.status).toBe('ready');

    await s.state().disconnect('claude');
    expect(s.state().subscriptions.find((i) => i.id === 'claude')?.status).toBe('available');
  });

  it('keeps an error per subscription in plain words and never throws', async () => {
    const bridge = fakeBridge([info('claude', [], { status: 'needs_connector' }), CHATGPT], {
      installConnector: async () => { throw new Error('ENOENT spawn npm /Users/someone/.secret'); },
      list: async (force) => { if (force) throw new Error('boom'); return [CHATGPT, { id: 'nope' } as never, null as never]; },
    });
    const s = await loadStore({ bridge });
    await s.state().refresh();
    expect(s.state().subscriptions.map((i) => i.id)).toEqual(['chatgpt']); // junk from the bridge is dropped
    await s.state().installConnector('claude');
    expect(s.state().busy.claude).toBe(false);
    expect(s.state().errors.claude).toBeTruthy();
    expect(s.state().errors.claude).not.toMatch(/ENOENT|secret/);
    expect(s.state().errors.chatgpt).toBeUndefined();

    await s.state().refresh(true);
    expect(s.state().listError).toBeTruthy();
    expect(s.state().subscriptions.map((i) => i.id)).toEqual(['chatgpt']); // the last good list stays
  });
});
