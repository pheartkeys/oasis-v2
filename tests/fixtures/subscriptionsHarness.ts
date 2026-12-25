import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, vi } from 'vitest';
import type { SubscriptionId, SubscriptionInfo, SubscriptionPromptResult } from '@oasis/shared';
import { registerSubscriptionsIpcHandlers } from '../../apps/desktop-electron/src/subscriptions/subscriptionsIpcHandlers';

const FAKE_AGENT = fileURLToPath(new URL('./fake-acp-agent.mjs', import.meta.url));
const APP_FILE = '/Applications/Oasis 2.app/dist/index.html';
export const APP_URL = 'file:///Applications/Oasis%202.app/dist/index.html#trip';

export type Entry = { pid: number; method?: string; params?: Record<string, any>; [key: string]: any };
type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;

export let root: string;
export let binDir: string;
export let userDataDir: string;
export let chunks: Array<{ requestId: string; text: string }>;
export let handlers: Map<string, Handler>;
export let registration: ReturnType<typeof registerSubscriptionsIpcHandlers>;
export let page: FakePage;
let logFile: string;

/** The window's web contents. Only its main frame can be sent to, as in the app. */
export class FakePage extends EventEmitter {
  mainFrame;
  constructor(url = APP_URL) {
    super();
    this.mainFrame = { url, isDestroyed: () => false, send: (_channel: string, payload: { requestId: string; text: string }) => chunks.push(payload) };
  }
  get event() {
    return { sender: this, senderFrame: this.mainFrame };
  }
}

export const call = <T>(name: string, ...args: unknown[]) => handlers.get(`oasis:subscriptions:${name}`)!(page.event, ...args) as Promise<T>;
export const connect = (id: SubscriptionId = 'gemini') => call<SubscriptionInfo>('connect', id);
export const refresh = (id: SubscriptionId = 'gemini') => call<SubscriptionInfo>('refresh', id);
export const prompt = (text: string, more: Record<string, unknown> = {}) =>
  call<SubscriptionPromptResult>('prompt', { requestId: 'r1', choice: { subscription: 'gemini', modelId: 'smart', effort: 'low' }, system: 'Be brief.', text, ...more });
export const log = (): Entry[] => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
export const sent = (method: string) => log().filter((e) => e.method === method);
export const starts = () => log().filter((e) => e.start);
export const pids = () => [...new Set(log().flatMap((e) => [e.pid, e.helper]).filter(Boolean))] as number[];
export const statusOf = async (id: SubscriptionId) => (await call<SubscriptionInfo[]>('list')).find((s) => s.id === id)!;

export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function until(check: () => boolean, ms = 4000): Promise<void> {
  const limit = Date.now() + ms;
  while (!check()) {
    if (Date.now() > limit) throw new Error(`Timed out waiting for ${check}`);
    await new Promise((r) => setTimeout(r, 15));
  }
}

export function script(name: string, body: string, dir = binDir): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
}

/** Puts a fake provider program on the search path. */
export function install(name: string, opts: Record<string, unknown> = {}): void {
  script(name, `FAKE_ACP='${JSON.stringify({ log: logFile, ...opts })}' exec '${process.execPath}' '${FAKE_AGENT}' "$@"`);
}

/** A fake npm that logs its call and lays out a connector the way npm does. */
export function installNpm({ version = '1.11.0', before = '', after = '' } = {}): void {
  const name = '@agentclientprotocol/codex-acp';
  script('npm', `
printf '{"pid":%s,"npm":"%s","env":"%s"}\\n' $$ "$*" "$(env | cut -d= -f1 | tr '\\n' ' ')" >> '${logFile}'
while [ $# -gt 0 ]; do [ "$1" = --prefix ] && P=$2; shift; done
${before}
mkdir -p "$P/node_modules/${name}/dist" "$P/node_modules/.bin"
echo '{"name":"${name}","version":"${version}"}' > "$P/node_modules/${name}/package.json"
printf '#!/bin/sh\\nexit 0\\n' > "$P/node_modules/${name}/dist/index.js"
chmod +x "$P/node_modules/${name}/dist/index.js"
ln -s '../${name}/dist/index.js' "$P/node_modules/.bin/codex-acp"
${after}`);
}

export function register(appPage = APP_FILE, searchDirs = async () => [binDir, '/usr/bin', '/bin']): void {
  handlers = new Map();
  registration = registerSubscriptionsIpcHandlers({
    ipcMain: { handle: (channel: string, fn: Handler) => handlers.set(channel, fn) } as never,
    userDataDir,
    page: appPage,
    searchDirs,
  });
}

/** Fresh folders and handlers for each test. Afterwards every program that started has to be gone. */
export function useSubscriptions(): void {
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-acp-'));
    binDir = path.join(root, 'bin');
    userDataDir = path.join(root, 'data');
    logFile = path.join(root, 'log.jsonl');
    chunks = [];
    page = new FakePage();
    fs.mkdirSync(binDir);
    vi.stubEnv('HOME', path.join(root, 'home')); // Never the person's own settings.
    register();
  });
  afterEach(async () => {
    registration.dispose();
    await until(() => !pids().some(alive));
    fs.rmSync(root, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });
}
