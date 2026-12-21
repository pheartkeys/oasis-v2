import fs from 'node:fs';
import path from 'node:path';
import type { BrowserWindow as ElectronBrowserWindow } from 'electron';
import {
  distillRawHtmlForScout,
  type DistilledDomPayload,
  type SubTriggerId,
} from '@oasis/shared';

export const SCOUT_PARTITION = 'persist:oasis-scout-bot';

const BLOCKED_PROTOCOLS = new Set(['file:', 'javascript:', 'data:', 'about:']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);
const CHECKOUT_PATH_RE = /\/(checkout|payment|billing|confirm-order)(?:\/|$|[-_])|\/pay(?:\/|$|[-_])/i;

export interface SafeUrlCheckResult {
  safe: boolean;
  reason?: string;
}

export interface ScoutBotComputerOptions {
  userDataDir: string;
  timeoutMs?: number;
}

export interface ScoutInspectParams {
  itemId: string;
  url: string;
  subTriggers?: SubTriggerId[];
  rawHtmlOverride?: string;
}

export interface ScoutInspectResult {
  ok: boolean;
  distilled?: DistilledDomPayload;
  screenshotDataUrl?: string;
  error?: string;
}

export interface ScoutComputerStatus {
  hasWindow: boolean;
  humanAssistVisible: boolean;
  humanAssistPending: boolean;
  workspaceDir: string;
  lastUrl: string | null;
}

function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1' || host.endsWith('.local')) {
    return true;
  }
  return /^(127|10)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

function isCheckoutOrPaymentTarget(parsed: URL): string | null {
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'stripe.com' || host.endsWith('.stripe.com') || host.startsWith('checkout.') || host.includes('.checkout.')) {
    return `Blocked payment/checkout host: ${host}`;
  }
  if (CHECKOUT_PATH_RE.test(parsed.pathname)) {
    return `Blocked payment/checkout path: ${parsed.pathname}`;
  }
  return null;
}

/** Validates that a target URL is safe for read-only Scout Workbot inspection. */
export function isSafeScoutUrl(rawUrl: string): SafeUrlCheckResult {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { safe: false, reason: 'URL must be a non-empty string' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { safe: false, reason: 'Invalid URL syntax' };
  }
  const protocol = parsed.protocol.toLowerCase();
  if (BLOCKED_PROTOCOLS.has(protocol)) return { safe: false, reason: `Blocked unsafe protocol: ${protocol}` };
  if (protocol !== 'http:' && protocol !== 'https:') return { safe: false, reason: `Unsupported protocol: ${protocol}` };
  if (isPrivateOrLocalHost(parsed.hostname)) return { safe: false, reason: `Blocked loopback or private host: ${parsed.hostname}` };
  const paymentBlock = isCheckoutOrPaymentTarget(parsed);
  if (paymentBlock) return { safe: false, reason: paymentBlock };
  return { safe: true };
}

/**
 * Sandboxed Electron Scout Workbot Computer:
 *  - Lazily instantiates a hidden `persist:oasis-scout-bot` BrowserWindow on first live inspection.
 *  - Enforces URL allow-list, checkout/payment request cancellation, and 12s load timeout.
 *  - Never attempts CAPTCHA/WAF bypass; exposes `setHumanAssistVisible(true)` for user takeover.
 */
export class ScoutBotComputer {
  private readonly workspaceDir: string;
  private readonly timeoutMs: number;
  private win: ElectronBrowserWindow | null = null;
  private humanAssistVisible = false;
  private humanAssistPending = false;
  private lastUrl: string | null = null;

  constructor(options: ScoutBotComputerOptions) {
    this.workspaceDir = path.join(path.resolve(options.userDataDir), 'scout-workspace');
    this.timeoutMs = options.timeoutMs ?? 12_000;
  }

