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
  connected: over.status === undefined || over.status === 'ready',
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
    refresh: async (id) => find(id),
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
    // Cursor's ids carry their settings, so they run long.
    const long = { subscription: 'cursor', modelId: `claude-opus-5[${'context=300k,'.repeat(21)}]` };
    expect(long.modelId.length).toBeGreaterThan(200);
    expect(parseSavedChoices(JSON.stringify({ voice: long })).voice).toEqual(long);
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
    expect(s.getChoice('voice')).toEqual({ subscription: 'chatgpt', modelId: 'gpt-5.6-luna', kind: 'voice' });
    expect(s.resolveChoices(s.state().subscriptions, s.state().saved).voice.source).toBe('suggested');

    const pick: CommandModelChoice = { subscription: 'chatgpt', modelId: 'gpt-6-astra', effort: 'high' };
    s.state().setChoice('voice', pick);
    expect(s.getChoice('voice')).toEqual({ ...pick, kind: 'voice' });
    expect(s.resolveChoices(s.state().subscriptions, s.state().saved).voice.source).toBe('chosen');
    expect(JSON.parse(s.data.get(KEY)!).voice).toEqual(pick);

    s.state().setChoice('voice', null);
    expect(s.getChoice('voice')).toEqual({ subscription: 'chatgpt', modelId: 'gpt-5.6-luna', kind: 'voice' });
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
    expect(resolved.voice).toEqual({ choice: { subscription: 'chatgpt', modelId: 'gpt-5.6-luna', kind: 'voice' }, source: 'unavailable' });
    expect(resolved.reasoning).toEqual({ choice: { subscription: 'chatgpt', modelId: 'gpt-6.3-astra', kind: 'reasoning' }, source: 'unavailable' });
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
      list: async () => { if (failList) throw new Error('boom'); return [CHATGPT, { id: 'nope' } as never, null as never]; },
    });
    let failList = false;
    const s = await loadStore({ bridge });
    await s.state().refresh();
    expect(s.state().subscriptions.map((i) => i.id)).toEqual(['chatgpt']); // junk from the bridge is dropped
    await s.state().installConnector('claude');
    expect(s.state().busy.claude).toBe(false);
    expect(s.state().errors.claude).toBeTruthy();
    expect(s.state().errors.claude).not.toMatch(/ENOENT|secret/);
    expect(s.state().errors.chatgpt).toBeUndefined();

    failList = true;
    await s.state().refresh();
    expect(s.state().listError).toBeTruthy();
    expect(s.state().subscriptions.map((i) => i.id)).toEqual(['chatgpt']); // the last good list stays
  });

  it('a list that answers late never undoes a connect or disconnect', async () => {
    let answerList!: (infos: SubscriptionInfo[]) => void;
    const claudeOff = info('claude', [], { status: 'available', defaultModelId: null });
    const before = [claudeOff, CHATGPT];
    let hold = false;
    const bridge = fakeBridge(before, {
      list: () => (hold ? new Promise((r) => (answerList = r)) : Promise.resolve(before)),
      connect: async (id) => info(id, ['claude-sonnet-5-6']),
      disconnect: async (id) => info(id, [], { status: 'available', defaultModelId: null }),
    });
    const s = await loadStore({ bridge });
    await s.state().refresh();
    const status = (id: SubscriptionId) => s.state().subscriptions.find((i) => i.id === id)?.status;

    hold = true;
    const slow = s.state().refresh(); // asked before the person acted
    await Promise.resolve();
    await s.state().connect('claude');
    await s.state().disconnect('chatgpt');
    answerList(before); // the old picture arrives last
    await slow;
    expect(status('claude')).toBe('ready');
    expect(status('chatgpt')).toBe('available');
  });

  it('asks again for every row the Mac app has not looked for yet, connected or not', async () => {
    // Right after launch every row is a placeholder: "available", no models, never checked.
    const placeholder = (id: SubscriptionId, connected: boolean) =>
      info(id, [], { status: 'available', connected, defaultModelId: null, checkedAt: 0, detail: 'Looking for it on this computer.' });
    const real: Partial<Record<SubscriptionId, SubscriptionInfo>> = {
      claude: info('claude', [], { status: 'needs_connector', defaultModelId: null }),
      chatgpt: CHATGPT,
      grok: info('grok', [], { status: 'not_installed', defaultModelId: null }),
    };
    const bridge = fakeBridge([], {
      list: async () => [placeholder('claude', false), placeholder('chatgpt', true), placeholder('grok', false)],
      refresh: async (id) => real[id]!,
    });
    const s = await loadStore({ bridge });
    await s.state().refresh();
    expect(s.state().subscriptions.map((i) => i.status)).toEqual(['needs_connector', 'ready', 'not_installed']);
  });

  it('loads each connected subscription on its own, so a slow one holds nothing up', async () => {
    let answerCursor!: (i: SubscriptionInfo) => void;
    const loading = (id: SubscriptionId) => info(id, [], { status: 'available', connected: true, defaultModelId: null });
    const asked: SubscriptionId[] = [];
    const bridge = fakeBridge([loading('chatgpt'), loading('cursor'), info('grok', [], { status: 'available', defaultModelId: null })], {
      refresh: (id) => {
        asked.push(id);
        return id === 'cursor' ? new Promise((r) => (answerCursor = r)) : Promise.resolve(CHATGPT);
      },
    });
    const s = await loadStore({ bridge });
    const all = s.state().refresh();
    await vi.waitFor(() => expect(s.getChoice('voice')).toEqual({ subscription: 'chatgpt', modelId: 'gpt-5.6-luna', kind: 'voice' }));
    expect([...new Set(asked)].sort()).toEqual(['chatgpt', 'cursor']); // Grok isn't connected, so its program is never started
    await vi.waitFor(() => expect(s.state().checking.chatgpt).toBe(false));
    expect(s.state().checking.cursor).toBe(true);
    expect(s.getChoice('voice')?.subscription).toBe('chatgpt'); // usable while Cursor is still loading

    // Disconnecting while the slow one is still loading wins over its late answer.
    await s.state().disconnect('cursor');
    answerCursor(CURSOR);
    await all;
    expect(s.state().subscriptions.find((i) => i.id === 'cursor')?.status).toBe('available');
    expect(s.state().checking.cursor).toBe(false);
  });

  it('drops models without a name instead of breaking, and says when a pick has nothing to run on', async () => {
    const odd = { ...CHATGPT, models: [{ id: 'gpt-6.3-astra', name: 'Astra' }, { id: 'nameless' }, null, { id: 7, name: 'x' }] } as never;
    const s = await loadStore({ bridge: fakeBridge([odd]), saved: JSON.stringify({ voice: { subscription: 'claude', modelId: 'claude-haiku-5-5' } }) });
    await s.state().refresh();
    expect(s.state().subscriptions[0].models).toEqual([{ id: 'gpt-6.3-astra', name: 'Astra' }]);
    expect(() => s.resolveChoices(s.state().subscriptions, s.state().saved)).not.toThrow();

    const none = await loadStore({ bridge: fakeBridge([]), saved: JSON.stringify({ voice: { subscription: 'claude', modelId: 'claude-haiku-5-5' } }) });
    await none.state().refresh();
    const resolved = none.resolveChoices(none.state().subscriptions, none.state().saved);
    expect(resolved.voice).toEqual({ choice: null, source: 'unavailable' });
    expect(resolved.utility).toEqual({ choice: null, source: 'suggested' });
  });
});
