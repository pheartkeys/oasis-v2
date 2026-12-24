import type { ByosProviderId } from '@oasis/shared';
import { programDirs, programEnv } from '../subscriptions/programs';
import {
  defaultCliCommandRunner,
  PROVIDER_DRIVERS,
  type CliCapabilityReport,
  type CliCommandRunner,
} from './providerDrivers';
import type { SecretStorageVault, VaultBackendMode } from './secretStorage';

export const LLM_API_KEY_NAMES = [
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'XAI_API_KEY',
] as const;

export const SUPPLIER_KEY_NAMES = [
  'DUFFEL_ACCESS_TOKEN',
  'GOOGLE_MAPS_API_KEY',
] as const;

export type LlmApiKeyName = (typeof LLM_API_KEY_NAMES)[number];
export type SupplierKeyName = (typeof SUPPLIER_KEY_NAMES)[number];

export interface SecretPresenceStatus {
  configured: boolean;
  source: 'vault' | 'env' | 'none';
}

export interface OllamaProbeReport {
  reachable: boolean;
  baseUrl: string;
  models: string[];
  latencyMs: number;
  error?: string;
}

export interface LiveDiagnosticsReport {
  checkedAt: number;
  vaultBackendMode: VaultBackendMode;
  providers: CliCapabilityReport[];
  ollama: OllamaProbeReport;
  apiKeys: Record<LlmApiKeyName, SecretPresenceStatus>;
  supplierKeys: Record<SupplierKeyName, SecretPresenceStatus>;
  summary: {
    availableProviders: number;
    configuredApiKeys: number;
    configuredSupplierKeys: number;
    readyForLiveExecution: boolean;
  };
}

export interface RunLiveHealthCheckOptions {
  vault: SecretStorageVault;
  runner?: CliCommandRunner;
  ollamaUrl?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}

const ALL_BYOS_PROVIDERS: readonly ByosProviderId[] = [
  'claude',
  'codex',
  'antigravity',
  'grok',
  'local_http',
];

const OLLAMA_PROBE_TIMEOUT_MS = 1200;

/** Looks in the same folders as the subscriptions do, so an app opened from Finder finds the programs too. */
const runWithLoginPath: CliCommandRunner = async (command, args, opts) =>
  defaultCliCommandRunner(command, args, { ...opts, env: programEnv(await programDirs()) });

function inspectKeyStatus(
  keyName: string,
  vault: SecretStorageVault,
  env: NodeJS.ProcessEnv,
): SecretPresenceStatus {
  if (vault.hasSecret(keyName)) {
    return { configured: true, source: 'vault' };
  }
  const envVal = env[keyName];
  if (typeof envVal === 'string' && envVal.trim().length > 0) {
    return { configured: true, source: 'env' };
  }
  return { configured: false, source: 'none' };
}

async function probeOllamaModels(
  baseUrl: string,
  fetchImpl: typeof fetch,
): Promise<OllamaProbeReport> {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const endpoint = normalizedBase.endsWith('/v1')
    ? `${normalizedBase}/models`
    : `${normalizedBase}/v1/models`;

  const t0 = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OLLAMA_PROBE_TIMEOUT_MS);

  try {
    const res = await fetchImpl(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const latencyMs = Number((performance.now() - t0).toFixed(2));
    if (!res.ok) {
      return {
        reachable: false,
        baseUrl: normalizedBase,
        models: [],
        latencyMs,
        error: `HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ name?: string; id?: string }>;
    };
    const rawList = Array.isArray(json.data)
      ? json.data.map((m) => String(m.id ?? ''))
      : Array.isArray(json.models)
        ? json.models.map((m) => String(m.id ?? m.name ?? ''))
        : [];
    const models = rawList.filter((m) => m.length > 0);
    return {
      reachable: true,
      baseUrl: normalizedBase,
      models,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Number((performance.now() - t0).toFixed(2));
    const msg = err instanceof Error ? err.message : String(err);
    return {
      reachable: false,
      baseUrl: normalizedBase,
      models: [],
      latencyMs,
      error: msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probes all 5 BYOS provider CLIs, loopback Ollama (`127.0.0.1:11434/v1/models` with 1200ms
 * AbortController timeout), encrypted LLM API keys, and travel supplier keys.
 */
export async function runLiveProviderHealthCheck(
  opts: RunLiveHealthCheckOptions,
): Promise<LiveDiagnosticsReport> {
  const {
    vault,
    runner = runWithLoginPath,
    ollamaUrl = 'http://127.0.0.1:11434',
    env = process.env,
    fetchImpl = fetch,
  } = opts;

  const [providers, ollama] = await Promise.all([
    Promise.all(
      ALL_BYOS_PROVIDERS.map((id) => PROVIDER_DRIVERS[id].detectCapabilities(runner)),
    ),
    probeOllamaModels(ollamaUrl, fetchImpl),
  ]);

  const apiKeys = {} as Record<LlmApiKeyName, SecretPresenceStatus>;
  for (const key of LLM_API_KEY_NAMES) {
    apiKeys[key] = inspectKeyStatus(key, vault, env);
  }

  const supplierKeys = {} as Record<SupplierKeyName, SecretPresenceStatus>;
  for (const key of SUPPLIER_KEY_NAMES) {
    supplierKeys[key] = inspectKeyStatus(key, vault, env);
  }

  const availableProviders = providers.filter((p) => p.available).length;
  const configuredApiKeys = Object.values(apiKeys).filter((k) => k.configured).length;
  const configuredSupplierKeys = Object.values(supplierKeys).filter((k) => k.configured).length;

  return {
    checkedAt: Date.now(),
    vaultBackendMode: vault.getBackendMode(),
    providers,
    ollama,
    apiKeys,
    supplierKeys,
    summary: {
      availableProviders,
      configuredApiKeys,
      configuredSupplierKeys,
      readyForLiveExecution: availableProviders > 0 || ollama.reachable || configuredApiKeys > 0,
    },
  };
}
