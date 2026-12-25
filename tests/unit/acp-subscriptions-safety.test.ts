import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SubscriptionInfo, SubscriptionsBridge } from '@oasis/shared';
import { defaultCliCommandRunner } from '../../apps/desktop-electron/src/ai/providerDrivers';
import { readLoginShellPath } from '../../apps/desktop-electron/src/subscriptions/programs';
import {
  alive, binDir, call, chunks, connect, install, installNpm, log, page, pids, prompt, refresh, register, registration, root, script, sent, starts, statusOf, until, userDataDir, useSubscriptions,
} from '../fixtures/subscriptionsHarness';

const electron = vi.hoisted(() => ({ bridge: null as unknown, invoke: vi.fn(async () => 'done') }));
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (_name: string, bridge: unknown) => (electron.bridge = bridge) },
  ipcRenderer: { invoke: electron.invoke, on: vi.fn(), removeListener: vi.fn() },
}));

useSubscriptions();
afterEach(() => vi.unstubAllEnvs());
afterEach(() => vi.unstubAllGlobals());

const npmCalls = () => log().filter((e) => e.npm);
const connectorDir = () => path.join(userDataDir, 'acp-connectors');
const cursor = (modelId: string, effort?: string) => ({ subscription: 'cursor', modelId, effort });

describe('what a program gets to see', () => {
  it('never hands on keys or tokens from the environment, to any program', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-made-up');
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-made-up');
    vi.stubEnv('CURSOR_API_KEY', 'made-up');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'made-up');
    vi.stubEnv('npm_config__authToken', 'made-up');
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv('https_proxy', 'http://proxy.test:1');
    vi.stubEnv('LC_ALL', 'C');
    const kept = ['HOME', 'PATH', 'https_proxy', 'LC_ALL'];
    const allowed = /^(HOME|USER|LOGNAME|SHELL|PATH|TMPDIR|LANG|LC_\w+|TERM|__CF_USER_TEXT_ENCODING|NODE_EXTRA_CA_CERTS|(https?|all|no)_proxy|(HTTPS?|ALL|NO)_PROXY|PWD|OLDPWD|SHLVL|_|FAKE_ACP|CODEX_PATH|CODEX_CONFIG)$/;
    const check = (names: string[]) => {
      expect(names).toEqual(expect.arrayContaining(kept));
      expect(names.filter((n) => !allowed.test(n))).toEqual([]);
    };

    install('codex');
    installNpm();
    await call('installConnector', 'chatgpt');
    check(npmCalls()[0].env.trim().split(' '));
    install('codex-acp');
    fs.rmSync(connectorDir(), { recursive: true });
    await connect('chatgpt');
    check(starts()[0].env);

    const names = (text: string) => text.trim().split('\n').map((l) => l.split('=')[0]);
    check(names((await defaultCliCommandRunner('/usr/bin/env', [])).stdout));
    const seen = path.join(root, 'shell-env');
    await readLoginShellPath(script('sh-env', `/usr/bin/env > '${seen}'; eval "$2"`));
    check(names(fs.readFileSync(seen, 'utf8')));
  });

  it('gives every session a private empty folder and removes it afterwards', async () => {
    install('agy');
    await connect();
    await call('prewarm', { subscription: 'gemini', modelId: 'smart', effort: 'low' });
    const folders = () => sent('session/new').map((e) => e.params!.cwd as string);
    const [first, spare] = folders();
    expect(first).not.toBe(spare);
    expect(fs.existsSync(first)).toBe(false);
    expect(fs.statSync(spare).mode & 0o777).toBe(0o700);
    expect(fs.readdirSync(spare)).toEqual([]);
    expect(fs.readdirSync(starts()[0].cwd)).toEqual([]);
    fs.writeFileSync(path.join(spare, 'left-behind'), 'x');
    expect((await prompt('hello')).ok).toBe(true);
    await until(() => !fs.existsSync(spare));
    expect((await prompt('LIMIT')).ok).toBe(false);
    await until(() => sent('session/new').length === 4 && folders().filter((f) => fs.existsSync(f)).length === 1);
    await call('disconnect', 'gemini');
    expect(folders().concat(starts()[0].cwd).filter((f) => fs.existsSync(f))).toEqual([]);
  });
});

