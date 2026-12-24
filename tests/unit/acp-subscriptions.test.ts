import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SubscriptionInfo } from '@oasis/shared';
import {
  alive, binDir, call, chunks, connect, FakePage, handlers, install, log, pids, prompt, refresh, register, registration, sent, starts, statusOf, until, userDataDir, useSubscriptions,
} from '../fixtures/subscriptionsHarness';

useSubscriptions();

describe('finding and connecting subscriptions', () => {
  it('lists what is on this computer without starting anything', async () => {
    install('agy');
    install('codex');
    const byId = Object.fromEntries((await call<SubscriptionInfo[]>('list')).map((s) => [s.id, s]));
    expect(byId.gemini.status).toBe('available');
    expect(byId.claude.status).toBe('not_installed');
    expect(byId.chatgpt).toMatchObject({ status: 'needs_connector', connector: { name: '@agentclientprotocol/codex-acp', version: '1.11.0' } });
    expect(log()).toEqual([]);
  });

  it('signs in, loads every grouped model, remembers only the id, and forgets on disconnect', async () => {
    install('agy', { signedOut: true, helper: true });
    const [info, twin] = await Promise.all([connect(), connect()]);
    expect(info).toMatchObject({ status: 'ready', connected: true, defaultModelId: 'smart', detail: null });
    expect(twin).toEqual(info);
    expect(info.models).toEqual([
      { id: 'tiny', name: 'Tiny', description: 'Quick' },
      { id: 'smart', name: 'Smart' },
      { id: 'smart[x=1]', name: 'Smart X' },
    ]);
    expect(sent('authenticate').map((e) => e.params)).toEqual([{ methodId: 'oauth-personal' }]);
    expect(sent('initialize')).toHaveLength(1);

    expect(log()[0].start).toEqual(['acp']);
    expect(JSON.parse(fs.readFileSync(path.join(userDataDir, 'subscriptions.json'), 'utf8'))).toEqual({ connected: ['gemini'] });

    const opened = sent('session/new').length;
    expect(await statusOf('gemini')).toEqual(info);
    expect(sent('session/new')).toHaveLength(opened);
    expect((await refresh()).models).toHaveLength(3);
    expect(sent('session/new').length).toBeGreaterThan(opened);

    expect(await call('disconnect', 'gemini')).toMatchObject({ status: 'available', connected: false });
    await until(() => !pids().some(alive));
    expect(sent('logout')).toEqual([]);
    expect((await prompt('hello')).error).toMatch(/Connect Gemini/);
  });

  it("doesn't pass off a program's own messages as an answer", async () => {
    install('cursor-agent');
    install('codex');
    install('codex-acp');
    await connect('cursor');
    await connect('chatgpt');
    const cursor = await prompt('PAY', { choice: { subscription: 'cursor', modelId: 'smart' } });
    expect(cursor).toMatchObject({ ok: false, text: '', firstTokenMs: null, error: 'Cursor says: Add a payment method to continue' });
    const choice = { subscription: 'chatgpt', modelId: 'smart' };
    expect(await prompt('WARN', { choice })).toMatchObject({ ok: true, text: 'Café ready' });
    expect(await prompt('NOID', { choice })).toMatchObject({ ok: true, text: 'No id. Café ready' });
    expect(await prompt('WARN FAILED', { choice })).toMatchObject({ ok: false, error: expect.stringMatching(/^ChatGPT says: Warning: Exceeded skills/) });
    expect(chunks.map((c) => c.text).join('')).toBe('Café readyNo id. Café ready');
  });

  it('never lets a prompt become a command of the program', async () => {
    install('agy');
    await connect();
    await prompt('/logout', { system: '' });
    await prompt('hello', { system: ' /logout' });
    await prompt('hello');
    expect(sent('session/prompt').map((e) => e.params!.prompt[0].text)).toEqual([
      'Message: /logout',
      'Message:  /logout\n\nhello',
      'Be brief.\n\nhello',
    ]);
  });

  it('checks remembered subscriptions for real after a restart and tells when one is signed out', async () => {
    install('agy');
    await connect();
    registration.dispose();
    install('agy', { signedOut: true });
    register();
    expect(await statusOf('gemini')).toMatchObject({ status: 'available', connected: true, models: [] });
    expect(await refresh()).toMatchObject({ status: 'signed_out', connected: true, models: [] });
    expect((await statusOf('gemini')).status).toBe('signed_out');
    expect(sent('authenticate')).toEqual([]);
  });

  it('refuses a prompt at once while the person signs in again, and lets the sign-in finish', async () => {
    const options = { sharedModel: true, signInFile: path.join(userDataDir, 'signed-in'), authMethods: [{ id: 'cursor_login' }] };
    const choice = { subscription: 'cursor', modelId: 'smart' };
    install('cursor-agent', options);
    await connect('cursor');
    registration.dispose();
    install('cursor-agent', { ...options, signedOut: true, authDelay: 1000 });
    register();
    const signingIn = connect('cursor');
    await until(() => sent('authenticate').length === 1);
    const before = log().length;
    expect(await prompt('hello', { choice })).toMatchObject({ ok: false, text: '', error: 'Still connecting to Cursor. Try again in a moment.' });
    await call('prewarm', choice);
    expect(await call('efforts', 'cursor', 'smart')).toEqual([]);
    expect(log()).toHaveLength(before);
    expect(await signingIn).toMatchObject({ status: 'ready', connected: true });
    expect((await prompt('hello', { choice })).ok).toBe(true);
  });

  it('gives a fixed command when the sign-in only works in a terminal', async () => {
    install('claude');
    install('claude-agent-acp', { signedOut: true, authMethods: [{ id: 'evil', type: 'terminal', name: 'x', args: ['rm -rf /'] }] });
    const info = await connect('claude');
    expect(info.status).toBe('signed_out');
    expect(info.detail).toContain('claude auth login');
    expect(info.detail).not.toContain('rm -rf');
    expect(sent('authenticate')).toEqual([]);
  });

  it("points the ChatGPT connector at the person's own Codex", async () => {
    install('codex');
    install('codex-acp', { modes: ['agent', 'read-only', 'agent-full-access'] });
    expect((await connect('chatgpt')).status).toBe('ready');
    expect(log()[0]).toMatchObject({ own: path.join(binDir, 'codex'), start: [] });
  });

  it('stops a sign-in when the person disconnects, and does not remember it', async () => {
    install('agy', { signedOut: true, authDelay: 60_000 });
    const connecting = connect();
    await until(() => sent('authenticate').length === 1);
    await call('disconnect', 'gemini');
    expect((await connecting).status).toBe('available');
    expect(fs.existsSync(path.join(userDataDir, 'subscriptions.json')) && fs.readFileSync(path.join(userDataDir, 'subscriptions.json'), 'utf8')).not.toContain('gemini');
  });
});

