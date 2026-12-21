import type { GazeSmootherMode, RawGazeSample, SmoothedGazePoint } from './handsfreeTypes';

export interface KalmanEmaSmootherOptions {
  mode?: GazeSmootherMode;
  processNoise?: number;
  measurementNoise?: number;
  alpha?: number;
  saccadeJumpPx?: number;
  minSaccadeConfidence?: number;
  kdeWindowSize?: number;
  kdeBandwidthPx?: number;
}

interface AxisKalmanState {
  x: number;
  p: number;
}

interface KdeEntry {
  x: number;
  y: number;
  confidence: number;
}

const DEFAULT_PROCESS_NOISE = 0.08;
const DEFAULT_MEASUREMENT_NOISE = 4.5;
const DEFAULT_EMA_ALPHA = 0.32;
const DEFAULT_SACCADE_JUMP_PX = 220;
const DEFAULT_MIN_SACCADE_CONFIDENCE = 0.45;
const DEFAULT_KDE_WINDOW = 9;
const DEFAULT_KDE_BANDWIDTH_PX = 42;

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function updateAxisKalman(
  state: AxisKalmanState,
  measurement: number,
  processNoise: number,
  effectiveMeasurementNoise: number,
): number {
  const predictedP = state.p + processNoise;
  const gain = predictedP / (predictedP + effectiveMeasurementNoise);
  state.x = state.x + gain * (measurement - state.x);
  state.p = (1 - gain) * predictedP;
  return state.x;
}

/**
 * 2D gaze smoother combining a constant-position Kalman filter, EMA polish,
 * optional Gaussian KDE mode, and high-confidence saccade jump resets.
 */
export class KalmanEmaGazeSmoother {
  private mode: GazeSmootherMode;
  private readonly processNoise: number;
  private readonly measurementNoise: number;
  private readonly alpha: number;
  private readonly saccadeJumpPx: number;
  private readonly minSaccadeConfidence: number;
  private readonly kdeWindowSize: number;
  private readonly kdeBandwidthPx: number;

  private kx: AxisKalmanState | null = null;
  private ky: AxisKalmanState | null = null;
  private emaX = 0;
  private emaY = 0;
  private kdeWindow: KdeEntry[] = [];
  private lastPoint: SmoothedGazePoint | null = null;

  constructor(options: KalmanEmaSmootherOptions = {}) {
    this.mode = options.mode ?? 'kalman_ema';
    this.processNoise = Math.max(1e-4, options.processNoise ?? DEFAULT_PROCESS_NOISE);
    this.measurementNoise = Math.max(1e-3, options.measurementNoise ?? DEFAULT_MEASUREMENT_NOISE);
    this.alpha = Math.max(0.01, Math.min(1, options.alpha ?? DEFAULT_EMA_ALPHA));
    this.saccadeJumpPx = Math.max(20, options.saccadeJumpPx ?? DEFAULT_SACCADE_JUMP_PX);
    this.minSaccadeConfidence = clampUnit(options.minSaccadeConfidence ?? DEFAULT_MIN_SACCADE_CONFIDENCE);
    this.kdeWindowSize = Math.max(3, Math.round(options.kdeWindowSize ?? DEFAULT_KDE_WINDOW));
    this.kdeBandwidthPx = Math.max(4, options.kdeBandwidthPx ?? DEFAULT_KDE_BANDWIDTH_PX);
  }

  public getMode(): GazeSmootherMode {
    return this.mode;
  }

  public setMode(mode: GazeSmootherMode): void {
    this.mode = mode;
  }

  public reset(): void {
    this.kx = null;
    this.ky = null;
    this.emaX = 0;
    this.emaY = 0;
    this.kdeWindow = [];
    this.lastPoint = null;
  }

  public getLast(): SmoothedGazePoint | null {
    return this.lastPoint ? { ...this.lastPoint } : null;
  }

