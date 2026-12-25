import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SubscriptionId } from '@oasis/shared';
import { endGroup, spawnGroup } from './processGroups';

export interface Connector {
  bin: string;
  name: string;
  version: string;
  /** The variable that tells it which app to use. */
  appEnv: string;
}

interface Program {
  /** The provider's own program, which holds the person's sign-in. */
  app: string;
  args: string[];
  /** A small extra program that speaks ACP for the app. */
  connector?: Connector;
  /** Sign-in methods to try, in order. `null` means whatever the program offers. */
  signIn: string[] | null;
  /** What the person runs when signing in only works in a terminal. Never taken from the program. */
  terminalSignIn: string;
  /**
   * For a program that saves every model choice as the person's own default and shares it between sessions:
   * the variable that moves its settings to a folder of Oasis. Signing in still goes through the person's own folders.
   */
  settingsEnv?: string;
}

/** The only commands Oasis ever starts for a subscription. */
export const PROGRAMS: Record<SubscriptionId, Program> = {
  claude: {
    app: 'claude',
    args: [],
    connector: { bin: 'claude-agent-acp', name: '@agentclientprotocol/claude-agent-acp', version: '0.119.2', appEnv: 'CLAUDE_CODE_EXECUTABLE' },
    signIn: null,
    terminalSignIn: 'claude auth login',
  },
  chatgpt: {
    app: 'codex',
    args: [],
    // Without CODEX_PATH the connector runs an older Codex of its own, which offers fewer models.
    connector: { bin: 'codex-acp', name: '@agentclientprotocol/codex-acp', version: '1.11.0', appEnv: 'CODEX_PATH' },
    signIn: ['chat-gpt'],
    terminalSignIn: 'codex login',
  },
  gemini: { app: 'agy', args: ['acp'], signIn: ['oauth-personal'], terminalSignIn: 'agy login' },
  grok: {
    app: 'grok',
    args: ['--no-auto-update', 'agent', 'stdio'],
    signIn: ['cached_token', 'grok.com'],
    terminalSignIn: 'grok login',
  },
  cursor: {
    app: 'cursor-agent',
    args: ['acp'],
    signIn: ['cursor_login'],
    terminalSignIn: 'cursor-agent login',
    settingsEnv: 'CURSOR_CONFIG_DIR',
  },
};

const USUAL_DIRS = [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  path.join(os.homedir(), '.local/bin'),
  path.join(os.homedir(), '.grok/bin'),
  '/usr/bin',
  '/bin',
  '/usr/sbin',
  '/sbin',
];
const MARK = '__OASIS_PATH__';

/** Asks a login shell for its PATH. Empty when it fails or takes too long. */
export function readLoginShellPath(shell = process.env.SHELL || '/bin/zsh', timeoutMs = 5_000): Promise<string> {
  return new Promise((resolve) => {
    const child = spawnGroup(shell, ['-ilc', `printf '${MARK}%s${MARK}' "$PATH"`], { env: programEnv() });
    let out = '';
    const done = (value: string): void => {
      clearTimeout(timer);
      endGroup(child);
      resolve(value);
    };
    const timer = setTimeout(() => done(''), timeoutMs);
    child.stdin.end();
    child.stderr.resume();
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      out += data;
      const parts = out.split(MARK);
      if (parts.length > 2) done(parts[1]);
    });
    child.once('error', () => done(''));
    child.once('close', () => done(''));
  });
}

let dirs: Promise<string[]> | null = null;

/** Folders to look for programs in. Apps opened from Finder get a tiny PATH, so the login shell is asked, once. */
export function programDirs(): Promise<string[]> {
  dirs ??= readLoginShellPath().then((shellPath) => {
    const all = [...shellPath.split(':'), ...(process.env.PATH ?? '').split(':'), ...USUAL_DIRS];
    return [...new Set(all)].filter((dir) => path.isAbsolute(dir));
  });
  return dirs;
}

export function findProgram(name: string, searchDirs: string[]): string | null {
  for (const dir of searchDirs) {
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch {
      // Not here.
    }
  }
  return null;
}

/** Removes a folder that a program worked in. */
export const removeDir = (dir: string): void => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Still being written to. The next start of Oasis removes it.
  }
};

/**
 * A string, a comment, or the heading of an extra server, whichever comes first. Skipping strings and comments whole
 * keeps what they hold from passing for a heading.
 */
const CODEX_TOML =
  /"""[\s\S]*?"""|'''[\s\S]*?'''|^[ \t]*\[[ \t]*mcp_servers[ \t]*\.[ \t]*(?:([\w-]+)|("(?:[^"\\\n]|\\.)*")|'([^'\n]*)')[ \t]*[.\]]|"(?:[^"\\\n]|\\.)*"|'[^'\n]*'|#.*/gm;

/**
 * The value of `CODEX_CONFIG`, which counts for the sessions of this start only: ChatGPT without the person's own
 * plugins, apps, hooks and extra servers. They slow every answer down, and a travel question is none of their business.
 * Codex merges it with the person's settings, so each server has to be named. That file can hold secrets: only the
 * names leave this function.
 * ponytail: finds servers by their headings, as `codex mcp add` writes them. One written as `mcp_servers.x = {…}` stays on.
 */
export function codexConfig(env: Record<string, string>): string {
  const features = { plugins: false, apps: false, hooks: false };
  try {
    const file = path.join(env.CODEX_HOME || path.join(env.HOME || os.homedir(), '.codex'), 'config.toml');
    if (!fs.statSync(file).isFile()) return JSON.stringify({ features });
    const names = [...fs.readFileSync(file, 'utf8').matchAll(CODEX_TOML)]
      .map(([, bare, quoted, literal]) => bare ?? (quoted ? (JSON.parse(quoted) as string) : literal))
      .filter((name) => name !== undefined);
    const mcp_servers = Object.fromEntries(names.map((name) => [name, { enabled: false }]));
    return JSON.stringify(names.length ? { features, mcp_servers } : { features });
  } catch {
    return JSON.stringify({ features }); // No settings, or none that can be read.
  }
}

const PASSED_ON =
  /^(HOME|USER|LOGNAME|SHELL|PATH|TMPDIR|LANG|LC_\w+|TERM|__CF_USER_TEXT_ENCODING|NODE_EXTRA_CA_CERTS|(https?|all|no)_proxy|(HTTPS?|ALL|NO)_PROXY)$/;

/**
 * The only variables a program gets. Their home is among them, so the person's sign-in works. Keys and tokens are
 * not: they are none of the program's business, and an API key could turn a subscription into paid use.
 */
export function programEnv(searchDirs?: string[]): Record<string, string> {
  const names = Object.keys(process.env).filter((name) => PASSED_ON.test(name));
  const env = Object.fromEntries(names.map((name) => [name, process.env[name] ?? '']));
  return searchDirs ? { ...env, PATH: searchDirs.join(':') } : env;
}
