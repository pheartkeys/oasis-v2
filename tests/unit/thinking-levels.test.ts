import { describe, expect, it } from 'vitest';
import { suggestAssignments, suggestedEffort, type SubscriptionId, type SubscriptionInfo } from '@oasis/shared';
import { call, connect, install, log, prompt, registration, sent, starts, until, useSubscriptions } from '../fixtures/subscriptionsHarness';

useSubscriptions();

const efforts = (...names: string[]) => names.map((name) => ({ id: name.toLowerCase().replaceAll(' ', '_'), name }));

describe('the thinking level when the person picked none', () => {
  it('is the lowest for voice and everyday, medium for deep thinking, whatever order the provider lists them in', () => {
    const grok = [{ id: 'xhigh', name: 'Extra High' }, ...efforts('High', 'Medium', 'Low')];
    const chatgpt = efforts('Low', 'Medium', 'High', 'Xhigh', 'Max', 'Ultra');
    for (const list of [grok, chatgpt]) {
      expect(suggestedEffort('voice', list)?.id).toBe('low');
      expect(suggestedEffort('utility', list)?.id).toBe('low');
      expect(suggestedEffort('reasoning', list)?.id).toBe('medium');
    }
    expect(suggestedEffort('voice', efforts('Default', 'High', 'Minimal', 'Low'))?.id).toBe('minimal');
    // Not offered, or nothing Oasis knows: the provider's own level stays.
    expect(suggestedEffort('reasoning', efforts('Low', 'High'))).toBeNull();
    expect(suggestedEffort('voice', efforts('Default', 'Deep dive'))).toBeNull();
    expect(suggestedEffort('voice', [])).toBeNull();
  });

  /** The level each answered question was really asked at. */
  const levels = () => log().filter((e) => e.answered).map((e) => e.effort);
  const smart = (more = {}) => ({ choice: { subscription: 'gemini', modelId: 'smart', ...more } });

  it('is really set in the program, from the first question on, and a picked level wins', async () => {
    install('agy', { levels: ['ultra', 'high', 'medium', 'low'] });
    await connect();
    for (const more of [{ kind: 'voice' }, { kind: 'utility' }, { kind: 'reasoning' }, { kind: 'voice', effort: 'ultra' }, { kind: 'utility', effort: 'gone' }, {}]) {
      expect((await prompt('hello', smart(more))).ok).toBe(true);
    }
    expect(levels()).toEqual(['low', 'low', 'medium', 'ultra', 'low', 'high']);
  });

  it('is the same in the session opened ahead of time, so the first question can use it', async () => {
    install('agy', { levels: ['low', 'medium', 'high'] });
    await connect();
    await call('prewarm', smart({ kind: 'voice' }).choice);
    const waiting = `s${sent('session/new').length}`;
    await prompt('hello', smart({ kind: 'voice' }));
    expect(sent('session/prompt').at(-1)!.params!.sessionId).toBe(waiting);
    // Deep thinking needs another level, so it never gets the one left for the next quick question.
    await until(() => sent('session/new').length === 3);
    await prompt('hello', smart({ kind: 'reasoning' }));
    expect(sent('session/prompt').at(-1)!.params!.sessionId).not.toBe('s3');
    expect(levels()).toEqual(['low', 'medium']);
  });

  it('goes back to the provider\'s own for deep thinking without a "medium", also after a quick question or a restart', async () => {
    install('cursor-agent', { sharedModel: true, levels: ['low', 'high'] });
    await connect('cursor');
    const askAs = async (kind: string) => expect((await prompt('hello', { choice: { subscription: 'cursor', modelId: 'smart', kind } })).ok).toBe(true);
    for (const kind of ['utility', 'reasoning', 'voice', 'reasoning', 'utility']) await askAs(kind);
    registration.service.pool.stopSubscription('cursor');
    await askAs('reasoning');
    expect(starts()).toHaveLength(2);
    expect(levels()).toEqual(['low', 'high', 'low', 'high', 'low', 'high']);
  });

  it('is not the last quick question\'s for another model either, where one level counts for all of them', async () => {
    install('cursor-agent', { sharedModel: true, allLevels: true, levels: ['low', 'high'] });
    await connect('cursor');
    for (const [modelId, kind] of [['tiny', 'utility'], ['smart', 'reasoning'], ['tiny', 'voice'], ['smart', 'reasoning']]) {
      expect((await prompt('hello', { choice: { subscription: 'cursor', modelId, kind } })).ok).toBe(true);
    }
    expect(levels()).toEqual(['low', 'high', 'low', 'high']);
  });

  it('refuses a kind it does not know', async () => {
    install('agy');
    await connect();
    expect(await prompt('hello', smart({ kind: 'everything' }))).toMatchObject({ ok: false, error: expect.any(String) });
    expect(sent('session/prompt')).toEqual([]);
  });
});

describe('why a model gave no answer', () => {
  it('tells apart too slow, stopped for a tool, and anything else', async () => {
    install('agy');
    await connect();
    registration.service.pool.cancelGraceMs = 100;
    expect(await prompt('HANG', { timeoutMs: 300 })).toMatchObject({ ok: false, failed: 'slow' });
    expect(await prompt('TOOL')).toMatchObject({ ok: false, failed: 'tool' });
    expect((await prompt('FAILED')).failed).toBeUndefined();
    expect((await prompt('hello')).failed).toBeUndefined();
    const stopped = prompt('HANG');
    await until(() => sent('session/prompt').length === 5);
    await call('cancel', 'r1');
    expect((await stopped).failed).toBeUndefined();
  });
});

describe('the suggested voice model', () => {
  const ready = (id: SubscriptionId, ids: string[]): SubscriptionInfo => ({
    id, status: 'ready', connected: true, models: ids.map((m) => ({ id: m, name: m })), defaultModelId: ids[0], detail: null, checkedAt: 1,
  });
  const CHATGPT = ready('chatgpt', ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-luna', 'gpt-5.6-luna']);

  it('is a Gemini flash or Hydrogen model before ChatGPT Luna, and Luna when there is no Gemini', () => {
    const gemini = ['gemini-4-neon', 'gemini-4-carbon', 'gemini-helium', 'gemini-4-hydrogen', 'gemini-pro-orchestrator-neon'];
    expect(suggestAssignments([CHATGPT, ready('gemini', gemini)]).voice).toEqual({ subscription: 'gemini', modelId: 'gemini-4-hydrogen' });
    expect(suggestAssignments([CHATGPT, ready('gemini', [...gemini, 'gemini-3.8-flash'])]).voice?.modelId).toBe('gemini-3.8-flash');
    expect(suggestAssignments([CHATGPT]).voice?.modelId).toBe('gpt-6-luna');
  });
});
