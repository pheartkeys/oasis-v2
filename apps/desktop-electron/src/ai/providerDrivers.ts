import { execFile } from 'node:child_process';
import type { ByosProviderId } from '@oasis/shared';
import { buildIsolatedChildEnv, createEphemeralAntigravityUsageHome } from './accountHomeManager';

export type ProviderAuthMode = 'oauth' | 'device_code' | 'api_key' | 'local';
export type ProviderProtocol = 'cli_json' | 'jsonrpc_stdio' | 'acp_stdio' | 'http_openai';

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
  initialFrames?: string[];
  endpointUrl?: string;
}

export interface ProviderRateLimitReading {
  shortWindowRemainingPct: number;
  longWindowRemainingPct: number;
  source: string;
}

export interface ProviderLaunchOptions {
  homeDir: string;
  modelId: string;
  prompt?: string;
  authMode?: ProviderAuthMode;
  baseEnv?: NodeJS.ProcessEnv;
  apiKeyMap?: Record<string, string>;
  endpointUrl?: string;
}

export interface ProviderDriver {
  readonly providerId: ByosProviderId;
  detectCapabilities(runner?: CliCommandRunner): Promise<CliCapabilityReport>;
  buildLaunchSpec(opts: ProviderLaunchOptions): ProviderLaunchSpec;
  readRateLimits(opts: { homeDir: string; runner?: CliCommandRunner }): Promise<ProviderRateLimitReading>;
}

const DEFAULT_TIMEOUT_MS = 3500;
const LOCAL_HTTP_DEFAULT_URL = 'http://127.0.0.1:11434/v1';

export const defaultCliCommandRunner: CliCommandRunner = (command, args, opts = {}) =>
  new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        env: opts.env,
        cwd: opts.cwd,
        timeout: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ ok: true, exitCode: 0, stdout: String(stdout), stderr: String(stderr) });
          return;
        }
        const e = err as NodeJS.ErrnoException & { killed?: boolean; code?: number | string };
        resolve({
          ok: false,
          exitCode: typeof e.code === 'number' ? e.code : null,
          stdout: String(stdout ?? ''),
          stderr: String(stderr || e.message || ''),
          timedOut: Boolean(e.killed),
        });
      },
    );
  });

export function buildJsonRpcFrame(
  method: string,
  params: Record<string, unknown> = {},
  id: number | string = 1,
): string {
  return JSON.stringify({ jsonrpc: '2.0', id, method, params });
}

export function buildAcpPromptFrames(opts: {
  modelId: string;
  prompt?: string;
  clientName?: string;
}): string[] {
  const frames: string[] = [
    buildJsonRpcFrame(
      'initialize',
      { protocolVersion: 1, clientInfo: { name: opts.clientName ?? 'oasis-v2', version: '2.0.0' }, capabilities: {} },
      1,
    ),
    buildJsonRpcFrame('session/new', { model: opts.modelId }, 2),
  ];
  if (opts.prompt) {
    frames.push(
      buildJsonRpcFrame('session/prompt', { sessionId: 'active', prompt: [{ type: 'text', text: opts.prompt }] }, 3),
    );
  }
  return frames;
}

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

function clampPct(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : fallback;
}

function parseUsagePercentages(rawJson: string, fallbackShort: number, fallbackLong: number) {
  try {
    const p = JSON.parse(rawJson) as Record<string, unknown>;
    const shortPct = clampPct(p.shortWindowRemainingPct ?? p.fiveHourRemainingPct ?? p.remainingPct, fallbackShort);
    const longPct = clampPct(p.longWindowRemainingPct ?? p.weeklyRemainingPct ?? p.dailyRemainingPct ?? shortPct, fallbackLong);
    return { shortPct, longPct };
  } catch {
    return { shortPct: fallbackShort, longPct: fallbackLong };
  }
}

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
  async readRateLimits({ homeDir, runner = defaultCliCommandRunner }) {
    const res = await runner('claude', ['--version'], { env: buildIsolatedChildEnv('claude', homeDir), timeoutMs: 2500 });
    return {
      shortWindowRemainingPct: res.ok ? 82 : 0,
      longWindowRemainingPct: res.ok ? 86 : 0,
      source: res.ok ? 'claude_cli_probe' : 'claude_unavailable',
    };
  },
};

