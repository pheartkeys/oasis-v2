import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SubscriptionId, SubscriptionInfo, SubscriptionPromptResult } from '@oasis/shared';
import type { CliCommandRunner } from '../../apps/desktop-electron/src/ai/providerDrivers';
import { readLoginShellPath } from '../../apps/desktop-electron/src/subscriptions/programs';
import { registerSubscriptionsIpcHandlers } from '../../apps/desktop-electron/src/subscriptions/subscriptionsIpcHandlers';

const FAKE_AGENT = fileURLToPath(new URL('../fixtures/fake-acp-agent.mjs', import.meta.url));

type Entry = { pid: number; method?: string; params?: Record<string, any>; [key: string]: any };
type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;

let root: string;
let binDir: string;
let userDataDir: string;
let logFile: string;
let chunks: Array<{ requestId: string; text: string }>;
let npmCalls: Array<{ command: string; args: string[] }>;
let handlers: Map<string, Handler>;
let registration: ReturnType<typeof registerSubscriptionsIpcHandlers>;

const page = (url = 'file:///Applications/Oasis%202.app/dist/index.html#trip') => ({
  senderFrame: { url },
  sender: { isDestroyed: () => false, send: (_channel: string, payload: { requestId: string; text: string }) => chunks.push(payload) },
});
const call = <T>(name: string, ...args: unknown[]) => handlers.get(`oasis:subscriptions:${name}`)!(page(), ...args) as Promise<T>;
const connect = (id: SubscriptionId = 'gemini') => call<SubscriptionInfo>('connect', id);
const prompt = (text: string, more: Record<string, unknown> = {}) =>
  call<SubscriptionPromptResult>('prompt', { requestId: 'r1', choice: { subscription: 'gemini', modelId: 'smart', effort: 'low' }, system: 'Be brief.', text, ...more });
const log = (): Entry[] => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const sent = (method: string) => log().filter((e) => e.method === method);
const statusOf = async (id: SubscriptionId) => (await call<SubscriptionInfo[]>('list')).find((s) => s.id === id)!;

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until(check: () => boolean, ms = 4000): Promise<void> {
  const limit = Date.now() + ms;
  while (!check()) {
    if (Date.now() > limit) throw new Error(`Timed out waiting for ${check}`);
    await new Promise((r) => setTimeout(r, 15));
  }
}

function script(name: string, body: string, dir = binDir): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
}

/** Puts a fake provider program on the search path. */
function install(name: string, opts: Record<string, unknown> = {}): void {
  script(name, `FAKE_ACP='${JSON.stringify({ log: logFile, ...opts })}' exec '${process.execPath}' '${FAKE_AGENT}' "$@"`);
}

function register(runner?: CliCommandRunner): void {
  handlers = new Map();
  registration = registerSubscriptionsIpcHandlers({
    ipcMain: { handle: (channel: string, fn: Handler) => handlers.set(channel, fn) } as never,
    userDataDir,
    page: '/Applications/Oasis 2.app/dist/index.html',
    searchDirs: async () => [binDir, '/usr/bin', '/bin'],
    runner,
  });
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-acp-'));
  binDir = path.join(root, 'bin');
  userDataDir = path.join(root, 'data');
  logFile = path.join(root, 'log.jsonl');
  chunks = [];
  npmCalls = [];
  fs.mkdirSync(binDir);
  register();
});

