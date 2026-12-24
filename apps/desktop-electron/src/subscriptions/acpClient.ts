import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { redactSecretsFromText } from '../ai/secretStorage';

export type Json = Record<string, unknown>;
export const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const asList = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isJson) : []);

/** The message when Oasis or the person stopped it. */
export const STOPPED = 'Stopped.';
const MAX_LINE_CHARS = 8_000_000;
const KILL_AFTER_MS = 2_000;

/** An error whose message is fit to show the person. `code` is the program's JSON-RPC error code. */
export class AcpError extends Error {
  constructor(
    message: string,
    readonly code: number | null = null,
  ) {
    super(message);
  }
}

/** One short line, without anything that looks like a key. */
export const shorten = (text: string): string =>
  redactSecretsFromText(text.slice(0, 2_000).replace(/\s+/g, ' ').trim()).slice(0, 300);

function toAcpError(raw: unknown): AcpError {
  const error = isJson(raw) ? raw : {};
  const data = isJson(error.data) ? error.data : {};
  // "Internal error" says nothing; the reason, such as a used-up limit, is in the details.
  const text = [data.details, data.message, error.message].find((t) => typeof t === 'string' && t);
  return new AcpError(shorten(String(text ?? 'Something went wrong.')), typeof error.code === 'number' ? error.code : null);
}

interface Waiting {
  resolve: (result: Json) => void;
  reject: (error: AcpError) => void;
  timer: NodeJS.Timeout;
}

/** One running ACP program: newline-delimited JSON-RPC 2.0 over its stdin and stdout. */
export class AcpClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting = new Map<number, Waiting>();
  private nextId = 0;
  private buffer = '';
  private stderr = '';
  private failure: AcpError | null = null;

  constructor(
    private readonly opts: {
      command: string;
      args: string[];
      env: Record<string, string>;
      cwd: string;
      onUpdate: (sessionId: string, update: Json) => void;
      onExit: () => void;
    },
  ) {
    // Detached gives it its own process group, so helpers it starts are stopped with it.
    this.child = spawn(opts.command, opts.args, { cwd: opts.cwd, env: opts.env, stdio: 'pipe', detached: true });
    this.child.stdout.setEncoding('utf8').on('data', (data: string) => this.read(data));
    this.child.stderr.setEncoding('utf8').on('data', (data: string) => {
      this.stderr = (this.stderr + data).slice(-2_000);
    });
    this.child.stdin.on('error', () => undefined); // The exit event reports it.
    this.child.once('error', () => this.fail(new AcpError('The program could not be started.')));
    this.child.once('exit', () => {
      const reason = shorten(this.stderr.trim().split('\n').pop() ?? '');
      this.fail(new AcpError(`The program stopped unexpectedly.${reason ? ` ${reason}` : ''}`));
    });
    process.once('exit', this.killNow);
  }

  request(method: string, params: Json, timeoutMs: number): Promise<Json> {
    const reply = new Promise<Json>((resolve, reject) => {
      if (this.failure) {
        reject(this.failure);
        return;
      }
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new AcpError('The program took too long to answer.'));
      }, timeoutMs);
      this.waiting.set(id, { resolve, reject, timer });
      this.send({ id, method, params });
    });
    reply.catch(() => undefined); // The caller may have stopped waiting by the time it fails.
    return reply;
  }

  notify(method: string, params: Json): void {
    this.send({ method, params });
  }

  stop(): void {
    this.fail(new AcpError(STOPPED));
  }

  private send(message: Json): void {
    if (!this.failure) this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  /** Splits on "\n" only. Node's readline also splits on U+2028, which is legal inside JSON. */
  private read(data: string): void {
    this.buffer += data;
    let end: number;
    while (!this.failure && (end = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      this.receive(line);
    }
    if (this.buffer.length > MAX_LINE_CHARS) {
      this.buffer = '';
      this.fail(new AcpError('The program sent more than Oasis can read.'));
    }
  }

  private receive(line: string): void {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return; // Some programs print notices here.
    }
    if (!isJson(message)) return;
    if (typeof message.method === 'string') {
      const params = isJson(message.params) ? message.params : {};
      if (message.id !== undefined && message.id !== null) this.answer(message.id, message.method, params);
      else if (message.method === 'session/update' && typeof params.sessionId === 'string' && isJson(params.update)) {
        this.opts.onUpdate(params.sessionId, params.update);
      }
      return;
    }
    const waiting = this.waiting.get(message.id as number);
    if (!waiting) return;
    this.waiting.delete(message.id as number);
    clearTimeout(waiting.timer);
    if (message.error !== undefined) waiting.reject(toAcpError(message.error));
    else waiting.resolve(isJson(message.result) ? message.result : {});
  }

  /** The program may ask for permission or files. The answer is always no. */
  private answer(id: unknown, method: string, params: Json): void {
    if (method !== 'session/request_permission') {
      this.send({ id, error: { code: -32601, message: 'Not supported' } });
      return;
    }
    const optionId = asList(params.options).find((o) => o.kind === 'reject_once')?.optionId;
    const outcome = typeof optionId === 'string' ? { outcome: 'selected', optionId } : { outcome: 'cancelled' };
    this.send({ id, result: { outcome } });
  }

  private fail(error: AcpError): void {
    if (this.failure) return;
    this.failure = error;
    for (const { reject, timer } of this.waiting.values()) {
      clearTimeout(timer);
      reject(error);
    }
    this.waiting.clear();
    this.child.stdin.end();
    this.signal('SIGTERM');
    setTimeout(() => {
      this.killNow();
      process.removeListener('exit', this.killNow);
    }, KILL_AFTER_MS).unref();
    this.opts.onExit();
  }

  private readonly killNow = (): void => this.signal('SIGKILL');

  private signal(signal: NodeJS.Signals): void {
    if (!this.child.pid) return;
    try {
      process.kill(-this.child.pid, signal);
    } catch {
      // Already gone.
    }
  }
}