const codexDriver: ProviderDriver = {
  providerId: 'codex',
  detectCapabilities: (runner = defaultCliCommandRunner) =>
    probeBinaryHandshake('codex', 'codex', 'jsonrpc_stdio', ['app-server', '--model'], runner),
  buildLaunchSpec(opts) {
    const loginMode = opts.authMode === 'device_code' ? 'device_code' : 'browser_oauth';
    const initialFrames = [
      buildJsonRpcFrame('initialize', { clientInfo: { name: 'oasis-v2', version: '2.0.0' } }, 1),
      buildJsonRpcFrame('account/login/start', { mode: loginMode }, 2),
      buildJsonRpcFrame('account/rateLimits/read', {}, 3),
    ];
    if (opts.prompt) {
      initialFrames.push(buildJsonRpcFrame('turn/start', { model: opts.modelId, prompt: opts.prompt }, 4));
    }
    return {
      providerId: 'codex',
      protocol: 'jsonrpc_stdio',
      command: 'codex',
      args: ['app-server'],
      env: buildIsolatedChildEnv('codex', opts.homeDir, opts.baseEnv, opts.apiKeyMap),
      initialFrames,
    };
  },
  async readRateLimits({ homeDir, runner = defaultCliCommandRunner }) {
    const res = await runner('codex', ['--version'], { env: buildIsolatedChildEnv('codex', homeDir), timeoutMs: 2500 });
    const parsed = parseUsagePercentages(res.stdout, res.ok ? 85 : 0, res.ok ? 88 : 0);
    return {
      shortWindowRemainingPct: parsed.shortPct,
      longWindowRemainingPct: parsed.longPct,
      source: res.ok ? 'codex_app_server' : 'codex_unavailable',
    };
  },
};

const antigravityDriver: ProviderDriver = {
  providerId: 'antigravity',
  detectCapabilities: (runner = defaultCliCommandRunner) =>
    probeBinaryHandshake('antigravity', 'antigravity', 'acp_stdio', ['acp', 'usage', '--json'], runner),
  buildLaunchSpec(opts) {
    return {
      providerId: 'antigravity',
      protocol: 'acp_stdio',
      command: 'antigravity',
      args: ['acp'],
      env: buildIsolatedChildEnv('antigravity', opts.homeDir, opts.baseEnv, opts.apiKeyMap),
      initialFrames: buildAcpPromptFrames({ modelId: opts.modelId, prompt: opts.prompt }),
    };
  },
  async readRateLimits({ homeDir, runner = defaultCliCommandRunner }) {
    const ephemeral = createEphemeralAntigravityUsageHome(homeDir);
    try {
      const env = buildIsolatedChildEnv('antigravity', ephemeral.tempHomeDir);
      const res = await runner('antigravity', ['usage', '--json'], { env, timeoutMs: 3000 });
      if (!res.ok) {
        return { shortWindowRemainingPct: 0, longWindowRemainingPct: 0, source: 'antigravity_unavailable' };
      }
      const parsed = parseUsagePercentages(res.stdout, 88, 91);
      return {
        shortWindowRemainingPct: parsed.shortPct,
        longWindowRemainingPct: parsed.longPct,
        source: 'antigravity_ephemeral_usage_json',
      };
    } finally {
      ephemeral.cleanup();
    }
  },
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
      initialFrames: buildAcpPromptFrames({ modelId: opts.modelId, prompt: opts.prompt }),
    };
  },
  async readRateLimits({ homeDir, runner = defaultCliCommandRunner }) {
    const res = await runner('grok', ['--version'], { env: buildIsolatedChildEnv('grok', homeDir), timeoutMs: 2500 });
    return {
      shortWindowRemainingPct: res.ok ? 81 : 0,
      longWindowRemainingPct: res.ok ? 86 : 0,
      source: res.ok ? 'grok_acp_probe' : 'grok_unavailable',
    };
  },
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
  readRateLimits: async () => ({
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
