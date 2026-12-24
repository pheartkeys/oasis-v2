import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SubscriptionId } from '@oasis/shared';
import { buildIsolatedChildEnv } from '../ai/accountHomeManager';

interface Program {
  /** The provider's own program, which holds the person's sign-in. */
  app: string;
  args: string[];
  /** A small extra program that speaks ACP for the app, and the variable that tells it which app to use. */
  connector?: { bin: string; name: string; version: string; appEnv: string };
  /** Sign-in methods to try, in order. `null` means whatever the program offers. */
  signIn: string[] | null;
  /** What the person runs when signing in only works in a terminal. Never taken from the program. */
  terminalSignIn: string;
  /**
   * For a program that saves every model choice as the person's own default and shares it between sessions:
   * the variable that moves its settings to a folder of Oasis. The sign-in is kept elsewhere and still works.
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
    const child = spawn(shell, ['-ilc', `printf '${MARK}%s${MARK}' "$PATH"`], {
      stdio: ['ignore', 'pipe', 'ignore'],
      detached: true,
    });
    let out = '';
    const done = (value: string): void => {
      clearTimeout(timer);
      child.stdout.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => {
      done('');
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }, timeoutMs);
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

/** The person's environment without Claude Code's session variables. Their home stays, so their sign-in works. */
export function programEnv(searchDirs: string[]): Record<string, string> {
  const { OASIS_LOCAL_HTTP_HOME: _unused, ...env } = buildIsolatedChildEnv('local_http', '');
  return { ...env, PATH: searchDirs.join(':') };
}
