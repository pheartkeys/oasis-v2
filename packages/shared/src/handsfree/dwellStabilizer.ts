import type { DwellSnapshot } from './handsfreeTypes';

export interface DwellStabilizerOptions {
  thresholdMs?: number;
  saccadeRejectMs?: number;
  hysteresisExitMs?: number;
}

const MIN_THRESHOLD_MS = 350;
const MAX_THRESHOLD_MS = 600;
const DEFAULT_THRESHOLD_MS = 450;
const DEFAULT_SACCADE_REJECT_MS = 200;
const DEFAULT_HYSTERESIS_EXIT_MS = 110;

function clampThresholdMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_THRESHOLD_MS;
  return Math.max(MIN_THRESHOLD_MS, Math.min(MAX_THRESHOLD_MS, Math.round(ms)));
}

/**
 * Fixation dwell stabilizer with saccade rejection and exit hysteresis.
 * Prevents <200ms glances and single-frame flicker from firing accidental selections,
 * commits once per fixation, and requires sustained exit before re-arming.
 */
export class DwellStabilizer {
  private thresholdMs: number;
  private readonly saccadeRejectMs: number;
  private readonly hysteresisExitMs: number;

  private activeTargetId: string | null = null;
  private candidateStartMs = 0;
  private pendingTargetId: string | null = null;
  private exitPendingSinceMs: number | null = null;
  private committedTargetId: string | null = null;
  private lastSnapshot: DwellSnapshot;

  constructor(options: DwellStabilizerOptions = {}) {
    this.thresholdMs = clampThresholdMs(options.thresholdMs ?? DEFAULT_THRESHOLD_MS);
    this.saccadeRejectMs = Math.max(0, options.saccadeRejectMs ?? DEFAULT_SACCADE_REJECT_MS);
    this.hysteresisExitMs = Math.max(0, options.hysteresisExitMs ?? DEFAULT_HYSTERESIS_EXIT_MS);
    this.lastSnapshot = this.makeSnapshot(null, 0, 0, false, false);
  }

  public setThresholdMs(ms: number): void {
    this.thresholdMs = clampThresholdMs(ms);
    this.lastSnapshot = {
      ...this.lastSnapshot,
      thresholdMs: this.thresholdMs,
      progress:
        this.activeTargetId === null
          ? 0
          : this.committedTargetId === this.activeTargetId
            ? 1
            : Math.min(1, this.lastSnapshot.dwellMs / this.thresholdMs),
    };
  }

  public getState(): DwellSnapshot {
    return { ...this.lastSnapshot };
  }

  public reset(): void {
    this.activeTargetId = null;
    this.candidateStartMs = 0;
    this.pendingTargetId = null;
    this.exitPendingSinceMs = null;
    this.committedTargetId = null;
    this.lastSnapshot = this.makeSnapshot(null, 0, 0, false, false);
  }

  public update(targetId: string | null, timestampMs: number): DwellSnapshot {
    const normalized = targetId && targetId.length > 0 ? targetId : null;

    if (normalized === this.activeTargetId) {
      this.pendingTargetId = null;
      this.exitPendingSinceMs = null;
      return this.evaluateActiveFixation(timestampMs, false);
    }

    // First entry from idle directly onto a target.
    if (this.activeTargetId === null) {
      this.activeTargetId = normalized;
      this.candidateStartMs = timestampMs;
      this.pendingTargetId = null;
      this.exitPendingSinceMs = null;
      this.lastSnapshot = this.makeSnapshot(normalized, 0, 0, false, false);
      return { ...this.lastSnapshot };
    }

    const activeDwellMs = Math.max(0, timestampMs - this.candidateStartMs);

    // Rapid switch away before saccadeRejectMs: reject previous target immediately without misfire.
    if (activeDwellMs < this.saccadeRejectMs) {
      this.activeTargetId = normalized;
      this.candidateStartMs = timestampMs;
      this.pendingTargetId = null;
      this.exitPendingSinceMs = null;
      this.committedTargetId = null;
      this.lastSnapshot = this.makeSnapshot(normalized, 0, 0, false, true);
      return { ...this.lastSnapshot };
    }

    // Established target (or already committed): apply exit hysteresis to absorb 1-frame flicker.
    if (this.exitPendingSinceMs === null || this.pendingTargetId !== normalized) {
      this.pendingTargetId = normalized;
      this.exitPendingSinceMs = timestampMs;
      return this.evaluateActiveFixation(timestampMs, false);
    }

    const exitElapsedMs = Math.max(0, timestampMs - this.exitPendingSinceMs);
    if (exitElapsedMs < this.hysteresisExitMs) {
      return this.evaluateActiveFixation(timestampMs, false);
    }

    // Hysteresis expired: complete transition to the new target (or null idle).
    const transitionStartMs = this.exitPendingSinceMs;
    this.activeTargetId = normalized;
    this.pendingTargetId = null;
    this.exitPendingSinceMs = null;
    this.committedTargetId = null;
    this.candidateStartMs = normalized === null ? timestampMs : transitionStartMs;

    if (normalized === null) {
      this.lastSnapshot = this.makeSnapshot(null, 0, 0, false, false);
      return { ...this.lastSnapshot };
    }

    return this.evaluateActiveFixation(timestampMs, false);
  }

  private evaluateActiveFixation(timestampMs: number, isSaccade: boolean): DwellSnapshot {
    if (this.activeTargetId === null) {
      this.lastSnapshot = this.makeSnapshot(null, 0, 0, false, isSaccade);
      return { ...this.lastSnapshot };
    }

    const dwellMs = Math.max(0, timestampMs - this.candidateStartMs);
    if (this.committedTargetId === this.activeTargetId) {
      this.lastSnapshot = this.makeSnapshot(this.activeTargetId, 1, dwellMs, false, false);
      return { ...this.lastSnapshot };
    }

    const progress = Math.min(1, dwellMs / this.thresholdMs);
    if (dwellMs >= this.thresholdMs) {
      this.committedTargetId = this.activeTargetId;
      this.lastSnapshot = this.makeSnapshot(this.activeTargetId, 1, dwellMs, true, false);
      return { ...this.lastSnapshot };
    }

    this.lastSnapshot = this.makeSnapshot(this.activeTargetId, progress, dwellMs, false, isSaccade);
    return { ...this.lastSnapshot };
  }

  private makeSnapshot(
    targetId: string | null,
    progress: number,
    dwellMs: number,
    committed: boolean,
    isSaccade: boolean,
  ): DwellSnapshot {
    return {
      targetId,
      progress: Number(progress.toFixed(4)),
      dwellMs,
      thresholdMs: this.thresholdMs,
      committed,
      committedTargetId: this.committedTargetId,
      isSaccade,
    };
  }
}
