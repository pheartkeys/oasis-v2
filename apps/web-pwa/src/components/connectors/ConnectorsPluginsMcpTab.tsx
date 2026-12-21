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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/12 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-[11.5px] text-zinc-200">
          <Plug className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            Merged MCP Catalog:{' '}
            <strong data-testid="mcp-merged-catalog-count" className="font-mono-tabular text-white">
              {coreMcpToolCount} core + {externalToolCount} external ({mergedMcpToolCount} total)
            </strong>
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-400/40 px-2.5 py-0.5 text-[10px] font-semibold text-rose-200">
          <ShieldAlert className="h-3 w-3" /> Tier 3 human gate cannot be overridden
        </span>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl bg-black/45 border border-white/12 p-3.5 space-y-2.5">
        <div className="text-[11px] font-semibold text-white">Add External MCP Server (stdio or HTTP/SSE)</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input type="text" required data-testid="mcp-server-name-input" value={name} onChange={(e) => setName(e.target.value)}
            placeholder="Server name (e.g. Resy Concierge)"
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
          />
          <select data-testid="mcp-transport-select" value={transport} onChange={(e) => setTransport(e.target.value as ExternalMcpTransport)}
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-zinc-200 outline-none"
          >
            <option value="http_sse">HTTP / SSE Endpoint</option>
            <option value="stdio">Local stdio Command</option>
          </select>
          <select data-testid="mcp-scope-select" value={scope} onChange={(e) => setScope(e.target.value as ExternalMcpPermissionScope)}
            className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-amber-200 outline-none"
          >
            <option value="read_only">Scope: read_only (Tier 1)</option>
            <option value="spatial_steer">Scope: spatial_steer (Tier 1)</option>
            <option value="tier2_draft">Scope: tier2_draft (Tier 2 Cap)</option>
          </select>
        </div>

        {transport === 'http_sse' ? (
          <input type="url" required data-testid="mcp-endpoint-input" value={endpoint} onChange={(e) => setEndpoint(e.target.value)}
            placeholder="https://mcp.provider.example/sse"
            className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11px] text-white outline-none"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" required data-testid="mcp-command-input" value={command} onChange={(e) => setCommand(e.target.value)}
              placeholder="Command (npx, node, uvx...)"
              className="rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11px] text-white outline-none"
            />
            <input type="text" data-testid="mcp-args-input" value={argsText} onChange={(e) => setArgsText(e.target.value)}
              placeholder="Arguments"
              className="sm:col-span-2 rounded-xl bg-[#090A0F] border border-white/12 px-2.5 py-1.5 font-mono-tabular text-[11px] text-white outline-none"
            />
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-rose-500/15 border border-rose-400/40 px-2.5 py-1.5 text-[11px] text-rose-200">{error}</div>
        )}

        <button type="submit" data-testid="mcp-add-server-btn"
          className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11.5px] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Register External MCP Server
        </button>
      </form>

      <div className="space-y-2">
        {mcpServers.map((srv) => {
          const health = mcpHealthById[srv.id];
          return (
            <div key={srv.id} data-testid={`mcp-server-card-${srv.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-white">{srv.name}</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono-tabular text-[9.5px] text-zinc-300">{srv.transport}</span>
                  <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 font-mono-tabular text-[9.5px] text-amber-200">{srv.permissionScope}</span>
                  {health && (
                    <span className={`rounded-full px-2 py-0.5 font-mono-tabular text-[9.5px] font-semibold ${
                      health.ok ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40' : 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                    }`}>
                      {health.status} · {health.toolCount} tools · {health.latencyMs}ms
                    </span>
                  )}
                </div>
                <div className="truncate font-mono-tabular text-[10px] text-zinc-400">
                  {srv.transport === 'http_sse' ? srv.endpoint : `${srv.command} ${(srv.args ?? []).join(' ')}`}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button type="button" data-testid={`mcp-probe-${srv.id}`} disabled={probingId === srv.id}
                  onClick={() => void handleProbe(srv.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 px-2.5 py-1 text-[10.5px] font-semibold text-sky-200 cursor-pointer disabled:opacity-50"
                >
                  <Activity className="h-3 w-3" /> {probingId === srv.id ? 'Probing...' : 'Health Probe'}
                </button>
                <button type="button" data-testid={`mcp-toggle-${srv.id}`} onClick={() => toggleMcpServer(srv.id)}
                  className={`rounded-lg px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                    srv.enabled ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/45' : 'bg-white/10 text-zinc-300 border border-white/12'
                  }`}
                >
                  {srv.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button type="button" aria-label={`Remove ${srv.name}`} onClick={() => removeMcpServer(srv.id)}
                  className="rounded-lg bg-white/[0.06] hover:bg-rose-500/20 p-1.5 text-zinc-400 hover:text-rose-200 cursor-pointer"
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