  private async ensureWindow(): Promise<ElectronBrowserWindow> {
    if (this.win && !this.win.isDestroyed()) return this.win;
    fs.mkdirSync(this.workspaceDir, { recursive: true, mode: 0o700 });
    const { BrowserWindow } = await import('electron');
    const win = new BrowserWindow({
      show: false,
      width: 1080,
      height: 760,
      title: 'Oasis Scout Workbot',
      webPreferences: {
        partition: SCOUT_PARTITION,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
      },
    });

    win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
      const method = (details.method || 'GET').toUpperCase();
      let protocol = '';
      try {
        protocol = new URL(details.url).protocol.toLowerCase();
      } catch {
        callback({ cancel: true });
        return;
      }
      if (protocol === 'file:' || protocol === 'javascript:' || protocol === 'about:') {
        callback({ cancel: true });
        return;
      }
      if (protocol === 'data:' && (details.resourceType === 'mainFrame' || method !== 'GET')) {
        callback({ cancel: true });
        return;
      }
      const check = isSafeScoutUrl(details.url);
      if ((MUTATING_METHODS.has(method) || details.resourceType === 'mainFrame') && !check.safe) {
        callback({ cancel: true });
        return;
      }
      callback({ cancel: false });
    });

    win.on('show', () => { this.humanAssistVisible = true; });
    win.on('hide', () => { this.humanAssistVisible = false; });
    win.on('closed', () => {
      this.win = null;
      this.humanAssistVisible = false;
    });
    this.win = win;
    return win;
  }

  public async inspectUrl(params: ScoutInspectParams): Promise<ScoutInspectResult> {
    const urlCheck = isSafeScoutUrl(params.url);
    if (!urlCheck.safe) return { ok: false, error: urlCheck.reason ?? 'Blocked unsafe Scout URL' };
    this.lastUrl = params.url;

    if (typeof params.rawHtmlOverride === 'string') {
      const distilled = distillRawHtmlForScout({
        rawHtml: params.rawHtmlOverride,
        sourceUrl: params.url,
        subTriggers: params.subTriggers,
      });
      this.humanAssistPending = distilled.requiresHumanAssist;
      return { ok: true, distilled };
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const win = await this.ensureWindow();
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Scout load timed out after ${this.timeoutMs}ms`)), this.timeoutMs);
      });
      await Promise.race([win.loadURL(params.url), timeoutPromise]);

      const rawHtml = (await win.webContents.executeJavaScript(
        'document.documentElement ? document.documentElement.outerHTML : ""',
        true,
      )) as string;

      let screenshotDataUrl: string | undefined;
      try {
        const img = await win.webContents.capturePage();
        screenshotDataUrl = img.resize({ width: 480 }).toDataURL();
      } catch {
        screenshotDataUrl = undefined;
      }

      const distilled = distillRawHtmlForScout({
        rawHtml: typeof rawHtml === 'string' ? rawHtml : '',
        sourceUrl: params.url,
        subTriggers: params.subTriggers,
      });
      this.humanAssistPending = distilled.requiresHumanAssist;
      return { ok: true, distilled, screenshotDataUrl };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  public setHumanAssistVisible(visible: boolean): { visible: boolean; active: boolean } {
    if (!this.win || this.win.isDestroyed()) {
      this.humanAssistVisible = false;
      return { visible: false, active: false };
    }
    if (visible) {
      this.win.show();
      this.win.focus();
      this.humanAssistVisible = true;
    } else {
      this.win.hide();
      this.humanAssistVisible = false;
    }
    return { visible: this.humanAssistVisible, active: true };
  }

  public getStatus(): ScoutComputerStatus {
    const hasWindow = Boolean(this.win && !this.win.isDestroyed());
    return {
      hasWindow,
      humanAssistVisible: hasWindow && this.humanAssistVisible,
      humanAssistPending: this.humanAssistPending,
      workspaceDir: this.workspaceDir,
      lastUrl: this.lastUrl,
    };
  }

  public destroy(): void {
    if (this.win) {
      try {
        if (!this.win.isDestroyed()) this.win.destroy();
      } catch {
        // Ignore already-destroyed window
      }
      this.win = null;
    }
    this.humanAssistVisible = false;
    this.humanAssistPending = false;
  }
}
