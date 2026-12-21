export interface TelemetryEventEntry {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

const PII_KEY_PATTERN = /email|phone|passport|card|pan|secret|token|password|whisperSender/i;

export function sanitizeTelemetryPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (PII_KEY_PATTERN.test(k)) {
      clean[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      clean[k] = v
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
        .replace(/\b(?:\d[ -]*){13,19}\b/g, '[REDACTED_PAN]');
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeTelemetryPayload(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

/**
 * Off-Lane-1 telemetry ring buffer & idle flusher into Electron's `node:sqlite` store.
 */
class OffLaneTelemetryQueue {
  private readonly recent: TelemetryEventEntry[] = [];
  private pending: TelemetryEventEntry[] = [];
  private flushScheduled = false;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.pending = [];
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public record(eventType: string, payload: Record<string, unknown>): TelemetryEventEntry {
    if (!this.enabled) {
      return {
        id: 'tel-suppressed',
        eventType,
        payload: {},
        createdAt: Date.now(),
      };
    }
    const entry: TelemetryEventEntry = {
      id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      eventType,
      payload: sanitizeTelemetryPayload(payload),
      createdAt: Date.now(),
    };
    this.recent.unshift(entry);
    if (this.recent.length > 200) this.recent.pop();
    this.pending.push(entry);
    this.scheduleFlush();
    return entry;
  }

  public listRecent(limit = 50): TelemetryEventEntry[] {
    return this.recent.slice(0, limit);
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;

    const flush = () => {
      this.flushScheduled = false;
      const batch = this.pending.splice(0, this.pending.length);
      if (batch.length === 0 || typeof window === 'undefined') return;
      const bridge = (
        window as unknown as {
          oasisDesktop?: { db?: { appendTelemetry?: (e: TelemetryEventEntry) => Promise<unknown> } };
        }
      ).oasisDesktop;
      if (bridge?.db?.appendTelemetry) {
        for (const item of batch) {
          void bridge.db.appendTelemetry(item).catch(() => {});
        }
      }
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as unknown as { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(flush);
    } else {
      const t = setTimeout(flush, 120);
      if (typeof (t as { unref?: () => void }).unref === 'function') {
        (t as { unref: () => void }).unref();
      }
    }
  }
}

export const telemetryQueue = new OffLaneTelemetryQueue();
