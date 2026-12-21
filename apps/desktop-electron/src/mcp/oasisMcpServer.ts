import http from 'node:http';
import type { AddressInfo } from 'node:net';
import readline from 'node:readline';
import {
  executeMcpToolCall,
  MCP_TOOL_CATALOG,
  type McpCallResult,
  type McpExecutionContext,
  type McpToolDefinition,
  type McpToolHandler,
} from '@oasis/shared';

export interface JsonRpcRequestMessage {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponseMessage {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface OasisMcpServerOptions {
  defaultContext?: Partial<McpExecutionContext>;
  handler?: McpToolHandler;
  name?: string;
  version?: string;
}

export interface OasisMcpHttpInfo {
  host: string;
  port: number;
  baseUrl: string;
  sseUrl: string;
  messagesUrl: string;
  toolsUrl: string;
  healthUrl: string;
}

const DEFAULT_CONTEXT: McpExecutionContext = {
  tripId: 'trip-default',
  actor: { peerId: 'mcp-agent', displayName: 'Oasis MCP Client', role: 'Organizer', archetype: 'solo_traveler' },
  executionMode: 'guide',
  targetSurface: 'client_frontstage',
};

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const MAX_BODY_BYTES = 1024 * 1024;

const defaultMcpHandler: McpToolHandler = (toolName, args, ctx) => ({
  toolName,
  args,
  tripId: ctx.tripId,
  executionMode: ctx.executionMode,
  executedAt: Date.now(),
});

function writeJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function readRequestBody(req: http.IncomingMessage, maxBytes: number): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let exceeded = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) exceeded = true;
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(exceeded ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

/**
 * Oasis v2 MCP Server backed by `@oasis/shared`'s 31-tool `MCP_TOOL_CATALOG` and
 * `executeMcpToolCall`. Supports stdio NDJSON (`--mcp-stdio`) and `127.0.0.1` HTTP/SSE.
 */
export class OasisMcpServer {
  private readonly name: string;
  private readonly version: string;
  private readonly defaultContext: McpExecutionContext;
  private readonly handler: McpToolHandler;
  private httpServer: http.Server | null = null;
  private httpInfo: OasisMcpHttpInfo | null = null;
  private sseClients = new Set<http.ServerResponse>();
  private stdioInterface: readline.Interface | null = null;

  constructor(opts: OasisMcpServerOptions = {}) {
    this.name = opts.name ?? 'oasis-v2-mcp';
    this.version = opts.version ?? '2.0.0';
    this.defaultContext = {
      ...DEFAULT_CONTEXT,
      ...opts.defaultContext,
      actor: { ...DEFAULT_CONTEXT.actor, ...(opts.defaultContext?.actor ?? {}) },
    };
    this.handler = opts.handler ?? defaultMcpHandler;
  }

  public listTools(): readonly McpToolDefinition[] {
    return MCP_TOOL_CATALOG;
  }

  public callTool(params: {
    toolName: string;
    args?: Record<string, unknown>;
    context?: Partial<McpExecutionContext>;
  }): Promise<McpCallResult> {
    const context: McpExecutionContext = {
      ...this.defaultContext,
      ...params.context,
      actor: { ...this.defaultContext.actor, ...(params.context?.actor ?? {}) },
    };
    return executeMcpToolCall({ toolName: params.toolName, args: params.args ?? {}, context, handler: this.handler });
  }

  public getServerInfo() {
    return { name: this.name, version: this.version, toolCount: MCP_TOOL_CATALOG.length, http: this.httpInfo };
  }

  public async handleJsonRpcMessage(raw: unknown): Promise<JsonRpcResponseMessage | null> {
    if (!raw || typeof raw !== 'object') {
      return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    }
    const msg = raw as Partial<JsonRpcRequestMessage>;
    const id = msg.id ?? null;
    if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } };
    }
    if (msg.method === 'notifications/initialized') return null;
    if (msg.method === 'ping') return { jsonrpc: '2.0', id, result: {} };
    if (msg.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: this.name, version: this.version } },
      };
    }
    if (msg.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOL_CATALOG.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) },
      };
    }
    if (msg.method === 'tools/call') {
      const p = (msg.params ?? {}) as { name?: unknown; arguments?: Record<string, unknown>; context?: Partial<McpExecutionContext> };
      if (typeof p.name !== 'string' || !p.name) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'tools/call requires string "name"' } };
      }
      const callResult = await this.callTool({ toolName: p.name, args: p.arguments ?? {}, context: p.context });
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(callResult) }], isError: !callResult.ok, structuredContent: callResult },
      };
    }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }

  public startStdio(
    input: NodeJS.ReadableStream = process.stdin,
    output: NodeJS.WritableStream = process.stdout,
  ): { stop: () => void } {
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    this.stdioInterface = rl;
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      void (async () => {
        try {
          const resp = await this.handleJsonRpcMessage(JSON.parse(trimmed));
          if (resp) output.write(`${JSON.stringify(resp)}\n`);
        } catch {
          output.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
        }
      })();
    });
    return {
      stop: () => {
        rl.close();
        if (this.stdioInterface === rl) this.stdioInterface = null;
      },
    };
  }

  public async startHttpSse(port = 0, host = '127.0.0.1'): Promise<OasisMcpHttpInfo> {
    if (!LOOPBACK_HOSTS.has(host)) throw new Error(`OasisMcpServer refuses non-loopback host "${host}"`);
    if (this.httpInfo) return this.httpInfo;

    const bindHost = '127.0.0.1';
    this.httpServer = http.createServer((req, res) => void this.handleHttpRequest(req, res));
    await new Promise<void>((resolve, reject) => {
      this.httpServer!.once('error', reject);
      this.httpServer!.listen(port, bindHost, () => {
        this.httpServer!.off('error', reject);
        resolve();
      });
    });

    const addr = this.httpServer.address() as AddressInfo;
    const baseUrl = `http://${bindHost}:${addr.port}`;
    this.httpInfo = {
      host: bindHost,
      port: addr.port,
      baseUrl,
      sseUrl: `${baseUrl}/mcp/sse`,
      messagesUrl: `${baseUrl}/mcp/messages`,
      toolsUrl: `${baseUrl}/mcp/tools`,
      healthUrl: `${baseUrl}/health`,
    };
    return this.httpInfo;
  }

  private async handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && pathname === '/health') {
      return writeJson(res, 200, { ok: true, name: this.name, version: this.version, toolCount: MCP_TOOL_CATALOG.length });
    }
    if (req.method === 'GET' && pathname === '/mcp/tools') {
      return writeJson(res, 200, { tools: MCP_TOOL_CATALOG });
    }
    if (req.method === 'GET' && pathname === '/mcp/sse') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('event: endpoint\ndata: /mcp/messages\n\n');
      this.sseClients.add(res);
      req.on('close', () => this.sseClients.delete(res));
      return;
    }
    if (req.method === 'POST' && pathname === '/mcp/messages') {
      const body = await readRequestBody(req, MAX_BODY_BYTES);
      if (body === null) return writeJson(res, 413, { ok: false, error: 'payload_too_large' });
      try {
        const response = await this.handleJsonRpcMessage(JSON.parse(body));
        if (!response) return writeJson(res, 202, { accepted: true });
        const payload = JSON.stringify(response);
        for (const client of this.sseClients) client.write(`event: message\ndata: ${payload}\n\n`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(payload);
      } catch {
        writeJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      }
      return;
    }
    writeJson(res, 404, { ok: false, error: 'not_found' });
  }

  public async stop(): Promise<void> {
    this.stdioInterface?.close();
    this.stdioInterface = null;
    for (const client of this.sseClients) {
      try {
        client.end();
      } catch {
        // ignore closed streams
      }
    }
    this.sseClients.clear();
    const srv = this.httpServer;
    this.httpServer = null;
    this.httpInfo = null;
    if (srv) await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}