afterEach(async () => {
  registration.dispose();
  const pids = [...new Set(log().flatMap((e) => [e.pid, e.helper]).filter(Boolean))];
  await until(() => !pids.some(alive));
  fs.rmSync(root, { recursive: true, force: true });
});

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
    expect(info).toMatchObject({ status: 'ready', defaultModelId: 'smart', detail: null });
    expect(twin).toEqual(info);
    expect(info.models).toEqual([
      { id: 'tiny', name: 'Tiny', description: 'Quick' },
      { id: 'smart', name: 'Smart' },
      { id: 'smart[x=1]', name: 'Smart X' },
    ]);
    expect(sent('authenticate').map((e) => e.params)).toEqual([{ methodId: 'oauth-personal' }]);
    expect(sent('initialize')).toHaveLength(1);

    const start = log()[0];
    expect(start.start).toEqual(['acp']);
    expect(fs.realpathSync(start.cwd)).toBe(fs.realpathSync(path.join(userDataDir, 'acp-workspace')));
    expect(fs.statSync(start.cwd).mode & 0o777).toBe(0o700);
    expect(start.env).not.toContain('CLAUDECODE');
    expect(start.env).not.toContain('GEMINI_HOME');
    expect(JSON.parse(fs.readFileSync(path.join(userDataDir, 'subscriptions.json'), 'utf8'))).toEqual({ connected: ['gemini'] });

    const opened = sent('session/new').length;
    expect((await statusOf('gemini')).models).toHaveLength(3);
    expect(sent('session/new')).toHaveLength(opened);
    await call('list', true);
    expect(sent('session/new').length).toBeGreaterThan(opened);

    expect((await call<SubscriptionInfo>('disconnect', 'gemini')).status).toBe('available');
    await until(() => !log().flatMap((e) => [e.pid, e.helper]).filter(Boolean).some(alive));
    expect(sent('logout')).toEqual([]);
    expect((await prompt('hello')).error).toMatch(/Connect Gemini/);
  });

  it("keeps Cursor's settings apart from the person's own, and always answers with the chosen model", async () => {
    install('cursor-agent', { sharedModel: true });
    await connect('cursor');
    expect(log()[0].settings).toBe(path.join(userDataDir, 'acp-settings', 'cursor'));
    expect(fs.statSync(log()[0].settings).mode & 0o777).toBe(0o700);
    const smart = { subscription: 'cursor', modelId: 'smart' };
    await call('prewarm', smart);
    await call('prewarm', { ...smart, modelId: 'tiny' });
    expect((await prompt('hello', { choice: smart })).ok).toBe(true);
    expect(log().map((e) => e.answeredBy).filter(Boolean)).toEqual(['smart']);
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
    expect(await prompt('WARN FAILED', { choice })).toMatchObject({ ok: false, error: 'ChatGPT says: Warning: too many skills.' });
    expect(chunks.map((c) => c.text).join('')).toBe('Café ready');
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
    expect(await statusOf('gemini')).toMatchObject({ status: 'signed_out', models: [] });
    expect(sent('authenticate')).toEqual([]);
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

  it('installs only the two known connectors, at fixed versions', async () => {
    install('codex');
    install('npm');
    install('agy');
    register(async (command, args) => {
      npmCalls.push({ command, args });
      script('codex-acp', 'exit 0', path.join(userDataDir, 'acp-connectors', 'node_modules', '.bin'));
      return { ok: true, exitCode: 0, stdout: '', stderr: '' };
    });
    expect((await call<SubscriptionInfo>('installConnector', 'gemini')).status).toBe('available');
    expect((await call<SubscriptionInfo>('installConnector', 'claude')).status).toBe('not_installed');
    expect(npmCalls).toEqual([]);
    const both = await Promise.all([call<SubscriptionInfo>('installConnector', 'chatgpt'), call<SubscriptionInfo>('installConnector', 'chatgpt')]);
    expect(both.map((s) => s.status)).toEqual(['available', 'available']);
    expect(npmCalls).toEqual([{
      command: path.join(binDir, 'npm'),
      args: ['install', '--prefix', path.join(userDataDir, 'acp-connectors'), '--ignore-scripts', '--no-audit', '--no-fund', '@agentclientprotocol/codex-acp@1.11.0'],
    }]);
  });

  it('says so when the connector download fails', async () => {
    install('codex');
    install('npm');
    register(async () => ({ ok: false, exitCode: 1, stdout: '', stderr: 'npm ERR! network' }));
    expect(await call('installConnector', 'chatgpt')).toMatchObject({ status: 'needs_connector', detail: expect.stringContaining("didn't finish") });
  });

  it('reads PATH from the login shell and gives up on a stuck one', async () => {
    expect(await readLoginShellPath(script('sh-ok', 'echo hello; PATH="/from/shell:/bin"; eval "$2"'))).toBe('/from/shell:/bin');
    expect(await readLoginShellPath(script('sh-stuck', 'sleep 30'), 200)).toBe('');
    expect(await readLoginShellPath('/no/such/shell')).toBe('');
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
    expect(chunks).toEqual([{ requestId: 'r1', text: 'Caf' }, { requestId: 'r1', text: 'é ready' }]);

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
    await until(() => log().filter((e) => e.start).length === 2);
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
    for (const url of ['https://evil.example/', 'file:///Users/me/Downloads/index.html', '']) {
      await expect(handlers.get('oasis:subscriptions:list')!(page(url))).rejects.toThrow();
    }
    expect(log()).toHaveLength(started);
  });
});
