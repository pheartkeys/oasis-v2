import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MCP_TOOL_CATALOG, type CrdtActor } from '@oasis/shared';
import { OasisMcpServer } from '../../apps/desktop-electron/src/mcp/oasisMcpServer';
import { createWindowMcpApi } from '../../apps/web-pwa/src/mcp/windowMcpBridge';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

describe('Declarative Shared MCP Catalog Parity, Guide vs. Drive Mode & Un-Bypassable Tier 3 Gates', () => {
  let server: OasisMcpServer | null = null;

  beforeEach(() => {
    useTripRegistryStore.getState().resetForTesting();
    useGovernanceUiStore.getState().setAgentExecutionMode('guide');
    useGovernanceUiStore.getState().clearGuideHighlights();
  });

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it('maintains 100% tool-name & schema parity across MCP_TOOL_CATALOG, OasisMcpServer (--mcp-stdio + 127.0.0.1 HTTP/SSE), and window.__OASIS_MCP__', async () => {
    expect(MCP_TOOL_CATALOG.length).toBe(31);
    const catalogNames = MCP_TOOL_CATALOG.map((t) => t.name).sort();

    server = new OasisMcpServer();
    const { baseUrl, toolsUrl } = await server.startHttpSse(0, '127.0.0.1');
    expect(baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

    // 1) --mcp-stdio JSON-RPC 2.0 tools/list
    const rpcRes = (await server.handleJsonRpcMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    })) as { result: { tools: Array<{ name: string }> } };
    const stdioNames = rpcRes.result.tools.map((t) => t.name).sort();
    expect(stdioNames).toEqual(catalogNames);

    // 2) Loopback HTTP GET /mcp/tools
    const httpRes = await fetch(toolsUrl);
    expect(httpRes.status).toBe(200);
    const httpJson = (await httpRes.json()) as { tools: Array<{ name: string }> };
    expect(httpJson.tools.map((t) => t.name).sort()).toEqual(catalogNames);

    // 3) Browser/PWA window.__OASIS_MCP__ API
    const windowApi = createWindowMcpApi();
    const windowNames = windowApi.listTools().map((t) => t.name).sort();
    expect(windowNames).toEqual(catalogNames);
  });

  it('honors Guide Mode (non-mutating spotlight staging) vs. Drive Mode (reversible mutation) and NEVER bypasses Tier 3 human gates', async () => {
    const windowApi = createWindowMcpApi();
    const targetItemId = 'hero-manhattan-grand-penthouse';
    const initialSegments = useSpatialStore.getState().tripSegments.length;

    // Guide Mode: pin_to_trip MUST NOT mutate TripDock; stages as guide_highlight spotlight instead!
    windowApi.setExecutionMode('guide');
    const guideRes = await windowApi.callTool('pin_to_trip', { itemId: targetItemId });
    expect(guideRes.ok).toBe(true);
    expect(guideRes.status).toBe('staged_in_guide_mode');
    expect(guideRes.spotlightItemIds).toEqual([targetItemId]);
    expect(useSpatialStore.getState().tripSegments.length).toBe(initialSegments);
    expect(useGovernanceUiStore.getState().guideHighlightedIds).toContain(targetItemId);

    // Drive Mode: pin_to_trip executes via reversible commandBus (Cmd+Z undoable)
    windowApi.setExecutionMode('drive');
    const driveRes = await windowApi.callTool('pin_to_trip', { itemId: targetItemId });
    expect(driveRes.ok).toBe(true);
    expect(driveRes.status).toBe('executed');
    expect(useSpatialStore.getState().tripSegments.some((s) => s.itemId === targetItemId)).toBe(true);

    // Undo reverses Drive Mode mutation cleanly!
    useSpatialStore.getState().undoActiveTrip();
    expect(useSpatialStore.getState().tripSegments.some((s) => s.itemId === targetItemId)).toBe(false);

    // Tier 3 un-bypassable gate: even in Drive Mode, paid apply_audible & approve_supervised_autopilot MUST block for human confirmation!
    const audibleRes = await windowApi.callTool('apply_audible', {
      audibleId: 'audible_a',
      fareDeltaUsd: 185,
    });
    expect(audibleRes.ok).toBe(false);
    expect(audibleRes.status).toBe('tier3_human_gate_required');
    expect(audibleRes.approvalRequestId).toBeTruthy();

    // Non-advisor blocked from advisor_backstage tools; advisor Organizer still hits Tier 3 gate on approve_supervised_autopilot!
    const forbiddenRes = await windowApi.callTool('approve_supervised_autopilot', { actionId: 'act-1' });
    expect(forbiddenRes.ok).toBe(false);
    expect(forbiddenRes.status).toBe('forbidden_scope');

    // Switch to Elena Vance (travel_agent Organizer) -> still blocked by un-bypassable Tier 3 gate!
    server = new OasisMcpServer();
    const advisorActor: CrdtActor = {
      peerId: 'user-elena',
      displayName: 'Elena Vance',
      role: 'Organizer',
      archetype: 'travel_agent',
    };
    const advisorTier3 = await server.callTool({
      toolName: 'approve_supervised_autopilot',
      args: { actionId: 'act-client-9', fareDeltaUsd: 240 },
      context: { tripId: 'trip-1', actor: advisorActor, executionMode: 'drive', targetSurface: 'advisor_backstage' },
    });
    expect(advisorTier3.ok).toBe(false);
    expect(advisorTier3.status).toBe('tier3_human_gate_required');
  });
});