describe('who gets an answer', () => {
  it('stops the prompts of a page that is left, reloaded or closed, and sends the next page nothing', async () => {
    install('agy');
    await connect();
    for (const [event, details] of [['did-start-navigation', { isMainFrame: true, isSameDocument: false }], ['render-process-gone', {}], ['destroyed', undefined]] as const) {
      chunks.length = 0;
      const answer = prompt('HANG');
      await until(() => chunks.length === 1);
      page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true });
      page.emit('did-start-navigation', { isMainFrame: false, isSameDocument: false });
      page.emit(event, details);
      expect(await answer).toMatchObject({ ok: false, error: 'Stopped.' });
      expect(chunks).toEqual([{ requestId: 'r1', text: 'one ' }]);
    }
    await until(() => sent('session/cancel').length === 3);
    expect(page.eventNames()).toEqual([]);
  });

  it('only connects or downloads from a click', async () => {
    await import('../../apps/desktop-electron/src/preload');
    const { subscriptions } = electron.bridge as { subscriptions: SubscriptionsBridge };
    vi.stubGlobal('navigator', { userActivation: { isActive: false } });
    await expect(subscriptions.connect('gemini')).rejects.toThrow(/click/);
    await expect(subscriptions.installConnector('chatgpt')).rejects.toThrow(/click/);
    expect(electron.invoke).not.toHaveBeenCalled();
    await subscriptions.refresh('gemini');
    vi.stubGlobal('navigator', { userActivation: { isActive: true } });
    await subscriptions.connect('gemini');
    await subscriptions.installConnector('chatgpt');
    expect(electron.invoke.mock.calls).toEqual([['oasis:subscriptions:refresh', 'gemini'], ['oasis:subscriptions:connect', 'gemini'], ['oasis:subscriptions:installConnector', 'chatgpt']]);
  });

  it('stops a program that mixes up its sessions', async () => {
    install('agy', { sameId: true });
    await connect();
    const first = prompt('HANG');
    await until(() => chunks.length === 1);
    expect(await prompt('hello', { requestId: 'r2' })).toMatchObject({ ok: false, text: '' });
    expect(await first).toMatchObject({ ok: false, text: 'one ' });
    await until(() => !alive(starts()[0].pid));
  });

  it('withstands odd ids, oversized lines, long answers and floods of tiny pieces', async () => {
    install('agy');
    await connect();
    expect(await prompt('BADID')).toMatchObject({ ok: true, text: 'Café ready' });
    expect(log().filter((e) => !e.method && typeof e.id === 'object')).toEqual([]);
    expect((await prompt('LONG')).error).toMatch(/too long an answer/);
    chunks.length = 0;
    const flood = await prompt('FLOOD');
    expect(flood).toMatchObject({ ok: true, text: `${'x'.repeat(20_000)}Café ready` });
    expect(chunks.map((c) => c.text).join('')).toBe(flood.text);
    expect(chunks.length).toBeLessThan(100);
    expect((await prompt('HUGE')).error).toMatch(/more than Oasis can read/);
  });
});

