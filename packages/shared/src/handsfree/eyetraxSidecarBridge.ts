import type { GazeSmootherMode, RawGazeSample } from './handsfreeTypes';

export type EyeTraxBridgeStatus = 'idle' | 'connecting' | 'connected' | 'offline_fallback' | 'closed';

export interface EyeTraxCalibrationPayload {
  action: 'start' | 'point' | 'finish' | 'reset';
  nx?: number;
  ny?: number;
  filter?: GazeSmootherMode;
}

export interface WebSocketLike {
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  send: (data: string) => void;
  close: () => void;
}

export interface EyeTraxSidecarBridgeOptions {
  url?: string;
  timeoutMs?: number;
  filter?: GazeSmootherMode;
  webSocketFactory?: (url: string) => WebSocketLike;
  onSample?: (sample: RawGazeSample, filter: GazeSmootherMode) => void;
  onCalibrationAck?: (payload: Record<string, unknown>) => void;
  onFallbackToMediaPipe?: (reason: string) => void;
}

const DEFAULT_EYETRAX_URL = 'ws://127.0.0.1:8765';
const DEFAULT_TIMEOUT_MS = 1200;
const WS_OPEN = 1;

function isValidFilter(value: unknown): value is GazeSmootherMode {
  return value === 'kalman' || value === 'kalman_ema' || value === 'kde';
}

/**
 * Optional WebSocket client for the local ck-zhang/eyetrax Python sidecar (`ws://127.0.0.1:8765`).
 * Fails silently with zero console noise and invokes `onFallbackToMediaPipe` when offline.
 */
export class EyeTraxSidecarBridge {
  private readonly url: string;
  private readonly timeoutMs: number;
  private readonly webSocketFactory?: (url: string) => WebSocketLike;
  private readonly onSample?: (sample: RawGazeSample, filter: GazeSmootherMode) => void;
  private readonly onCalibrationAck?: (payload: Record<string, unknown>) => void;
  private readonly onFallbackToMediaPipe?: (reason: string) => void;

  private activeFilter: GazeSmootherMode;
  private status: EyeTraxBridgeStatus = 'idle';
  private socket: WebSocketLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: EyeTraxSidecarBridgeOptions = {}) {
    this.url = options.url ?? DEFAULT_EYETRAX_URL;
    this.timeoutMs = Math.max(50, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    this.activeFilter = options.filter ?? 'kalman_ema';
    this.webSocketFactory = options.webSocketFactory;
    this.onSample = options.onSample;
    this.onCalibrationAck = options.onCalibrationAck;
    this.onFallbackToMediaPipe = options.onFallbackToMediaPipe;
  }

  public getStatus(): EyeTraxBridgeStatus {
    return this.status;
  }

  public getUrl(): string {
    return this.url;
  }

  public getFilter(): GazeSmootherMode {
    return this.activeFilter;
  }

  public connect(): Promise<EyeTraxBridgeStatus> {
    this.clearResources();

    const factory = this.resolveWebSocketFactory();
    if (!factory) {
      this.transitionToFallback('websocket_unavailable');
      return Promise.resolve(this.status);
    }

    this.status = 'connecting';
    return new Promise((resolve) => {
      let settled = false;
      const finish = (next: EyeTraxBridgeStatus, fallbackReason?: string): void => {
        if (settled) return;
        settled = true;
        this.clearTimer();
        if (next === 'offline_fallback') {
          this.transitionToFallback(fallbackReason ?? 'connection_failed');
        } else {
          this.status = next;
        }
        resolve(this.status);
      };

      this.timer = setTimeout(() => {
        this.closeSocketQuietly();
        finish('offline_fallback', 'timeout');
      }, this.timeoutMs);

      let ws: WebSocketLike;
      try {
        ws = factory(this.url);
      } catch {
        finish('offline_fallback', 'constructor_error');
        return;
      }

      this.socket = ws;
      ws.onopen = () => {
        this.sendFilterPreference(this.activeFilter);
        finish('connected');
      };
      ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };
      ws.onerror = () => {
        this.closeSocketQuietly();
        finish('offline_fallback', 'socket_error');
      };
      ws.onclose = () => {
        if (!settled) {
          finish('offline_fallback', 'socket_closed');
        } else if (this.status === 'connected') {
          this.transitionToFallback('disconnected');
        }
      };
    });
  }

  public disconnect(): void {
    this.clearResources();
    this.status = 'closed';
  }

  public setFilter(filter: GazeSmootherMode): boolean {
    this.activeFilter = filter;
    return this.sendFilterPreference(filter);
  }

  public sendCalibration(payload: EyeTraxCalibrationPayload): boolean {
    if (!this.socket || this.socket.readyState !== WS_OPEN) return false;
    try {
      this.socket.send(
        JSON.stringify({
          type: 'calibration',
          ...payload,
          filter: payload.filter ?? this.activeFilter,
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  private sendFilterPreference(filter: GazeSmootherMode): boolean {
    if (!this.socket || this.socket.readyState !== WS_OPEN) return false;
    try {
      this.socket.send(JSON.stringify({ type: 'set_filter', filter }));
      return true;
    } catch {
      return false;
    }
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'string') return;
    let parsed: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== 'object') return;
      parsed = value as Record<string, unknown>;
    } catch {
      return;
    }

    if (parsed.type === 'calibration_ack') {
      this.onCalibrationAck?.(parsed);
      return;
    }

    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      const filter: GazeSmootherMode = isValidFilter(parsed.filter) ? parsed.filter : this.activeFilter;
      const sample: RawGazeSample = {
        x: parsed.x,
        y: parsed.y,
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.9,
        timestampMs: typeof parsed.timestampMs === 'number' ? parsed.timestampMs : Date.now(),
        source: 'eyetrax_sidecar',
      };
      this.onSample?.(sample, filter);
    }
  }

  private transitionToFallback(reason: string): void {
    this.clearResources();
    if (this.status === 'offline_fallback') return;
    this.status = 'offline_fallback';
    this.onFallbackToMediaPipe?.(reason);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private closeSocketQuietly(): void {
    if (!this.socket) return;
    const ws = this.socket;
    this.socket = null;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      ws.close();
    } catch {
      // Suppress shutdown errors during fallback.
    }
  }

  private clearResources(): void {
    this.clearTimer();
    this.closeSocketQuietly();
  }

  private resolveWebSocketFactory(): ((url: string) => WebSocketLike) | null {
    if (this.webSocketFactory) return this.webSocketFactory;
    const ctor = (globalThis as { WebSocket?: new (url: string) => WebSocketLike }).WebSocket;
    if (typeof ctor !== 'function') return null;
    return (url: string) => new ctor(url);
  }
}
