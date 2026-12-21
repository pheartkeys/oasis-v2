import { ipcMain } from 'electron';
import type { McpExecutionContext } from '@oasis/shared';
import type { OasisMcpServer } from './oasisMcpServer';

export interface RegisterMcpIpcHandlersParams {
  mcpServer: OasisMcpServer;
}

export interface McpCallToolIpcRequest {
  toolName: string;
  args?: Record<string, unknown>;
  context?: Partial<McpExecutionContext>;
}

/**
 * Registers Electron IPC handlers bridging the renderer to `OasisMcpServer`:
 *  - `oasis:mcp:listTools`
 *  - `oasis:mcp:callTool`
 *  - `oasis:mcp:getServerInfo`
 */
export function registerMcpIpcHandlers({ mcpServer }: RegisterMcpIpcHandlersParams): void {
  ipcMain.handle('oasis:mcp:listTools', () => {
    return mcpServer.listTools();
  });

  ipcMain.handle('oasis:mcp:callTool', async (_event, req: McpCallToolIpcRequest) => {
    if (!req || typeof req.toolName !== 'string' || !req.toolName.trim()) {
      return {
        ok: false,
        toolName: '',
        status: 'validation_error',
        message: 'toolName is required',
      };
    }
    return mcpServer.callTool({
      toolName: req.toolName,
      args: req.args ?? {},
      context: req.context,
    });
  });

  ipcMain.handle('oasis:mcp:getServerInfo', () => {
    return mcpServer.getServerInfo();
  });
}