describe('one slow or busy provider', () => {
  it('never holds up the list or another provider', async () => {
    install('agy');
    install('grok', { authMethods: [] });
    await connect();
    await connect('grok');
    registration.dispose();
    install('agy', { startDelay: 1500 });
    register();
    await refresh('cursor'); // By now it knows where to look.
    const before = starts().length;
    const slow = refresh();
    const at = Date.now();
    const known = await call<SubscriptionInfo[]>('list');
    expect(known.find((s) => s.id === 'gemini')).toMatchObject({ connected: true, status: 'available', models: [] });
    expect(known.find((s) => s.id === 'cursor')).toMatchObject({ connected: false, status: 'not_installed' });
    expect(Date.now() - at).toBeLessThan(200);
    expect(await refresh('grok')).toMatchObject({ status: 'ready', connected: true });
    expect(await refresh('cursor')).toMatchObject({ status: 'not_installed', connected: false });
    expect(Date.now() - at).toBeLessThan(1400);
    expect((await slow).status).toBe('ready');
    expect((await statusOf('gemini')).models).toHaveLength(3);
    expect(starts()).toHaveLength(before + 2);
  });

  it('gives the whole sign-in one time limit', async () => {
    install('grok', { signedOut: true, authDelay: 1500, neverSignsIn: true, authMethods: [{ id: 'cached_token' }, { id: 'grok.com' }] });
    registration.service.pool.signInMs = 2400;
    const at = Date.now();
    expect(await connect('grok')).toMatchObject({ status: 'signed_out', connected: false });
    expect(Date.now() - at).toBeLessThan(2900); // Two separate limits would take 3000.
    expect(sent('authenticate').map((e) => e.params!.methodId)).toEqual(['cached_token', 'grok.com']);
  });

  it('gives all of connecting one time limit, also when a program starts slowly or opens its session slowly', async () => {
    install('grok', { startDelay: 5000 });
    install('agy', { signedOut: true, slowSession: 5000 });
    install('cursor-agent', { signedOut: true, sharedModel: true, signInFile: path.join(root, 'signed-in'), lateStartDelay: 5000, authMethods: [{ id: 'cursor_login' }] });
    registration.service.pool.signInMs = 1500;
    const at = Date.now();
    expect(await Promise.all([connect('grok'), connect('cursor'), connect()])).toMatchObject([
      { status: 'error', connected: false, detail: expect.stringContaining('too long') },
      { status: 'signed_out', connected: false, detail: expect.stringContaining('too long') },
      { status: 'signed_out', connected: false, detail: expect.stringContaining('too long') },
    ]);
    expect(Date.now() - at).toBeLessThan(3000);
    expect(sent('authenticate')).toHaveLength(2);
    await until(() => !pids().some(alive));
  });

  it('answers the list before it knows where programs are, and claims nothing it does not know', async () => {
    install('agy');
    await connect();
    registration.dispose();
    let found!: (dirs: string[]) => void;
    const lookup = new Promise<string[]>((resolve) => (found = resolve));
    register(undefined, () => lookup);
    const early = await Promise.race([call<SubscriptionInfo[]>('list'), new Promise<never[]>((r) => setTimeout(r, 200, []))]);
    expect(early.map((s) => [s.id, s.status, s.connected, s.checkedAt])).toEqual(
      ['claude', 'chatgpt', 'gemini', 'grok', 'cursor'].map((id) => [id, 'available', id === 'gemini', 0]),
    );
    expect(early[1].detail).toBe('Looking for Codex on this computer.');
    const rows = Promise.all([refresh(), refresh('cursor')]);
    found([binDir, '/usr/bin', '/bin']);
    expect(await rows).toMatchObject([{ status: 'ready', connected: true }, { status: 'not_installed', connected: false }]);
    expect((await statusOf('grok')).status).toBe('not_installed');
    expect((await statusOf('gemini')).checkedAt).toBeGreaterThan(0);
  });

  it('never lets an old check undo a connection made after it', async () => {
    install('agy');
    await connect();
    registration.dispose();
    install('agy', { signedOut: true, slowRefusal: 600 });
    register();
    const old = refresh();
    await until(() => starts().length === 2 && sent('session/new').at(-1)!.pid === starts()[1].pid);
    expect((await connect()).status).toBe('ready');
    expect((await old).status).toBe('ready');
    await new Promise((r) => setTimeout(r, 700)); // The old refusal has arrived by now.
    expect((await statusOf('gemini')).status).toBe('ready');
    expect(alive(starts()[1].pid)).toBe(true);
    expect((await prompt('hello')).ok).toBe(true);
  });

  it('tells when a prompt finds the sign-in gone, unless the person has connected since', async () => {
    install('agy');
    await connect();
    const late = prompt('EXPIRED');
    await until(() => sent('session/prompt').length === 1);
    expect((await connect()).status).toBe('ready');
    expect((await late).error).toBe('Sign in to Gemini again.');
    expect((await statusOf('gemini')).status).toBe('ready');
    expect(alive(starts()[0].pid)).toBe(true);
    expect((await prompt('EXPIRED')).error).toBe('Sign in to Gemini again.');
    expect(await statusOf('gemini')).toMatchObject({ status: 'signed_out', connected: true });
    await until(() => !alive(starts()[0].pid));
  });

  it('starts over when the person disconnects and connects again', async () => {
    install('agy', { startDelay: 300 });
    const first = connect();
    await until(() => starts().length === 1);
    const gone = call('disconnect', 'gemini');
    expect(await connect()).toMatchObject({ status: 'ready', connected: true });
    await Promise.all([first, gone]);
    expect(await statusOf('gemini')).toMatchObject({ status: 'ready', connected: true });
    expect(starts()).toHaveLength(2);
  });

  it('skips cancelled Cursor requests when their turn comes', async () => {
    install('cursor-agent', { sharedModel: true });
    await connect('cursor');
    const first = prompt('HANG', { requestId: 'a', choice: cursor('smart') });
    await until(() => chunks.length === 1);
    const waiting = ['b', 'c'].map((requestId) => prompt('hello', { requestId, choice: cursor('tiny') }));
    const last = prompt('last', { requestId: 'd', system: '', choice: cursor('smart', 'low') });
    await call('cancel', 'b');
    await call('cancel', 'c');
    expect(await Promise.all(waiting)).toMatchObject([{ error: 'Stopped.' }, { error: 'Stopped.' }]);
    await call('cancel', 'a');
    await first;
    expect((await last).ok).toBe(true);
    const before = log().slice(0, log().findIndex((e) => e.params?.prompt?.[0].text === 'last'));
    expect(before.filter((e) => e.method === 'session/new')).toHaveLength(3); // To connect, and for the two that were answered.
    expect(sent('session/set_config_option').map((e) => e.params!.value)).not.toContain('tiny');
  });

  it('stops Cursor when it gets stuck, so the next request still has time', async () => {
    install('cursor-agent', { sharedModel: true, stuckOn: 'smart[x=1]' });
    await connect('cursor');
    registration.service.pool.setupMs = 300;
    const stuck = prompt('hello', { requestId: 'a', choice: cursor('smart[x=1]') });
    const next = prompt('hello', { requestId: 'b', choice: cursor('smart'), timeoutMs: 3000 });
    await until(() => sent('session/set_config_option').length === 1);
    await call('cancel', 'a');
    expect((await stuck).error).toBe('Stopped.');
    expect((await next).ok).toBe(true);
    expect(starts()).toHaveLength(2);
    await until(() => !alive(starts()[0].pid));
  });

  it("lets one Cursor request at a time choose the model, and keeps its settings apart from the person's own", async () => {
    install('cursor-agent', { sharedModel: true });
    await connect('cursor');
    expect(path.dirname(path.dirname(starts()[0].settings))).toBe(path.join(userDataDir, 'acp-workspace'));
    expect(fs.statSync(starts()[0].settings).mode & 0o777).toBe(0o700);
    await call('prewarm', cursor('smart', 'low'));
    const answers = await Promise.all([
      prompt('A', { requestId: 'a', system: '', choice: cursor('smart', 'low') }),
      prompt('B', { requestId: 'b', system: '', choice: cursor('tiny') }),
      call('efforts', 'cursor', 'smart[x=1]'),
      prompt('C', { requestId: 'c', system: '', choice: cursor('smart', 'high') }),
      call('prewarm', cursor('smart', 'high')),
      prompt('D', { requestId: 'd', system: '', choice: cursor('smart', 'low') }),
    ]);
    expect(answers.filter((a) => a && typeof a === 'object' && 'ok' in a).map((a) => (a as { ok: boolean }).ok)).toEqual([true, true, true, true]);
    const used = Object.fromEntries(log().filter((e) => e.answered).map((e) => [e.answered, [e.model, e.effort]]));
    expect(used).toMatchObject({ A: ['smart', 'low'], C: ['smart', 'high'], D: ['smart', 'low'] });
    expect(used.B[0]).toBe('tiny');
  });

  it('lets a waiting Cursor request be cancelled, while other providers answer side by side', async () => {
    install('cursor-agent', { sharedModel: true });
    install('agy');
    await connect('cursor');
    await connect();
    const first = prompt('HANG', { requestId: 'a', choice: cursor('smart') });
    await until(() => chunks.length === 1);
    const second = prompt('hello', { requestId: 'b', choice: cursor('tiny') });
    await call('cancel', 'b');
    expect(await second).toMatchObject({ ok: false, error: 'Stopped.' });
    const third = prompt('third', { requestId: 'c', system: '', choice: cursor('smart') });
    const hanging = prompt('HANG', { requestId: 'd' });
    expect((await prompt('hello', { requestId: 'e' })).ok).toBe(true);
    expect(log().some((e) => e.answered === 'third')).toBe(false);
    await call('cancel', 'a');
    await first;
    expect((await third).ok).toBe(true);
    await call('cancel', 'd');
    await hanging;
  });

  it("signs in to Cursor in the person's own folders, and opens sessions only in Oasis's", async () => {
    install('cursor-agent', { signedOut: true, sharedModel: true, signInFile: path.join(root, 'signed-in'), authMethods: [{ id: 'cursor_login' }] });
    expect((await connect('cursor')).status).toBe('ready');
    const own = starts().filter((e) => !e.settings).map((e) => e.pid);
    expect(own).toHaveLength(1);
    expect(sent('authenticate').map((e) => e.pid)).toEqual(own);
    expect(sent('session/new').some((e) => own.includes(e.pid))).toBe(false);
    await until(() => !alive(own[0]));
  });
});

