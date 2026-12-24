import type { ByosProviderId } from '@oasis/shared';
import { endGroup, spawnGroup } from '../subscriptions/processGroups';
import { programEnv } from '../subscriptions/programs';
import { buildIsolatedChildEnv } from './accountHomeManager';

export type ProviderProtocol = 'cli_json' | 'acp_stdio' | 'http_openai';

export interface CliCommandResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
}

export type CliCommandRunner = (
  command: string,
  args: string[],
  opts?: { env?: Record<string, string>; timeoutMs?: number; cwd?: string },
) => Promise<CliCommandResult>;

export interface CliCapabilityReport {
  providerId: ByosProviderId;
  binary: string;
  protocol: ProviderProtocol;
  available: boolean;
  version: string | null;
  supportedFlags: string[];
  checkedAt: number;
  error?: string;
}

export interface ProviderLaunchSpec {
  providerId: ByosProviderId;
  protocol: ProviderProtocol;
  command: string;
  args: string[];
  env: Record<string, string>;
  endpointUrl?: string;
}

/** `null` means unknown. Oasis doesn't read real usage from these programs yet. */
export interface ProviderRateLimitReading {
  shortWindowRemainingPct: number | null;
  longWindowRemainingPct: number | null;
  source: string;
}

export interface ProviderLaunchOptions {
  homeDir: string;
  modelId: string;
  prompt?: string;
  baseEnv?: NodeJS.ProcessEnv;
  apiKeyMap?: Record<string, string>;
  endpointUrl?: string;
}

export interface ProviderDriver {
  readonly providerId: ByosProviderId;
  detectCapabilities(runner?: CliCommandRunner): Promise<CliCapabilityReport>;
  buildLaunchSpec(opts: ProviderLaunchOptions): ProviderLaunchSpec;
  readRateLimits(): ProviderRateLimitReading;
}

const DEFAULT_TIMEOUT_MS = 3500;
const MAX_OUTPUT_CHARS = 1024 * 1024;
const LOCAL_HTTP_DEFAULT_URL = 'http://127.0.0.1:11434/v1';

/** Runs a command to its end with only the variables a program needs. Nothing it starts outlives it or Oasis. */
export const defaultCliCommandRunner: CliCommandRunner = (command, args, opts = {}) =>
  new Promise((resolve) => {
    const child = spawnGroup(command, args, { env: opts.env ?? programEnv(), cwd: opts.cwd });
    let stdout = '';
    let stderr = '';
    const done = (exitCode: number | null, problem = '', timedOut = false): void => {
      clearTimeout(timer);
      endGroup(child);
      resolve({ ok: exitCode === 0, exitCode, stdout, stderr: stderr || problem, ...(timedOut ? { timedOut } : {}) });
    };
    const timer = setTimeout(() => done(null, 'Timed out', true), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    child.stdin.end();
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      stdout = (stdout + data).slice(0, MAX_OUTPUT_CHARS);
    });
    child.stderr.setEncoding('utf8').on('data', (data: string) => {
      stderr = (stderr + data).slice(0, MAX_OUTPUT_CHARS);
    });
    child.once('error', (err) => done(null, err.message));
    child.once('exit', () => endGroup(child)); // A helper left behind would keep the output open.
    child.once('close', (code) => done(code));
  });

async function probeBinaryHandshake(
  providerId: ByosProviderId,
  binary: string,
  protocol: ProviderProtocol,
  expectedFlags: readonly string[],
  runner: CliCommandRunner,
): Promise<CliCapabilityReport> {
  const ver = await runner(binary, ['--version'], { timeoutMs: DEFAULT_TIMEOUT_MS });
  if (!ver.ok) {
    return {
      providerId,
      binary,
      protocol,
      available: false,
      version: null,
      supportedFlags: [],
      checkedAt: Date.now(),
      error: ver.stderr.trim() || `${binary} not installed or not executable`,
    };
  }
  const help = await runner(binary, ['--help'], { timeoutMs: DEFAULT_TIMEOUT_MS });
  const helpText = `${help.stdout}\n${help.stderr}`;
  return {
    providerId,
    binary,
    protocol,
    available: true,
    version: ver.stdout.trim().split(/\r?\n/)[0] || 'unknown',
    supportedFlags: expectedFlags.filter((flag) => helpText.includes(flag)),
    checkedAt: Date.now(),
  };
}

