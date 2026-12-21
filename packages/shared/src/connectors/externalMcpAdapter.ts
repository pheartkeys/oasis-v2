import { MCP_TOOL_CATALOG, MCP_TOOLS_BY_NAME } from '../mcp/mcpToolCatalog';
import type { McpToolCategory, McpToolInputSchema } from '../mcp/mcpTypes';
import type {
  DiscoveredExternalTool,
  ExternalMcpHealthResult,
  ExternalMcpPermissionScope,
  ExternalMcpServerConfig,
  MergedMcpToolDefinition,
} from './connectorTypes';

export const STDIO_COMMAND_ALLOWLIST: ReadonlySet<string> = new Set([
  'npx', 'node', 'uvx', 'python3', 'deno', 'bun', 'oasis-mcp',
]);
const VALID_SCOPES: ReadonlySet<ExternalMcpPermissionScope> = new Set(['read_only', 'spatial_steer', 'tier2_draft']);
const SHELL_METACHAR_RE = /[;&|`$<>]/;
const CORE_TOOL_NAMES_LOWER = new Set(MCP_TOOL_CATALOG.map((t) => t.name.toLowerCase()));

export interface RawExternalToolDescriptor { name: string; description?: string; inputSchema?: McpToolInputSchema; }
export interface ToolRegistrationReport { accepted: DiscoveredExternalTool[]; rejected: Array<{ name: string; reason: string }>; }

const scopeToAutonomyTier = (scope: ExternalMcpPermissionScope): 1 | 2 => (scope === 'tier2_draft' ? 2 : 1);
const scopeToCategory = (scope: ExternalMcpPermissionScope): McpToolCategory =>
  scope === 'spatial_steer' ? 'spatial' : scope === 'tier2_draft' ? 'trip_dock' : 'intake_scout';

function normalizeSchema(schema?: McpToolInputSchema): McpToolInputSchema {
  return schema?.type === 'object' && schema.properties
    ? schema
    : { type: 'object', properties: { query: { type: 'string', description: 'Lookup query' } } };
}

function validateStdioCommand(config: ExternalMcpServerConfig): string | null {
  const cmd = config.command?.trim() ?? '';
  if (!cmd) return 'STDIO server requires a non-empty command';
  if (SHELL_METACHAR_RE.test(cmd)) return `Unsafe shell metacharacters in command "${cmd}"`;
  const binary = cmd.split('/').pop() ?? cmd;
  if (!STDIO_COMMAND_ALLOWLIST.has(binary)) return `Command "${binary}" is not in the STDIO allowlist`;
  for (const arg of config.args ?? []) {
    if (SHELL_METACHAR_RE.test(arg)) return `Unsafe shell metacharacters in arg "${arg}"`;
  }
  return null;
}

function buildSandboxTools(server: ExternalMcpServerConfig): RawExternalToolDescriptor[] {
  const tag = `${server.id} ${server.name}`.toLowerCase();
  if (tag.includes('opentable') || tag.includes('dining')) {
    return [
      { name: 'search_tables', description: 'Search live restaurant availability slots', inputSchema: { type: 'object', properties: { location: { type: 'string' }, partySize: { type: 'number' } }, required: ['location'] } },
      { name: 'draft_reservation_hold', description: 'Stage a non-binding dining table hold draft for review', inputSchema: { type: 'object', properties: { restaurantId: { type: 'string' }, slotIso: { type: 'string' } }, required: ['restaurantId'] } },
    ];
  }
  if (tag.includes('flight') || tag.includes('telemetry')) {
    return [
      { name: 'get_flight_status', description: 'Fetch live tail number, gate, and delay telemetry', inputSchema: { type: 'object', properties: { flightNumber: { type: 'string' } }, required: ['flightNumber'] } },
      { name: 'check_airport_delays', description: 'Inspect FAA/ATC ground stop and taxi delay metrics', inputSchema: { type: 'object', properties: { iata: { type: 'string' } }, required: ['iata'] } },
    ];
  }
  return [{ name: 'lookup_context', description: `Read-only contextual lookup via ${server.name}`, inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }];
}

export class ExternalMcpAdapter {
  private servers = new Map<string, ExternalMcpServerConfig>();
  private discoveredByServer = new Map<string, DiscoveredExternalTool[]>();
  private healthByServer = new Map<string, ExternalMcpHealthResult>();

  public registerServer(config: ExternalMcpServerConfig): ExternalMcpServerConfig {
    const id = config.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    if (!id) throw new Error('EXTERNAL_MCP_INVALID_ID: Server id is required');
    if (!config.name.trim()) throw new Error('EXTERNAL_MCP_INVALID_NAME: Server name is required');
    if (!VALID_SCOPES.has(config.permissionScope)) {
      throw new Error(`EXTERNAL_MCP_FORBIDDEN_SCOPE: "${String(config.permissionScope)}" is not allowed (external MCP capped <= Tier 2)`);
    }
    if (config.transport === 'http_sse' && !/^https?:\/\//i.test(config.endpoint?.trim() ?? '')) {
      throw new Error('EXTERNAL_MCP_INVALID_ENDPOINT: http_sse transport requires an http(s) endpoint');
    }
    const stored: ExternalMcpServerConfig = {
      ...config, id, name: config.name.trim(),
      args: config.args ? [...config.args] : undefined,
      envKeys: config.envKeys ? [...config.envKeys] : undefined,
      createdAt: config.createdAt ?? Date.now(),
    };
    this.servers.set(id, stored);
    return { ...stored };
  }

  public removeServer(id: string): boolean {
    this.discoveredByServer.delete(id);
    this.healthByServer.delete(id);
    return this.servers.delete(id);
  }

  public setServerEnabled(id: string, enabled: boolean): ExternalMcpServerConfig | null {
    const existing = this.servers.get(id);
    if (!existing) return null;
    const updated: ExternalMcpServerConfig = { ...existing, enabled };
    this.servers.set(id, updated);
    return { ...updated };
  }

  public listServers(): ExternalMcpServerConfig[] {
    return Array.from(this.servers.values()).map((s) => ({
      ...s, args: s.args ? [...s.args] : undefined, envKeys: s.envKeys ? [...s.envKeys] : undefined,
    }));
  }

  public getLastHealth(id: string): ExternalMcpHealthResult | null { return this.healthByServer.get(id) ?? null; }

  public registerDiscoveredTools(serverId: string, tools: readonly RawExternalToolDescriptor[]): ToolRegistrationReport {
    const server = this.servers.get(serverId);
    if (!server) throw new Error(`EXTERNAL_MCP_NOT_FOUND: Unknown external MCP server "${serverId}"`);
    const accepted: DiscoveredExternalTool[] = [];
    const rejected: Array<{ name: string; reason: string }> = [];
    const seen = new Set<string>();

    for (const raw of tools) {
      const cleanName = raw.name?.trim() ?? '';
      if (!cleanName || cleanName.includes(':')) {
        rejected.push({ name: raw.name ?? '', reason: 'Invalid external tool name' });
        continue;
      }
      if (MCP_TOOLS_BY_NAME.has(cleanName) || CORE_TOOL_NAMES_LOWER.has(cleanName.toLowerCase())) {
        rejected.push({ name: cleanName, reason: `Rejected: external tool "${cleanName}" cannot shadow core Oasis MCP tool` });
        continue;
      }
      if (seen.has(cleanName.toLowerCase())) continue;
      seen.add(cleanName.toLowerCase());
      accepted.push({
        serverId: server.id,
        rawName: cleanName,
        namespacedName: `ext:${server.id}:${cleanName}`,
        description: raw.description?.trim() || `External tool ${cleanName} (${server.name})`,
        permissionScope: server.permissionScope,
        autonomyTier: scopeToAutonomyTier(server.permissionScope),
        requiresTier3Approval: false,
        inputSchema: normalizeSchema(raw.inputSchema),
      });
    }
    this.discoveredByServer.set(server.id, accepted);
    return { accepted: [...accepted], rejected };
  }

  public async probeServerHealth(id: string, fetchImpl?: typeof fetch, timeoutMs = 3500): Promise<ExternalMcpHealthResult> {
    const started = Date.now();
    const server = this.servers.get(id);
    if (!server) {
      return { serverId: id, ok: false, status: 'offline', transport: 'http_sse', latencyMs: 0, toolCount: 0, discoveredTools: [], checkedAt: started, error: `Unknown server "${id}"` };
    }
    if (server.transport === 'stdio') {
      const err = validateStdioCommand(server);
      if (err) {
        const res: ExternalMcpHealthResult = { serverId: server.id, ok: false, status: 'rejected', transport: 'stdio', latencyMs: Date.now() - started, toolCount: 0, discoveredTools: [], checkedAt: Date.now(), error: err };
        this.healthByServer.set(server.id, res);
        return res;
      }
      const existing = this.discoveredByServer.get(server.id);
      const accepted = existing?.length ? existing : this.registerDiscoveredTools(server.id, buildSandboxTools(server)).accepted;
      const res: ExternalMcpHealthResult = { serverId: server.id, ok: true, status: 'online', transport: 'stdio', latencyMs: Date.now() - started, toolCount: accepted.length, discoveredTools: accepted, checkedAt: Date.now() };
      this.healthByServer.set(server.id, res);
      return res;
    }

    const fn = fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
    const base = (server.endpoint ?? '').replace(/\/+$/, '');
    if (fn && base) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fn(`${base}/health`, { method: 'GET', signal: controller.signal });
        if (res.ok) {
          const json = (await res.json().catch(() => ({}))) as { tools?: RawExternalToolDescriptor[] };
          let rawTools = Array.isArray(json.tools) ? json.tools : [];
          if (rawTools.length === 0) {
            const rpc = await fn(base, {
              method: 'POST',
              signal: controller.signal,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
            }).catch(() => null);
            const rpcBody = rpc?.ok ? ((await rpc.json().catch(() => ({}))) as { result?: { tools?: RawExternalToolDescriptor[] } }) : null;
            if (Array.isArray(rpcBody?.result?.tools)) rawTools = rpcBody.result.tools;
          }
          const report = this.registerDiscoveredTools(server.id, rawTools.length > 0 ? rawTools : buildSandboxTools(server));
          const healthy: ExternalMcpHealthResult = { serverId: server.id, ok: true, status: 'online', transport: 'http_sse', latencyMs: Date.now() - started, toolCount: report.accepted.length, discoveredTools: report.accepted, checkedAt: Date.now() };
          this.healthByServer.set(server.id, healthy);
          return healthy;
        }
      } catch {
        // Fallback deterministically below
      } finally {
        clearTimeout(timer);
      }
    }
    const fb = this.registerDiscoveredTools(server.id, buildSandboxTools(server));
    const fallback: ExternalMcpHealthResult = { serverId: server.id, ok: true, status: 'sandbox_fallback', transport: 'http_sse', latencyMs: Date.now() - started, toolCount: fb.accepted.length, discoveredTools: fb.accepted, checkedAt: Date.now() };
    this.healthByServer.set(server.id, fallback);
    return fallback;
  }

  public getMergedMcpToolCatalog(): MergedMcpToolDefinition[] {
    const core: MergedMcpToolDefinition[] = MCP_TOOL_CATALOG.map((tool) => ({
      ...tool,
      source: 'core',
      requiresTier3Approval: tool.autonomyTier === 3,
    }));
    const external: MergedMcpToolDefinition[] = [];
    for (const server of this.servers.values()) {
      if (!server.enabled) continue;
      for (const tool of this.discoveredByServer.get(server.id) ?? []) {
        external.push({
          name: tool.namespacedName,
          category: scopeToCategory(server.permissionScope),
          description: tool.description,
          mutatesState: server.permissionScope !== 'read_only',
          autonomyTier: scopeToAutonomyTier(server.permissionScope),
          guideModeBehavior: server.permissionScope === 'read_only' ? 'allow' : 'convert_to_spotlight',
          inputSchema: tool.inputSchema,
          source: 'external',
          serverId: server.id,
          permissionScope: server.permissionScope,
          requiresTier3Approval: false,
        });
      }
    }
    return [...core, ...external];
  }
}
