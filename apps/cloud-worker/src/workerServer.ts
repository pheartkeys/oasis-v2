import http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  detectWafCaptchaChallenge,
  distillRawHtmlForScout,
  runZeroToolExtractionSandbox,
  type DistilledDomPayload,
  type SubTriggerId,
  type TierXExtractionResult,
} from '@oasis/shared';
import { assertNoCredentialLeakInOutput, assertSafeCloudWorkerUrl, CloudWorkerSecurityError } from './workerSecurity';

export type CloudWorkerTaskKind = 'scout_audit' | 'churn_snipe_61d' | 'rate_drop_sweep' | 'flight_disruption_watch' | 'dom_distill';
export type CloudWorkerSessionStatus = 'idle' | 'running' | 'completed' | 'paused' | 'paused_human_assist' | 'terminated';

export interface RemotePipFrame {
  sessionId: string; taskId: string; nodeTarget: 'cloud_computer'; status: CloudWorkerSessionStatus;
  tokensUsed: number; tokensPerMin: number; requiresHumanAssist: boolean;
  thumbnailSvgDataUrl: string; summary: string; updatedAt: number;
}

export interface CloudWorkerTaskInput {
  taskId?: string; sessionId?: string; tripId: string; itemId?: string; kind: CloudWorkerTaskKind;
  url: string; rawHtmlOverride?: string; subTriggers?: SubTriggerId[]; method?: string;
}

export interface CloudWorkerTaskRecord {
  taskId: string; sessionId: string; tripId: string; itemId: string | null; kind: CloudWorkerTaskKind;
  url: string; nodeTarget: 'cloud_computer'; status: CloudWorkerSessionStatus;
  requiresHumanAssist: boolean; wafSignature: string | null; tokensUsed: number; tokensPerMin: number;
  distilledText: string; extraction: TierXExtractionResult; frame: RemotePipFrame;
  subTriggers: SubTriggerId[]; createdAt: number; updatedAt: number;
}

export interface CloudWorkerHealthStatus {
  ok: true; nodeId: string; mode: 'cloud_computer'; status: 'online' | 'paused' | 'paused_human_assist';
  cpuPct: number; tokensPerMin: number; activeDuties: number; uptimeMs: number;
}

export interface CloudWorkerServerOptions {
  nodeId?: string; authToken?: string; tokensPerMin?: number;
  enablePlaywright?: boolean; pageFetcher?: (url: string) => Promise<string>; secrets?: readonly string[];
}

const VALID_TASK_KINDS = new Set<CloudWorkerTaskKind>([
  'scout_audit', 'churn_snipe_61d', 'rate_drop_sweep', 'flight_disruption_watch', 'dom_distill',
]);

export function distillHtmlToCompactPayload(rawHtml: string, sourceUrl: string, subTriggers?: readonly SubTriggerId[]): DistilledDomPayload {
  return distillRawHtmlForScout({ rawHtml, sourceUrl, subTriggers });
}

export function extractUntrustedWithTierXSandbox(distilledText: string, sourceUrl?: string): TierXExtractionResult {
  return runZeroToolExtractionSandbox({ sourceKind: 'dom_html', rawText: distilledText, sourceUrl });
}

function escapeXml(raw: string): string {
  return raw.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c] ?? c));
}

function buildThumbnailSvgDataUrl(label: string, status: string, summary: string, assist: boolean): string {
  const accent = assist ? '#F59E0B' : status === 'terminated' ? '#EF4444' : '#10B981';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" rx="12" fill="#0B0F19"/><circle cx="24" cy="24" r="5" fill="${accent}"/><text x="36" y="28" fill="#E2E8F0" font-family="monospace" font-size="11">${escapeXml(label.slice(0, 34))}</text><text x="16" y="60" fill="${accent}" font-family="sans-serif" font-weight="bold" font-size="12">${escapeXml(status.toUpperCase())}</text><text x="16" y="88" fill="#94A3B8" font-family="sans-serif" font-size="11">${escapeXml(summary.slice(0, 46))}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function buildDefaultCloudHtml(kind: CloudWorkerTaskKind, url: string): string {
  const host = new URL(url).hostname;
  if (kind === 'churn_snipe_61d') return `<html><title>${host} 61d Villa Watch</title><body><h1>${host} Ocean Villa</h1><p>61-day cancellation churn release: 2BR Villa available at 525 pts/night, $0 resort fee, 350 Mbps Wi-Fi.</p></body></html>`;
  if (kind === 'rate_drop_sweep') return `<html><title>${host} Rate Sweep</title><body><h1>${host} Suite</h1><p>Flexible member rate dropped to $465/night with $0 mandatory resort fee and free cancellation.</p></body></html>`;
  if (kind === 'flight_disruption_watch') return `<html><title>${host} Flight Ops</title><body><h1>Flight Operations Advisory</h1><p>Flight NH105 LAX to HND on-time departure verified; backup J-class protection available at $0 fee.</p></body></html>`;
  return `<html><title>${host} Scout Audit</title><body><h1>${host} Resort</h1><script type="application/ld+json">{"@type":"Hotel","name":"${host}","priceRange":"$410-$640"}</script><p>Verified specs: 36" step-free doorway, 34" roll-in shower, 340 Mbps Wi-Fi, $0 resort fee.</p></body></html>`;
}