const unknownRateLimits = (): ProviderRateLimitReading => ({
  shortWindowRemainingPct: null,
  longWindowRemainingPct: null,
  source: 'unknown',
});

const claudeDriver: ProviderDriver = {
  providerId: 'claude',
  detectCapabilities: (runner = defaultCliCommandRunner) =>
    probeBinaryHandshake('claude', 'claude', 'cli_json', ['-p', '--output-format', '--model'], runner),
  buildLaunchSpec(opts) {
    const args = ['-p', ...(opts.prompt ? [opts.prompt] : []), '--output-format', 'json', '--model', opts.modelId];
    return {
      providerId: 'claude',
      protocol: 'cli_json',
      command: 'claude',
      args,
      env: buildIsolatedChildEnv('claude', opts.homeDir, opts.baseEnv, opts.apiKeyMap),
    };
  },
  readRateLimits: unknownRateLimits,
};

const codexDriver: ProviderDriver = {
  providerId: 'codex',
  detectCapabilities: (runner = defaultCliCommandRunner) =>
    probeBinaryHandshake('codex', 'codex', 'acp_stdio', ['app-server', '--model'], runner),
  buildLaunchSpec(opts) {
    return {
      providerId: 'codex',
      protocol: 'acp_stdio',
      command: 'codex-acp',
      args: [],
      env: buildIsolatedChildEnv('codex', opts.homeDir, opts.baseEnv, opts.apiKeyMap),
    };
  },
  readRateLimits: unknownRateLimits,
};

const antigravityDriver: ProviderDriver = {
  providerId: 'antigravity',
  detectCapabilities: (runner = defaultCliCommandRunner) =>
    probeBinaryHandshake('antigravity', 'agy', 'acp_stdio', ['acp'], runner),
  buildLaunchSpec(opts) {
    return {
      providerId: 'antigravity',
      protocol: 'acp_stdio',
      command: 'agy',
      args: ['acp'],
      env: buildIsolatedChildEnv('antigravity', opts.homeDir, opts.baseEnv, opts.apiKeyMap),
    };
  },
  readRateLimits: unknownRateLimits,
};

const grokDriver: ProviderDriver = {
  providerId: 'grok',
  detectCapabilities: (runner = defaultCliCommandRunner) =>
    probeBinaryHandshake('grok', 'grok', 'acp_stdio', ['--no-auto-update', '--permission-mode', 'agent', 'stdio'], runner),
  buildLaunchSpec(opts) {
    return {
      providerId: 'grok',
      protocol: 'acp_stdio',
      command: 'grok',
      args: ['--no-auto-update', '--permission-mode', 'default', 'agent', 'stdio'],
      env: buildIsolatedChildEnv('grok', opts.homeDir, opts.baseEnv, opts.apiKeyMap),
    };
  },
  readRateLimits: unknownRateLimits,
};

const localHttpDriver: ProviderDriver = {
  providerId: 'local_http',
  detectCapabilities: (runner = defaultCliCommandRunner) =>
    probeBinaryHandshake('local_http', 'ollama', 'http_openai', ['serve', 'list', 'run'], runner),
  buildLaunchSpec(opts) {
    return {
      providerId: 'local_http',
      protocol: 'http_openai',
      command: 'local_http',
      args: [],
      endpointUrl: opts.endpointUrl ?? LOCAL_HTTP_DEFAULT_URL,
      env: buildIsolatedChildEnv('local_http', opts.homeDir, opts.baseEnv, opts.apiKeyMap),
    };
  },
  readRateLimits: () => ({
    shortWindowRemainingPct: 100,
    longWindowRemainingPct: 100,
    source: 'local_http_unlimited',
  }),
};

export const PROVIDER_DRIVERS: Record<ByosProviderId, ProviderDriver> = {
  claude: claudeDriver,
  codex: codexDriver,
  antigravity: antigravityDriver,
  grok: grokDriver,
  local_http: localHttpDriver,
};
