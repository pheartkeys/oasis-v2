import React, { useState } from 'react';
import { Activity, Plug, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import type { ExternalMcpPermissionScope, ExternalMcpTransport } from '@oasis/shared';
import { useLayer8Store } from '../../state/useLayer8Store';

export const ConnectorsPluginsMcpTab = React.memo(function ConnectorsPluginsMcpTab() {
  const mcpServers = useLayer8Store((s) => s.mcpServers);
  const mcpHealthById = useLayer8Store((s) => s.mcpHealthById);
  const coreMcpToolCount = useLayer8Store((s) => s.coreMcpToolCount);
  const mergedMcpToolCount = useLayer8Store((s) => s.mergedMcpToolCount);
  const registerMcpServer = useLayer8Store((s) => s.registerMcpServer);
  const toggleMcpServer = useLayer8Store((s) => s.toggleMcpServer);
  const removeMcpServer = useLayer8Store((s) => s.removeMcpServer);
  const probeMcpServer = useLayer8Store((s) => s.probeMcpServer);

  const [name, setName] = useState('');
  const [transport, setTransport] = useState<ExternalMcpTransport>('http_sse');
  const [endpoint, setEndpoint] = useState('https://mcp.custom.example/sse');
  const [command, setCommand] = useState('npx');
  const [argsText, setArgsText] = useState('-y @oasis/custom-mcp');
  const [scope, setScope] = useState<ExternalMcpPermissionScope>('read_only');
  const [error, setError] = useState<string | null>(null);
  const [probingId, setProbingId] = useState<string | null>(null);

  const externalToolCount = Math.max(0, mergedMcpToolCount - coreMcpToolCount);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return;
    try {
      const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `mcp-${Date.now()}`;
      registerMcpServer({
        id: slug, name: name.trim(), transport,
        endpoint: transport === 'http_sse' ? endpoint.trim() : undefined,
        command: transport === 'stdio' ? command.trim() : undefined,
        args: transport === 'stdio' ? argsText.split(/\s+/).filter(Boolean) : undefined,
        permissionScope: scope, enabled: true,
      });
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register MCP server');
    }
  };

  const handleProbe = async (id: string) => {
    setProbingId(id);
    try { await probeMcpServer(id); } finally { setProbingId(null); }
  };

  return (
    <div data-testid="connectors-plugins-mcp-tab" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface border border-line px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-[13px] text-ink">
          <Plug className="h-4 w-4 text-ink-soft shrink-0" />
          <span>
            Merged MCP Catalog:{' '}
            <strong data-testid="mcp-merged-catalog-count" className="font-mono-tabular text-ink">
              {coreMcpToolCount} core + {externalToolCount} external ({mergedMcpToolCount} total)
            </strong>
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
          <ShieldAlert className="h-3 w-3" /> Tier 3 human gate cannot be overridden
        </span>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5">
        <div className="text-[12px] font-semibold text-ink">Add External MCP Server (stdio or HTTP/SSE)</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input type="text" required data-testid="mcp-server-name-input" value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Server name (e.g. Resy Concierge)"
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <select data-testid="mcp-transport-select" value={transport} onChange={(e) => setTransport(e.target.value as ExternalMcpTransport)}
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
          >
            <option value="http_sse">HTTP / SSE Endpoint</option>
            <option value="stdio">Local stdio Command</option>
          </select>
          <select data-testid="mcp-scope-select" value={scope} onChange={(e) => setScope(e.target.value as ExternalMcpPermissionScope)}
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
          >
            <option value="read_only">Scope: read_only (Tier 1)</option>
            <option value="spatial_steer">Scope: spatial_steer (Tier 1)</option>
            <option value="tier2_draft">Scope: tier2_draft (Tier 2 Cap)</option>
          </select>
        </div>

        {transport === 'http_sse' ? (
          <input type="url" required data-testid="mcp-endpoint-input" value={endpoint} onChange={(e) => setEndpoint(e.target.value)}
            placeholder="https://mcp.provider.example/sse"
            className="w-full rounded-xl bg-surface border border-line px-2.5 py-1.5 font-mono-tabular text-[12px] text-ink outline-none"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" required data-testid="mcp-command-input" value={command} onChange={(e) => setCommand(e.target.value)}
              placeholder="Command (npx, node, uvx...)"
              className="rounded-xl bg-surface border border-line px-2.5 py-1.5 font-mono-tabular text-[12px] text-ink outline-none"
            />
            <input type="text" data-testid="mcp-args-input" value={argsText} onChange={(e) => setArgsText(e.target.value)}
              placeholder="Arguments"
              className="sm:col-span-2 rounded-xl bg-surface border border-line px-2.5 py-1.5 font-mono-tabular text-[12px] text-ink outline-none"
            />
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-rose-100 border border-rose-300 px-2.5 py-1.5 text-[12px] text-rose-800">{error}</div>
        )}

        <button type="submit" data-testid="mcp-add-server-btn"
          className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Register External MCP Server
        </button>
      </form>

      <div className="space-y-2">
        {mcpServers.map((srv) => {
          const health = mcpHealthById[srv.id];
          return (
            <div key={srv.id} data-testid={`mcp-server-card-${srv.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sunk border border-line px-3.5 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-ink">{srv.name}</span>
                  <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 font-mono-tabular text-[11px] text-ink-soft">{srv.transport}</span>
                  <span className="rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 font-mono-tabular text-[11px] text-ink">{srv.permissionScope}</span>
                  {health && (
                    <span className={`rounded-full px-2 py-0.5 font-mono-tabular text-[11px] font-semibold ${
                      health.ok ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'
                    }`}>
                      {health.status} · {health.toolCount} tools · {health.latencyMs}ms
                    </span>
                  )}
                </div>
                <div className="truncate font-mono-tabular text-[11px] text-muted">
                  {srv.transport === 'http_sse' ? srv.endpoint : `${srv.command} ${(srv.args ?? []).join(' ')}`}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button type="button" data-testid={`mcp-probe-${srv.id}`} disabled={probingId === srv.id}
                  onClick={() => void handleProbe(srv.id)}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-100 hover:bg-sky-200 border border-sky-300 px-2.5 py-1 text-[12px] font-semibold text-sky-800 cursor-pointer disabled:opacity-50"
                >
                  <Activity className="h-3 w-3" /> {probingId === srv.id ? 'Probing...' : 'Health Probe'}
                </button>
                <button type="button" data-testid={`mcp-toggle-${srv.id}`} onClick={() => toggleMcpServer(srv.id)}
                  className={`rounded-full px-2.5 py-1 text-[12px] font-semibold cursor-pointer ${
                    srv.enabled ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-ink/[0.06] text-ink-soft border border-line'
                  }`}
                >
                  {srv.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button type="button" aria-label={`Remove ${srv.name}`} onClick={() => removeMcpServer(srv.id)}
                  className="rounded-full bg-sunk hover:bg-rose-100 p-1.5 text-muted hover:text-rose-800 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