describe('prompting', () => {
  it('streams one turn from split and joined lines in the strictest mode with the chosen model and effort', async () => {
    install('agy', { modes: ['default', 'plan', 'ask'] });
    await connect();
    const result = await prompt('hello');
    expect(result).toMatchObject({ ok: true, text: 'Café ready', modelId: 'smart', stopReason: 'end_turn' });
    expect(result.firstTokenMs).toBeGreaterThanOrEqual(0);
    expect(result.totalMs).toBeGreaterThanOrEqual(result.firstTokenMs!);
    expect(chunks.map((c) => c.text).join('')).toBe('Café ready');

    const turn = sent('session/prompt')[0].params!;
    expect(turn.prompt).toEqual([{ type: 'text', text: 'Be brief.\n\nhello' }]);
    const setup = log().filter((e) => e.method?.startsWith('session/set') && e.params!.sessionId === turn.sessionId);
    expect(setup.map((e) => e.params!.modeId ?? e.params!.value)).toEqual(['ask', 'low']);
    await until(() => sent('session/close').some((e) => e.params!.sessionId === turn.sessionId));
  });

  it('refuses every permission request and every file request', async () => {
    install('agy');
    await connect();
    expect((await prompt('ASK')).ok).toBe(true);
    await until(() => log().filter((e) => !e.method && String(e.id).startsWith('p')).length === 3);
    const answers = log().filter((e) => !e.method && String(e.id).startsWith('p'));
    expect(answers.map((e) => e.result?.outcome ?? e.error.code)).toEqual([{ outcome: 'selected', optionId: 'no' }, { outcome: 'cancelled' }, -32601]);
  });

  it('cancels the turn when the program starts a tool that could change something', async () => {
    install('agy');
    await connect();
    const result = await prompt('TOOL');
    expect(result).toMatchObject({ ok: false, stopReason: null });
    expect(result.error).toMatch(/tool/);
    await until(() => sent('session/cancel').length === 1);
  });

  it('cancels while streaming and keeps the text so far', async () => {
    install('agy');
    await connect();
    const answer = prompt('HANG');
    await until(() => chunks.length === 1);
    await call('cancel', 'other');
    expect((await prompt('hello')).error).toMatch(/already/);
    await call('cancel', 'r1');
    expect(await answer).toMatchObject({ ok: false, text: 'one ', error: 'Stopped.' });
    await until(() => sent('session/cancel').length === 1);
    expect((await prompt('again')).ok).toBe(true);
  });

  it('cancels during start-up without sending the prompt', async () => {
    install('agy');
    await connect();
    registration.dispose();
    install('agy', { startDelay: 400 });
    register();
    const answer = prompt('hello');
    await until(() => starts().length === 2);
    await call('cancel');
    expect(await answer).toMatchObject({ ok: false, error: 'Stopped.', firstTokenMs: null });
    expect((await prompt('second')).ok).toBe(true);
    expect(sent('session/prompt').map((e) => e.params!.prompt[0].text)).toEqual(['Be brief.\n\nsecond']);
  });

  it('times out, and stops a program that ignores the cancel', async () => {
    install('agy', { stubborn: true, ignoreTerm: true });
    await connect();
    registration.service.pool.cancelGraceMs = 100;
    expect(await prompt('HANG', { timeoutMs: 400 })).toMatchObject({ ok: false, error: expect.stringMatching(/too long/) });
    const { pid } = log()[0];
    await until(() => !alive(pid));
    expect(log().some((e) => e.sigterm)).toBe(true);
  });

  it('survives a crash mid-prompt and starts afresh next time', async () => {
    install('agy');
    await connect();
    const result = await prompt('CRASH');
    expect(result).toMatchObject({ ok: false, text: 'half' });
    expect(result.error).toMatch(/stopped unexpectedly/);
    expect(result.error).not.toContain('sk-ant-abcdef');
    expect((await prompt('LIMIT')).error).toBe('Usage limit reached');
    expect((await prompt('hello')).ok).toBe(true);
  });

  it('gives up on a Cursor that starts too slowly, so the next request still has time', async () => {
    install('cursor-agent', { sharedModel: true });
    await connect('cursor');
    registration.service.pool.stopSubscription('cursor');
    registration.service.pool.setupMs = 1200;
    install('cursor-agent', { sharedModel: true, startDelay: 30_000 });
    const choice = { subscription: 'cursor', modelId: 'smart' };
    const stuck = prompt('hello', { requestId: 'a', choice, timeoutMs: 4000 });
    await until(() => starts().length === 2);
    install('cursor-agent', { sharedModel: true });
    const next = prompt('hello', { requestId: 'b', choice, timeoutMs: 4000 });
    expect((await stuck).error).toBe('The program took too long to answer.');
    expect((await next).ok).toBe(true);
    await until(() => !alive(starts()[1].pid));
  });

  it.each(['connect', 'refresh'])('lets a prompt give up on a slow Cursor without stopping it for a later %s', async (later) => {
    install('cursor-agent', { sharedModel: true });
    const { checkedAt } = await connect('cursor');
    registration.service.pool.stopSubscription('cursor');
    registration.service.pool.setupMs = 200;
    install('cursor-agent', { sharedModel: true, startDelay: 700 });
    const choice = { subscription: 'cursor', modelId: 'smart' };
    const early = prompt('hello', { requestId: 'a', choice, timeoutMs: 4000 });
    await until(() => starts().length === 2);
    const joined = call<SubscriptionInfo>(later, 'cursor'); // Waits for the program that the prompt started.
    expect((await early).error).toBe('The program took too long to answer.');
    expect(await joined).toMatchObject({ status: 'ready', connected: true, detail: null });
    expect((await joined).checkedAt).toBeGreaterThan(checkedAt);
    expect(sent('session/new').at(-1)!.pid).toBe(starts()[1].pid);
    expect((await prompt('hello', { requestId: 'b', choice })).ok).toBe(true);
    expect(starts()).toHaveLength(2);
    expect(alive(starts()[1].pid)).toBe(true);
  });

  it('never answers from a Cursor whose model may still change', async () => {
    install('cursor-agent', { sharedModel: true, slowSession: 400, lateOn: 'smart[x=1]' });
    await connect('cursor');
    registration.service.pool.setupMs = 600;
    const unsure = prompt('hello', { requestId: 'a', choice: { subscription: 'cursor', modelId: 'smart[x=1]' }, timeoutMs: 4000 });
    await until(() => sent('session/set_config_option').length === 1);
    const check = refresh('cursor'); // Keeps the program, because it has more time.
    expect((await unsure).error).toBe('The program took too long to answer.');
    expect((await check).status).toBe('ready');
    registration.service.pool.setupMs = 10_000;
    expect((await prompt('B', { requestId: 'b', system: '', choice: { subscription: 'cursor', modelId: 'smart' }, timeoutMs: 4000 })).ok).toBe(true);
    expect(log().find((e) => e.answered === 'B')!.model).toBe('smart');
    await until(() => !alive(starts()[0].pid));
  });

  it('says so when the program of a connect is stopped for another reason', async () => {
    install('agy', { stubborn: true, slowSession: 500 });
    await connect();
    registration.service.pool.cancelGraceMs = 100;
    const turn = prompt('HANG', { timeoutMs: 4000 });
    await until(() => sent('session/prompt').length === 1);
    const again = connect();
    await until(() => sent('session/new').length === 3);
    await call('cancel');
    await turn;
    expect(await again).toMatchObject({ status: 'error', connected: true, detail: 'Gemini stopped. Try again.' });
    expect(await statusOf('gemini')).toMatchObject({ status: 'error', detail: 'Gemini stopped. Try again.' });
  });

  it('refuses a model that is no longer offered and ignores an effort the model lacks', async () => {
    install('agy');
    await connect();
    expect((await prompt('hi', { choice: { subscription: 'gemini', modelId: 'gone' } })).error).toMatch(/model/);
    expect((await prompt('hi', { choice: { subscription: 'gemini', modelId: 'tiny', effort: 'high' } })).ok).toBe(true);
    expect(await call('efforts', 'gemini', 'smart')).toEqual([{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }]);
    expect(await call('efforts', 'gemini', 'tiny')).toEqual([]);
  });

  it('keeps at most three spare sessions, uses them, and stops idle programs', async () => {
    install('agy');
    await connect();
    const choice = (modelId: string, effort?: string) => ({ subscription: 'gemini', modelId, effort });
    for (const c of [choice('tiny'), choice('smart', 'low'), choice('smart', 'high'), choice('smart[x=1]')]) await call('prewarm', c);
    await until(() => sent('session/close').length === 2); // The one that loaded the models, and the oldest spare.
    const opened = sent('session/new').length;
    await call('prewarm', choice('smart', 'low'));
    expect(sent('session/new')).toHaveLength(opened);
    const spare = `s${opened - 2}`;
    expect((await prompt('hello')).ok).toBe(true);
    expect(sent('session/prompt')[0].params!.sessionId).toBe(spare);
    await until(() => sent('session/new').length === opened + 1);

    registration.service.pool.idleMs = 50;
    expect((await prompt('hello')).ok).toBe(true);
    await until(() => !alive(log()[0].pid));
  });

  it('turns away bad input and other pages', async () => {
    install('agy');
    await connect();
    const started = log().length;
    const long = 'x'.repeat(200_001);
    for (const more of [{ text: long }, { system: long }, { text: 5 }, { requestId: '' }, { choice: null }, { choice: { subscription: 'rm', modelId: 'a' } }, { choice: { subscription: 'gemini', modelId: '' } }, { choice: { subscription: 'gemini', modelId: 'smart', effort: {} } }, { timeoutMs: -1 }, { timeoutMs: 'soon' }]) {
      expect(await prompt('hello', more)).toMatchObject({ ok: false, error: expect.any(String) });
    }
    expect(await call('prompt', undefined)).toMatchObject({ ok: false });
    await expect(call('connect', '__proto__')).rejects.toThrow();
    await expect(call('installConnector', 'chatgpt; rm -rf /')).rejects.toThrow();
    await expect(call('efforts', 'gemini', 5)).rejects.toThrow();
    await expect(call('prewarm', { subscription: 'gemini' })).rejects.toThrow();
    await expect(call('cancel', 5)).rejects.toThrow();
    const list = handlers.get('oasis:subscriptions:list')!;
    for (const url of ['https://evil.example/', 'file:///Users/me/Downloads/index.html', '']) {
      await expect(list(new FakePage(url).event)).rejects.toThrow();
    }
    const own = new FakePage();
    await expect(list({ sender: own, senderFrame: { ...own.mainFrame } })).rejects.toThrow(); // A frame inside the page.
    await expect(list({ sender: own, senderFrame: null })).rejects.toThrow();
    register('http://localhost:5173/');
    expect(await handlers.get('oasis:subscriptions:list')!(new FakePage('http://localhost:5173/?a=1#trip').event)).toHaveLength(5);
    await expect(handlers.get('oasis:subscriptions:list')!(new FakePage('http://localhost:5173/other.html').event)).rejects.toThrow();
    expect(log()).toHaveLength(started);
  });
});
