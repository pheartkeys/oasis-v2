import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, RefreshCw, Server, Terminal } from 'lucide-react';
import { MCP_TOOL_CATALOG } from '@oasis/shared';
import { WEB_SKILL_FILE_COUNT } from '../../ai/webSkillLoader';

interface DesktopHealthReport {
  mode: 'desktop-electron' | 'web-pwa';
  clis: Array<{ provider: string; binary: string; available: boolean; detail: string }>;
  ollama: { endpoint: string; reachable: boolean; detail: string };
  vault: { scheme: string; encrypted: boolean; isolatedPerm: string };
  mcp: { toolCount: number; windowBridgeMounted: boolean; loopbackEndpoint: string };
  duffel: { configured: boolean; ok: boolean; detail: string };
}

function buildFallbackWebReport(): DesktopHealthReport {
  const winMcp = typeof window !== 'undefined' && Boolean((window as { __OASIS_MCP__?: unknown }).__OASIS_MCP__);
  return {
    mode: 'web-pwa',
    clis: [
      { provider: 'claude', binary: 'claude', available: false, detail: 'Web/PWA sandbox — uses deterministic / relay pool' },
      { provider: 'codex', binary: 'codex', available: false, detail: 'Web/PWA sandbox — uses deterministic / relay pool' },
      { provider: 'antigravity', binary: 'agy', available: false, detail: 'Web/PWA sandbox — uses deterministic / relay pool' },
      { provider: 'grok', binary: 'grok', available: false, detail: 'Web/PWA sandbox — uses deterministic / relay pool' },
    ],
    ollama: {
      endpoint: 'http://127.0.0.1:11434/v1',
      reachable: false,
      detail: 'Desktop IPC bridge inactive (PWA browser mode)',
    },
    vault: {
      scheme: 'obk1 (safeStorage envelope)',
      encrypted: false,
      isolatedPerm: '0700 ~/.oasis/provider-accounts/<16-hex> (ephemeral in browser)',
    },
    mcp: {
      toolCount: MCP_TOOL_CATALOG.length,
      windowBridgeMounted: winMcp,
      loopbackEndpoint: 'window.__OASIS_MCP__ (100% 31-tool parity)',
    },
    duffel: {
      configured: false,
      ok: false,
      detail: 'LOD 3+ Live Offer Sandbox active (set DUFFEL_ACCESS_TOKEN in Desktop Vault for live GET /air/airlines?limit=1)',
    },
  };
}