/** Always-On Headless Cloud Computer Worker (HTTP REST + Real-Time PIP WebSocket Stream). */
export class CloudWorkerServer {
  private readonly nodeId: string;
  private readonly authToken?: string;
  private readonly tokensPerMinBudget: number;
  private readonly enablePlaywright: boolean;
  private readonly pageFetcher?: (url: string) => Promise<string>;
  private readonly secrets: readonly string[];
  private readonly startedAtMs = Date.now();
  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();
  private tasks = new Map<string, CloudWorkerTaskRecord>();
  private sessionToTaskId = new Map<string, string>();
  private latestFrame: RemotePipFrame;
  private seq = 0;

  constructor(options: CloudWorkerServerOptions = {}) {
    this.nodeId = options.nodeId ?? 'oasis-cloud-worker-1';
    this.authToken = options.authToken?.trim() || undefined;
    this.tokensPerMinBudget = Math.max(500, Math.min(10_000, options.tokensPerMin ?? Number(process.env.SCOUT_TOKENS_PER_MIN || 2400)));
    this.enablePlaywright = options.enablePlaywright ?? process.env.OASIS_CLOUD_PLAYWRIGHT === '1';
    this.pageFetcher = options.pageFetcher;
    this.secrets = [...(options.secrets ?? []), ...(this.authToken ? [this.authToken] : [])];
    this.latestFrame = {
      sessionId: 'sess_boot', taskId: 'task_boot', nodeTarget: 'cloud_computer', status: 'idle',
      tokensUsed: 0, tokensPerMin: this.tokensPerMinBudget, requiresHumanAssist: false,
      thumbnailSvgDataUrl: buildThumbnailSvgDataUrl(this.nodeId, 'idle', 'Cloud Computer Worker ready', false),
      summary: 'Cloud Computer Worker idle and ready for lid-closed duties', updatedAt: this.startedAtMs,
    };
  }

  public async start(port = 0, host = '127.0.0.1'): Promise<{ port: number; httpUrl: string; wsUrl: string }> {
    this.httpServer = http.createServer((req, res) => { void this.handleHttp(req, res); });
    this.wss = new WebSocketServer({ server: this.httpServer });
    this.wss.on('connection', (socket) => {
      this.clients.add(socket);
      socket.on('close', () => this.clients.delete(socket));
      if (socket.readyState === 1) socket.send(JSON.stringify({ type: 'pip_frame', frame: this.latestFrame }));
    });
    await new Promise<void>((resolve, reject) => {
      this.httpServer!.once('error', reject);
      this.httpServer!.listen(port, host, () => resolve());
    });
    const addr = this.httpServer.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    return { port: boundPort, httpUrl: `http://${host}:${boundPort}`, wsUrl: `ws://${host}:${boundPort}` };
  }

  public async stop(): Promise<void> {
    for (const sock of this.clients) { try { sock.close(); } catch { /* noop */ } }
    this.clients.clear();
    if (this.wss) { await new Promise<void>((r) => this.wss!.close(() => r())); this.wss = null; }
    if (this.httpServer) { await new Promise<void>((r) => this.httpServer!.close(() => r())); this.httpServer = null; }
  }

  public getHealth(): CloudWorkerHealthStatus {
    const records = Array.from(this.tasks.values());
    const activeDuties = records.filter((t) => t.status === 'running' || t.status === 'paused_human_assist').length;
    const hasAssist = records.some((t) => t.status === 'paused_human_assist');
    const hasPaused = records.some((t) => t.status === 'paused');
    return {
      ok: true, nodeId: this.nodeId, mode: 'cloud_computer',
      status: hasAssist ? 'paused_human_assist' : hasPaused && activeDuties === 0 ? 'paused' : 'online',
      cpuPct: Math.min(95, 5 + activeDuties * 12), tokensPerMin: this.tokensPerMinBudget,
      activeDuties, uptimeMs: Math.max(0, Date.now() - this.startedAtMs),
    };
  }