describe('downloading a connector', () => {
  it('fetches only the two known connectors, at fixed versions, from npm into its own folder', async () => {
    install('codex');
    install('agy');
    installNpm();
    expect(await call('installConnector', 'gemini')).toMatchObject({ status: 'available' });
    expect(await call('installConnector', 'claude')).toMatchObject({ status: 'not_installed' });
    expect(npmCalls()).toEqual([]);
    const both = await Promise.all([call('installConnector', 'chatgpt'), call('installConnector', 'chatgpt')]);
    expect(both).toMatchObject([{ status: 'available' }, { status: 'available' }]);
    const staging = path.join(connectorDir(), 'staging');
    expect(npmCalls().map((e) => e.npm)).toEqual([
      `install --prefix ${staging} --registry https://registry.npmjs.org --cache ${connectorDir()}/npm-cache --userconfig ${staging}/npmrc --globalconfig ${staging}/npmrc-global --ignore-scripts --no-audit --no-fund @agentclientprotocol/codex-acp@1.11.0`,
    ]);
    expect(fs.existsSync(path.join(connectorDir(), 'chatgpt/node_modules/.bin/codex-acp'))).toBe(true);
    expect(fs.existsSync(staging)).toBe(false);
  });

  it('never runs a connector that is unfinished, failed or not the expected one', async () => {
    install('codex');
    for (const npm of [{ after: 'exit 1' }, { version: '1.11.1' }, { before: 'exit 0' }]) {
      installNpm(npm);
      expect(await call('installConnector', 'chatgpt')).toMatchObject({ status: 'needs_connector', detail: expect.stringContaining("didn't finish") });
      expect((await statusOf('chatgpt')).status).toBe('needs_connector');
    }
    const done = path.join(root, 'go-on');
    installNpm({ after: `while [ ! -e '${done}' ]; do sleep 0.05; done` });
    const installing = call('installConnector', 'chatgpt');
    await until(() => fs.existsSync(path.join(connectorDir(), 'staging/node_modules/.bin/codex-acp')));
    expect((await statusOf('chatgpt')).status).toBe('needs_connector');
    fs.writeFileSync(done, '');
    expect(await installing).toMatchObject({ status: 'available' });
  });

  it('leaves nothing running or waiting when Oasis quits', async () => {
    install('codex');
    installNpm({ before: 'sleep 60' });
    const installs = Promise.allSettled([call('installConnector', 'chatgpt'), call('installConnector', 'chatgpt')]);
    const shellPid = path.join(root, 'shell-pid');
    const shell = readLoginShellPath(script('sh-slow', `echo $$ > '${shellPid}'; sleep 60`), 60_000);
    await until(() => npmCalls().length === 1 && fs.existsSync(shellPid) && fs.readFileSync(shellPid, 'utf8') !== '');
    registration.dispose();
    await until(() => !pids().concat(Number(fs.readFileSync(shellPid, 'utf8'))).some(alive));
    expect(await shell).toBe('');
    expect((await installs)[1]).toMatchObject({ status: 'rejected' });
    expect(npmCalls()).toHaveLength(1);
    await expect(connect('chatgpt')).rejects.toThrow();
  });
});

describe('the login shell', () => {
  it('gives its PATH, is given up on when stuck, and never stays behind', async () => {
    expect(await readLoginShellPath(script('sh-ok', 'echo hello; PATH="/from/shell:/bin"; eval "$2"'))).toBe('/from/shell:/bin');
    expect(await readLoginShellPath(script('sh-stuck', 'sleep 30'), 200)).toBe('');
    expect(await readLoginShellPath('/no/such/shell')).toBe('');
    const pidFile = path.join(binDir, 'pid');
    await readLoginShellPath(script('sh-lingers', `echo $$ > '${pidFile}'; eval "$2"; sleep 30`));
    await until(() => !alive(Number(fs.readFileSync(pidFile, 'utf8'))));
  });
});
