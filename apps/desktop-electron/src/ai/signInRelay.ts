import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface SignInCallbackPayload {
  code: string;
  state: string;
  receivedAt: number;
}

export interface StartedSignInRelay {
  callbackUrl: string;
  state: string;
  waitForCallback: (timeoutMs?: number) => Promise<SignInCallbackPayload>;
  stop: () => Promise<void>;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Ephemeral `127.0.0.1`-only OAuth loopback relay with cryptographic 32-byte hex `state`
 * nonce verified via `crypto.timingSafeEqual`. Rejects missing/tampered `state` with HTTP 400.
 */
export class LoopbackSignInRelay {
  public readonly state: string;
  private server: http.Server | null = null;
  private _callbackUrl = '';
  private resolvedPayload: SignInCallbackPayload | null = null;
  private waiters: Array<{
    resolve: (payload: SignInCallbackPayload) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout | null;
  }> = [];

  constructor() {
    this.state = crypto.randomBytes(32).toString('hex');
  }

  public get callbackUrl(): string {
    return this._callbackUrl;
  }

  public async start(): Promise<StartedSignInRelay> {
    if (this.server) {
      return {
        callbackUrl: this._callbackUrl,
        state: this.state,
        waitForCallback: (timeoutMs) => this.waitForCallback(timeoutMs),
        stop: () => this.stop(),
      };
    }

    this.server = http.createServer((req, res) => {
      this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(0, '127.0.0.1', () => {
        this.server!.off('error', reject);
        resolve();
      });
    });

    const addr = this.server.address() as AddressInfo | null;
    if (!addr) {
      await this.stop();
      throw new Error('Failed to bind LoopbackSignInRelay on 127.0.0.1');
    }
    this._callbackUrl = `http://127.0.0.1:${addr.port}/oauth/callback`;

    return {
      callbackUrl: this._callbackUrl,
      state: this.state,
      waitForCallback: (timeoutMs) => this.waitForCallback(timeoutMs),
      stop: () => this.stop(),
    };
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const parsed = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (req.method !== 'GET' || parsed.pathname !== '/oauth/callback') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'not_found' }));
      return;
    }

    const incomingState = parsed.searchParams.get('state') ?? '';
    const code = parsed.searchParams.get('code') ?? '';

    if (!incomingState || !timingSafeStringEqual(incomingState, this.state)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'invalid_state' }));
      return;
    }

    if (!code) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'missing_code' }));
      return;
    }

    const payload: SignInCallbackPayload = {
      code,
      state: incomingState,
      receivedAt: Date.now(),
    };
    this.resolvedPayload = payload;

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><body><h2>Oasis Sign-In Complete</h2><p>You may close this tab and return to Oasis.</p></body></html>',
    );

    const pending = this.waiters.splice(0, this.waiters.length);
    for (const w of pending) {
      if (w.timer) clearTimeout(w.timer);
      w.resolve(payload);
    }
  }

  public waitForCallback(timeoutMs = 120_000): Promise<SignInCallbackPayload> {
    if (this.resolvedPayload) {
      return Promise.resolve(this.resolvedPayload);
    }
    return new Promise<SignInCallbackPayload>((resolve, reject) => {
      const waiter: {
        resolve: (payload: SignInCallbackPayload) => void;
        reject: (err: Error) => void;
        timer: NodeJS.Timeout | null;
      } = { resolve, reject, timer: null };

      if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          const idx = this.waiters.indexOf(waiter);
          if (idx >= 0) this.waiters.splice(idx, 1);
          reject(new Error(`Sign-in relay timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }
      this.waiters.push(waiter);
    });
  }

  public async stop(): Promise<void> {
    const pending = this.waiters.splice(0, this.waiters.length);
    for (const w of pending) {
      if (w.timer) clearTimeout(w.timer);
      w.reject(new Error('Sign-in relay stopped before callback received'));
    }

    const srv = this.server;
    this.server = null;
    if (!srv) return;

    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
  }
}
