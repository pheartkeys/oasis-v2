import { MCP_COLLAB_AND_DOMAIN_TOOLS } from './mcpDomainTools';
import { MCP_SPATIAL_AND_GUIDE_TOOLS } from './mcpSpatialTools';
import type { McpToolDefinition } from './mcpTypes';

/**
 * Single Declarative Shared MCP Tool Catalog for Oasis v2 (31 canonical tools).
 * Drives BOTH `apps/desktop-electron/src/mcp/oasisMcpServer.ts` (`--mcp-stdio` + loopback HTTP/SSE)
 * and `window.__OASIS_MCP__` in `apps/web-pwa` with 100% schema & permission parity.
 */
export const MCP_TOOL_CATALOG: readonly McpToolDefinition[] = [
  ...MCP_SPATIAL_AND_GUIDE_TOOLS,
  ...MCP_COLLAB_AND_DOMAIN_TOOLS,
];

export const MCP_TOOLS_BY_NAME: ReadonlyMap<string, McpToolDefinition> = new Map(
  MCP_TOOL_CATALOG.map((t) => [t.name, t]),
);