  public update(sample: RawGazeSample): SmoothedGazePoint {
    const conf = clampUnit(sample.confidence);
    const sx = Number.isFinite(sample.x) ? sample.x : (this.lastPoint?.x ?? 0);
    const sy = Number.isFinite(sample.y) ? sample.y : (this.lastPoint?.y ?? 0);

    if (!this.kx || !this.ky || !this.lastPoint) {
      return this.seedState(sx, sy, conf, sample);
    }

    const jumpDist = Math.hypot(sx - this.lastPoint.x, sy - this.lastPoint.y);
    if (jumpDist > this.saccadeJumpPx && conf >= this.minSaccadeConfidence) {
      return this.seedState(sx, sy, conf, sample);
    }

    const effectiveR = this.measurementNoise / Math.max(0.15, conf);
    const kalmanX = updateAxisKalman(this.kx, sx, this.processNoise, effectiveR);
    const kalmanY = updateAxisKalman(this.ky, sy, this.processNoise, effectiveR);

    let outX = kalmanX;
    let outY = kalmanY;

    if (this.mode === 'kalman_ema') {
      this.emaX = this.alpha * kalmanX + (1 - this.alpha) * this.emaX;
      this.emaY = this.alpha * kalmanY + (1 - this.alpha) * this.emaY;
      outX = this.emaX;
      outY = this.emaY;
    } else if (this.mode === 'kde') {
      this.kdeWindow.push({ x: sx, y: sy, confidence: Math.max(0.05, conf) });
      if (this.kdeWindow.length > this.kdeWindowSize) {
        this.kdeWindow.shift();
      }
      const kdePoint = this.computeKdeEstimate(sx, sy);
      outX = kdePoint.x;
      outY = kdePoint.y;
      this.emaX = outX;
      this.emaY = outY;
    } else {
      this.emaX = kalmanX;
      this.emaY = kalmanY;
    }

    const dtMs = Math.max(1, sample.timestampMs - this.lastPoint.timestampMs);
    const dtSec = dtMs / 1000;
    const vx = (outX - this.lastPoint.x) / dtSec;
    const vy = (outY - this.lastPoint.y) / dtSec;

    this.lastPoint = {
      x: outX,
      y: outY,
      vx,
      vy,
      confidence: conf,
      timestampMs: sample.timestampMs,
      source: sample.source,
    };
    return { ...this.lastPoint };
  }

  private seedState(x: number, y: number, conf: number, sample: RawGazeSample): SmoothedGazePoint {
    const prev = this.lastPoint;
    this.kx = { x, p: 1 };
    this.ky = { x: y, p: 1 };
    this.emaX = x;
    this.emaY = y;
    this.kdeWindow = [{ x, y, confidence: Math.max(0.05, conf) }];

    let vx = 0;
    let vy = 0;
    if (prev && sample.timestampMs > prev.timestampMs) {
      const dtSec = (sample.timestampMs - prev.timestampMs) / 1000;
      vx = (x - prev.x) / dtSec;
      vy = (y - prev.y) / dtSec;
    }

    this.lastPoint = {
      x,
      y,
      vx,
      vy,
      confidence: conf,
      timestampMs: sample.timestampMs,
      source: sample.source,
    };
    return { ...this.lastPoint };
  }

  private computeKdeEstimate(anchorX: number, anchorY: number): { x: number; y: number } {
    const twoSigmaSq = 2 * this.kdeBandwidthPx * this.kdeBandwidthPx;
    let weightSum = 0;
    let sumX = 0;
    let sumY = 0;
    for (const entry of this.kdeWindow) {
      const dx = entry.x - anchorX;
      const dy = entry.y - anchorY;
      const kernel = Math.exp(-(dx * dx + dy * dy) / twoSigmaSq) * entry.confidence;
      weightSum += kernel;
      sumX += entry.x * kernel;
      sumY += entry.y * kernel;
    }
    if (weightSum <= 1e-8) {
      return { x: anchorX, y: anchorY };
    }
    return { x: sumX / weightSum, y: sumY / weightSum };
  }
}

export interface EdgeScrollParams {
  x: number;
  y: number;
  viewportWidth: number;
  viewportHeight: number;
  marginPx?: number;
  maxSpeedPxPerFrame?: number;
}

export interface EdgeScrollVector {
  dx: number;
  dy: number;
  activeEdge: 'left' | 'right' | 'top' | 'bottom' | null;
}

/**
 * Emits smooth proportional edge-pan deltas when gaze rests inside the thin outer margin.
 * Center gaze always yields `{ dx: 0, dy: 0, activeEdge: null }`.
 */
export function computeEdgeScrollVector(params: EdgeScrollParams): EdgeScrollVector {
  const { x, y, viewportWidth, viewportHeight } = params;
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return { dx: 0, dy: 0, activeEdge: null };
  }
  const marginPx = Math.max(1, Math.min(params.marginPx ?? 56, viewportWidth / 2, viewportHeight / 2));
  const maxSpeed = Math.max(0, params.maxSpeedPxPerFrame ?? 18);

  let nx = 0;
  if (x < marginPx) {
    nx = -clampUnit((marginPx - x) / marginPx);
  } else if (x > viewportWidth - marginPx) {
    nx = clampUnit((x - (viewportWidth - marginPx)) / marginPx);
  }

  let ny = 0;
  if (y < marginPx) {
    ny = -clampUnit((marginPx - y) / marginPx);
  } else if (y > viewportHeight - marginPx) {
    ny = clampUnit((y - (viewportHeight - marginPx)) / marginPx);
  }

  if (nx === 0 && ny === 0) {
    return { dx: 0, dy: 0, activeEdge: null };
  }

  const activeEdge: EdgeScrollVector['activeEdge'] =
    Math.abs(nx) >= Math.abs(ny) ? (nx < 0 ? 'left' : 'right') : ny < 0 ? 'top' : 'bottom';

  return {
    dx: Number((nx * maxSpeed).toFixed(3)),
    dy: Number((ny * maxSpeed).toFixed(3)),
    activeEdge,
  };
}