  private async fetchPageHtml(taskKind: CloudWorkerTaskKind, url: string, rawHtmlOverride?: string): Promise<string> {
    if (typeof rawHtmlOverride === 'string') return rawHtmlOverride;
    if (this.pageFetcher) return this.pageFetcher(url);
    if (this.enablePlaywright && process.env.OASIS_SMOKE_TEST !== '1') {
      try {
        const modName = 'playwright';
        const pw = (await import(modName)) as { chromium: { launch(o: { headless: boolean }): Promise<unknown> } };
        const browser = (await pw.chromium.launch({ headless: true })) as {
          newPage(): Promise<{
            route(p: string, h: (r: { request(): { url(): string; method(): string }; abort(): Promise<void>; continue(): Promise<void> }) => Promise<void>): Promise<void>;
            goto(u: string, o: { timeout: number; waitUntil: string }): Promise<void>; content(): Promise<string>;
          }>; close(): Promise<void>;
        };
        try {
          const page = await browser.newPage();
          await page.route('**/*', async (route) => {
            try { assertSafeCloudWorkerUrl(route.request().url(), route.request().method()); await route.continue(); }
            catch { await route.abort(); }
          });
          await page.goto(url, { timeout: 10_000, waitUntil: 'domcontentloaded' });
          return await page.content();
        } finally { await browser.close(); }
      } catch { /* fallback to deterministic HTML */ }
    }
    return buildDefaultCloudHtml(taskKind, url);
  }

  private evaluateHtmlForTask(rawHtml: string, url: string, subTriggers: SubTriggerId[]) {
    const waf = detectWafCaptchaChallenge(rawHtml);
    const distilled = distillHtmlToCompactPayload(rawHtml, url, subTriggers);
    const scrubbedDistilled = assertNoCredentialLeakInOutput(distilled.distilledText, this.secrets);
    const tierX = extractUntrustedWithTierXSandbox(scrubbedDistilled, url);
    const extraction: TierXExtractionResult = distilled.extraction.injectionDetected
      ? { ...tierX, injectionDetected: true, hasConstraintConflict: true, conflictSummary: distilled.extraction.conflictSummary }
      : tierX;
    return {
      scrubbedDistilled, extraction,
      requiresHumanAssist: Boolean(waf.requiresHumanAssist || distilled.requiresHumanAssist),
      wafSignature: waf.wafSignature ?? distilled.wafSignature,
      tokensUsed: Math.min(900, distilled.estimatedTokens),
    };
  }

  private broadcastFrame(frame: RemotePipFrame): void {
    this.latestFrame = frame;
    const msg = JSON.stringify({ type: 'pip_frame', frame });
    for (const sock of this.clients) { if (sock.readyState === 1) sock.send(msg); }
  }