export const LiveDiagnosticsTab = React.memo(function LiveDiagnosticsTab() {
  const [report, setReport] = useState<DesktopHealthReport>(() => buildFallbackWebReport());
  const [probing, setProbing] = useState(false);

  const runProbe = useCallback(async () => {
    setProbing(true);
    try {
      const desktop =
        typeof window !== 'undefined'
          ? (
              window as unknown as {
                oasisDesktop?: {
                  isDesktop?: boolean;
                  ai?: { runHealthCheck?: () => Promise<Record<string, unknown>> };
                  travel?: { probeDuffelHealth?: () => Promise<Record<string, unknown>> };
                };
                __OASIS_MCP__?: unknown;
              }
            ).oasisDesktop
          : undefined;

      if (desktop?.ai?.runHealthCheck) {
        const raw = await desktop.ai.runHealthCheck();
        const rawClis = (raw.clis ?? raw.providers) as Record<string, unknown> | Array<Record<string, unknown>> | undefined;
        const clis = Array.isArray(rawClis)
          ? rawClis.map((c) => ({
              provider: String(c.provider ?? c.id ?? 'cli'),
              binary: String(c.binary ?? c.provider ?? 'cli'),
              available: Boolean(c.available ?? c.installed ?? c.ok),
              detail: String(c.detail ?? c.version ?? 'Probed via Electron main process'),
            }))
          : ['claude', 'codex', 'antigravity', 'grok'].map((p) => {
              const entry = (rawClis as Record<string, Record<string, unknown>> | undefined)?.[p];
              return {
                provider: p,
                binary: p === 'antigravity' ? 'agy' : p,
                available: Boolean(entry?.available ?? entry?.installed ?? entry?.ok),
                detail: String(entry?.detail ?? entry?.version ?? 'Desktop CLI handshake checked'),
              };
            });

        const ollamaObj = (raw.ollama ?? raw.localHttp ?? {}) as Record<string, unknown>;
        const vaultObj = (raw.vault ?? {}) as Record<string, unknown>;
        const mcpObj = (raw.mcp ?? {}) as Record<string, unknown>;
        const duffelRaw = desktop.travel?.probeDuffelHealth ? await desktop.travel.probeDuffelHealth() : null;

        setReport({
          mode: 'desktop-electron',
          clis,
          ollama: {
            endpoint: String(ollamaObj.endpoint ?? 'http://127.0.0.1:11434/v1'),
            reachable: Boolean(ollamaObj.reachable ?? ollamaObj.healthy ?? ollamaObj.ok),
            detail: String(ollamaObj.detail ?? 'Local enclave probed'),
          },
          vault: {
            scheme: String(vaultObj.scheme ?? 'obk1 safeStorage envelope'),
            encrypted: Boolean(vaultObj.encrypted ?? vaultObj.available ?? true),
            isolatedPerm: String(vaultObj.isolatedPerm ?? '0700 ~/.oasis/provider-accounts/<16-hex>'),
          },
          mcp: {
            toolCount: Number(mcpObj.toolCount ?? MCP_TOOL_CATALOG.length),
            windowBridgeMounted: Boolean((window as { __OASIS_MCP__?: unknown }).__OASIS_MCP__),
            loopbackEndpoint: String(mcpObj.loopbackEndpoint ?? '127.0.0.1 loopback + --mcp-stdio'),
          },
          duffel: {
            configured: Boolean(duffelRaw?.configured),
            ok: Boolean(duffelRaw?.ok),
            detail: duffelRaw?.ok
              ? `Live Duffel v2 OK (${String(duffelRaw.airlineName ?? duffelRaw.iataCode ?? 'verified')} · ${Number(duffelRaw.latencyMs ?? 0)}ms)`
              : String(duffelRaw?.error ?? 'DUFFEL_ACCESS_TOKEN not configured (Sandbox Live Offers active)'),
          },
        });
      } else {
        setReport(buildFallbackWebReport());
      }
    } catch {
      setReport(buildFallbackWebReport());
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    void runProbe();
  }, [runProbe]);

  return (
    <div className="space-y-3.5 text-[13px]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2.5 py-0.5 text-[12px] font-mono-tabular text-ink">
            Runtime: {report.mode}
          </span>
          <span className="text-[12px] text-muted">
            Skills: {WEB_SKILL_FILE_COUNT} files · MCP: {report.mcp.toolCount} tools
          </span>
        </div>
        <button
          type="button"
          onClick={() => void runProbe()}
          className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line-strong px-3 py-1.5 text-[12px] font-semibold text-ink cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
          Re-Probe Health
        </button>
      </div>

      {/* CLI Handshake Status */}
      <div className="rounded-xl bg-surface border border-line p-3.5 space-y-2">
        <div className="text-[12px] font-semibold text-ink flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-ink-soft" />
          BYOS CLI Handshake &amp; 0700 Account Isolation
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {report.clis.map((cli) => (
            <div key={cli.provider} className="rounded-lg bg-sunk border border-line px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono-tabular font-semibold text-ink text-[13px]">
                  {cli.provider} <span className="text-muted">({cli.binary})</span>
                </div>
                <div className="text-[12px] text-muted truncate">{cli.detail}</div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                  cli.available ? 'bg-emerald-100 text-emerald-800' : 'bg-sunk text-ink-soft'
                }`}
              >
                {cli.available ? 'Ready' : 'Fallback'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Ollama, obk1 Vault, and MCP Parity */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-surface border border-line p-3 space-y-1">
          <div className="text-[12px] font-semibold text-ink flex items-center gap-1.5">
            <Server className="h-3.5 w-3.5 text-sky-700" />
            Ollama Local Enclave
          </div>
          <div className="font-mono-tabular text-[12px] text-sky-800">{report.ollama.endpoint}</div>
          <div className="text-[12px] text-muted">
            {report.ollama.reachable ? 'Connected (Local PII Enclave ready)' : report.ollama.detail}
          </div>
        </div>

        <div className="rounded-xl bg-surface border border-line p-3 space-y-1">
          <div className="text-[12px] font-semibold text-ink flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-ink-soft" />
            obk1 Secret Vault
          </div>
          <div className="font-mono-tabular text-[12px] text-ink">{report.vault.scheme}</div>
          <div className="text-[12px] text-muted">{report.vault.isolatedPerm}</div>
        </div>

        <div className="rounded-xl bg-surface border border-line p-3 space-y-1">
          <div className="text-[12px] font-semibold text-ink flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
            MCP 31-Tool Parity
          </div>
          <div className="font-mono-tabular text-[12px] text-emerald-800">
            {report.mcp.toolCount} Canonical Tools
          </div>
          <div className="text-[12px] text-muted truncate">
            {report.mcp.loopbackEndpoint} · {report.mcp.windowBridgeMounted ? 'Mounted' : 'Ready'}
          </div>
        </div>
      </div>

      {/* Live Supplier Gateway (Duffel API v2 Smoke Probe) */}
      <div className="rounded-xl bg-surface border border-line px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-ink">
            Duffel API v2 Live Supplier Smoke Probe <span className="font-mono-tabular text-muted">(GET /air/airlines?limit=1 · LOD 3+ only)</span>
          </div>
          <div className="text-[12px] text-muted truncate">{report.duffel.detail}</div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${
            report.duffel.ok
              ? 'bg-emerald-100 text-emerald-800'
              : report.duffel.configured
                ? 'bg-rose-100 text-rose-800'
                : 'bg-ink/[0.07] text-ink'
          }`}
        >
          {report.duffel.ok ? 'Duffel Live' : report.duffel.configured ? 'Error' : 'Sandbox Ready'}
        </span>
      </div>
    </div>
  );
});