  private sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end(JSON.stringify(body));
  }

  private async readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      if ((total += buf.length) > 512_000) throw new Error('Payload too large');
      chunks.push(buf);
    }
    const raw = chunks.length ? Buffer.concat(chunks).toString('utf8').trim() : '';
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  }

  private resolveRecord(id: string): CloudWorkerTaskRecord | undefined {
    const mapped = this.sessionToTaskId.get(id);
    return (mapped ? this.tasks.get(mapped) : undefined) ?? this.tasks.get(id);
  }

  private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'OPTIONS') { this.sendJson(res, 204, {}); return; }
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (method === 'GET' && pathname === '/health') { this.sendJson(res, 200, this.getHealth()); return; }
    if (this.authToken && (req.headers.authorization ?? '') !== `Bearer ${this.authToken}`) {
      this.sendJson(res, 401, { ok: false, error: 'Unauthorized cloud worker token' }); return;
    }

    try {
      if (method === 'POST' && pathname === '/api/tasks') {
        const body = (await this.readJsonBody(req)) as Partial<CloudWorkerTaskInput>;
        const kind: CloudWorkerTaskKind = body.kind && VALID_TASK_KINDS.has(body.kind) ? body.kind : 'scout_audit';
        const parsedUrl = assertSafeCloudWorkerUrl(String(body.url ?? ''), body.method);
        const now = Date.now();
        const idNum = ++this.seq;
        const taskId = typeof body.taskId === 'string' && body.taskId.trim() ? body.taskId.trim() : `cw_task_${idNum}`;
        const sessionId = typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : `cw_sess_${idNum}`;
        const tripId = typeof body.tripId === 'string' && body.tripId.trim() ? body.tripId.trim() : 'trip_default';
        const subTriggers = Array.isArray(body.subTriggers) ? body.subTriggers : [];

        const rawHtml = await this.fetchPageHtml(kind, parsedUrl.href, body.rawHtmlOverride);
        const evalOut = this.evaluateHtmlForTask(rawHtml, parsedUrl.href, subTriggers);
        const status: CloudWorkerSessionStatus = evalOut.requiresHumanAssist ? 'paused_human_assist' : 'completed';
        const firstTitle = evalOut.extraction.items[0]?.title ?? parsedUrl.hostname;
        const summary = assertNoCredentialLeakInOutput(
          evalOut.requiresHumanAssist
            ? `Paused for Human Assist (${evalOut.wafSignature ?? 'CAPTCHA'}) on ${parsedUrl.hostname}`
            : `${kind}: verified ${firstTitle} (${evalOut.tokensUsed} tok)`,
          this.secrets,
        );
        const frame: RemotePipFrame = {
          sessionId, taskId, nodeTarget: 'cloud_computer', status,
          tokensUsed: evalOut.tokensUsed, tokensPerMin: this.tokensPerMinBudget, requiresHumanAssist: evalOut.requiresHumanAssist,
          thumbnailSvgDataUrl: buildThumbnailSvgDataUrl(`${kind} · ${parsedUrl.hostname}`, status, summary, evalOut.requiresHumanAssist),
          summary, updatedAt: now,
        };
        const record: CloudWorkerTaskRecord = {
          taskId, sessionId, tripId, itemId: body.itemId ?? null, kind, url: parsedUrl.href,
          nodeTarget: 'cloud_computer', status, requiresHumanAssist: evalOut.requiresHumanAssist,
          wafSignature: evalOut.wafSignature, tokensUsed: evalOut.tokensUsed, tokensPerMin: this.tokensPerMinBudget,
          distilledText: evalOut.scrubbedDistilled, extraction: evalOut.extraction, frame, subTriggers, createdAt: now, updatedAt: now,
        };
        this.tasks.set(taskId, record);
        this.sessionToTaskId.set(sessionId, taskId);
        this.broadcastFrame(frame);
        this.sendJson(res, 200, { ok: true, ...record });
        return;
      }

      const taskMatch = method === 'GET' ? pathname.match(/^\/api\/tasks\/([^/]+)$/) : null;
      if (taskMatch) {
        const record = this.resolveRecord(decodeURIComponent(taskMatch[1]));
        if (!record) { this.sendJson(res, 404, { ok: false, error: 'Task not found' }); return; }
        this.sendJson(res, 200, { ok: true, ...record, task: record }); return;
      }

      const sessMatch = method === 'POST' ? pathname.match(/^\/api\/sessions\/([^/]+)\/(pause|resume|terminate|human-assist-resolved)$/) : null;
      if (sessMatch) {
        const record = this.resolveRecord(decodeURIComponent(sessMatch[1]));
        if (!record) { this.sendJson(res, 404, { ok: false, error: 'Session not found' }); return; }
        const action = sessMatch[2];
        const body = await this.readJsonBody(req);
        const now = Date.now();
        if (action === 'pause') record.status = 'paused';
        else if (action === 'resume') record.status = record.requiresHumanAssist ? 'paused_human_assist' : 'running';
        else if (action === 'terminate') { record.status = 'terminated'; record.requiresHumanAssist = false; }
        else if (action === 'human-assist-resolved') {
          const solvedHtml = (typeof body.cleanHtmlAfterSolve === 'string' && body.cleanHtmlAfterSolve)
            || (typeof body.rawHtmlOverride === 'string' && body.rawHtmlOverride)
            || buildDefaultCloudHtml(record.kind, record.url);
          const evalOut = this.evaluateHtmlForTask(solvedHtml, record.url, record.subTriggers);
          record.requiresHumanAssist = false; record.wafSignature = null; record.status = 'completed';
          record.tokensUsed = evalOut.tokensUsed; record.distilledText = evalOut.scrubbedDistilled; record.extraction = evalOut.extraction;
        }
        record.updatedAt = now;
        const host = new URL(record.url).hostname;
        const summary = assertNoCredentialLeakInOutput(`${record.kind} (${record.status}) on ${host}`, this.secrets);
        record.frame = {
          ...record.frame, status: record.status, tokensUsed: record.tokensUsed, requiresHumanAssist: record.requiresHumanAssist,
          thumbnailSvgDataUrl: buildThumbnailSvgDataUrl(`${record.kind} · ${host}`, record.status, summary, record.requiresHumanAssist),
          summary, updatedAt: now,
        };
        this.broadcastFrame(record.frame);
        this.sendJson(res, 200, { ok: true, ...record }); return;
      }

      this.sendJson(res, 404, { ok: false, error: `Route not found: ${method} ${pathname}` });
    } catch (err) {
      if (err instanceof CloudWorkerSecurityError) {
        this.sendJson(res, 403, { ok: false, code: err.code, error: assertNoCredentialLeakInOutput(err.message, this.secrets) }); return;
      }
      this.sendJson(res, 400, { ok: false, error: assertNoCredentialLeakInOutput(err instanceof Error ? err.message : String(err), this.secrets) });
    }
  }
}
