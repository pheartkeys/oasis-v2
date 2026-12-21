import { KalmanEmaGazeSmoother } from './gazeSmoother';
import {
  assertCommercialSafeGazeModel,
  COMMERCIAL_GAZE_MODEL_ID,
  type CalibrationDot,
  type GazeCalibrationProfile,
  type GazeEngineBackend,
  type RawGazeSample,
  type SmoothedGazePoint,
} from './handsfreeTypes';

export const NINE_DOT_CALIBRATION_GRID: readonly CalibrationDot[] = (() => {
  const xs = [0.12, 0.5, 0.88] as const;
  const ys = [0.14, 0.5, 0.86] as const;
  const dots: CalibrationDot[] = [];
  let id = 0;
  for (const ny of ys) {
    for (const nx of xs) {
      dots.push({ id, nx, ny, samples: [] });
      id += 1;
    }
  }
  return dots;
})();

export interface CalibrationSampleInput {
  rawX: number;
  rawY: number;
  targetX: number;
  targetY: number;
}

function solveLinear3x3(m: number[][], b: [number, number, number]): [number, number, number] | null {
  const a = [
    [m[0][0], m[0][1], m[0][2], b[0]],
    [m[1][0], m[1][1], m[1][2], b[1]],
    [m[2][0], m[2][1], m[2][2], b[2]],
  ];

  for (let col = 0; col < 3; col += 1) {
    let pivotRow = col;
    for (let row = col + 1; row < 3; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivotRow][col])) {
        pivotRow = row;
      }
    }
    if (Math.abs(a[pivotRow][col]) < 1e-10) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmp;
    }
    const pivot = a[col][col];
    for (let j = col; j < 4; j += 1) {
      a[col][j] /= pivot;
    }
    for (let row = 0; row < 3; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j < 4; j += 1) {
        a[row][j] -= factor * a[col][j];
      }
    }
  }

  return [a[0][3], a[1][3], a[2][3]];
}

/**
 * Solves a 2D affine mapping via 3x3 normal equations (ordinary least squares with tiny ridge).
 */
export function solveNineDotCalibration(
  samples: ReadonlyArray<CalibrationSampleInput>,
  opts: { displayKey?: string; modelId?: string; profileId?: string } = {},
): GazeCalibrationProfile {
  const modelId = opts.modelId ?? COMMERCIAL_GAZE_MODEL_ID;
  assertCommercialSafeGazeModel(modelId);
  if (samples.length < 3) {
    throw new Error(`Nine-dot calibration requires at least 3 samples (received ${samples.length}).`);
  }

  const ata = [
    [1e-6, 0, 0],
    [0, 1e-6, 0],
    [0, 0, 1e-6],
  ];
  const atx: [number, number, number] = [0, 0, 0];
  const aty: [number, number, number] = [0, 0, 0];

  for (const s of samples) {
    const row = [s.rawX, s.rawY, 1];
    for (let i = 0; i < 3; i += 1) {
      atx[i] += row[i] * s.targetX;
      aty[i] += row[i] * s.targetY;
      for (let j = 0; j < 3; j += 1) {
        ata[i][j] += row[i] * row[j];
      }
    }
  }

  const affineX: [number, number, number] = solveLinear3x3(ata, atx) ?? [1, 0, 0];
  const affineY: [number, number, number] = solveLinear3x3(ata, aty) ?? [0, 1, 0];

  let errSum = 0;
  for (const s of samples) {
    const px = affineX[0] * s.rawX + affineX[1] * s.rawY + affineX[2];
    const py = affineY[0] * s.rawX + affineY[1] * s.rawY + affineY[2];
    errSum += Math.hypot(px - s.targetX, py - s.targetY);
  }

  return {
    profileId: opts.profileId ?? `cal-${Date.now().toString(36)}`,
    displayKey: opts.displayKey ?? 'default',
    modelId,
    affineX,
    affineY,
    meanErrorPx: Number((errSum / samples.length).toFixed(4)),
    calibratedAt: Date.now(),
  };
}

export function applyGazeCalibration(
  rawX: number,
  rawY: number,
  profile: GazeCalibrationProfile | null,
): { x: number; y: number } {
  if (!profile) return { x: rawX, y: rawY };
  return {
    x: profile.affineX[0] * rawX + profile.affineX[1] * rawY + profile.affineX[2],
    y: profile.affineY[0] * rawX + profile.affineY[1] * rawY + profile.affineY[2],
  };
}

export interface MediaPipeRuntimeSession {
  dispose?: () => void;
}

export type MediaPipeRuntimeLoader = (modelId: string) => Promise<{
  vision: unknown;
  onnxRuntime: unknown;
  session?: MediaPipeRuntimeSession;
}>;

interface MediaStreamTrackLike {
  stop: () => void;
}

interface MediaStreamLike {
  getTracks: () => MediaStreamTrackLike[];
}

export interface MediaDevicesLike {
  getUserMedia: (constraints: { video: boolean; audio: boolean }) => Promise<MediaStreamLike>;
}

export interface MediaPipeGazeEngineOptions {
  modelId?: string;
  displayKey?: string;
  runtimeLoader?: MediaPipeRuntimeLoader;
  mediaDevices?: MediaDevicesLike;
  smoother?: KalmanEmaGazeSmoother;
  onSample?: (raw: RawGazeSample, smoothed: SmoothedGazePoint) => void;
}

export interface GazeEngineStartResult {
  backend: GazeEngineBackend;
  modelId: string;
  zeroFrameUpload: true;
  zeroDiskRecording: true;
  fallbackReason: string | null;
}

async function defaultOptionalDynamicImport(specifier: string): Promise<unknown> {
  return import(/* @vite-ignore */ specifier);
}

/**
 * Privacy-first MediaPipe + onnxruntime-web gaze adapter locked to commercial-safe m69 weights.
 * Keeps frames strictly in memory, releases webcam tracks immediately on stop(), and falls back
 * silently to deterministic simulation when optional runtimes or camera devices are unavailable.
 */
export class MediaPipeGazeEngine {
  public readonly zeroFrameUpload = true as const;
  public readonly zeroDiskRecording = true as const;

  private readonly modelId: string;
  private readonly runtimeLoader?: MediaPipeRuntimeLoader;
  private readonly mediaDevicesOverride?: MediaDevicesLike;
  private readonly smoother: KalmanEmaGazeSmoother;
  private readonly onSample?: (raw: RawGazeSample, smoothed: SmoothedGazePoint) => void;

  private activeBackend: GazeEngineBackend = 'simulated';
  private activeStream: MediaStreamLike | null = null;
  private runtimeSession: MediaPipeRuntimeSession | null = null;
  private calibration: GazeCalibrationProfile | null = null;
  private running = false;

  constructor(options: MediaPipeGazeEngineOptions = {}) {
    this.modelId = options.modelId ?? COMMERCIAL_GAZE_MODEL_ID;
    assertCommercialSafeGazeModel(this.modelId);
    this.runtimeLoader = options.runtimeLoader;
    this.mediaDevicesOverride = options.mediaDevices;
    this.smoother = options.smoother ?? new KalmanEmaGazeSmoother();
    this.onSample = options.onSample;
  }

  public getModelId(): string {
    return this.modelId;
  }

  public getBackend(): GazeEngineBackend {
    return this.activeBackend;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getCalibration(): GazeCalibrationProfile | null {
    return this.calibration;
  }

  public setCalibration(profile: GazeCalibrationProfile | null): void {
    if (profile) {
      assertCommercialSafeGazeModel(profile.modelId);
    }
    this.calibration = profile;
  }

  public async start(opts: { mode?: 'webcam' | 'simulated' } = {}): Promise<GazeEngineStartResult> {
    assertCommercialSafeGazeModel(this.modelId);
    this.stop();

    const mode = opts.mode ?? 'simulated';
    if (mode !== 'webcam') {
      this.activeBackend = 'simulated';
      this.running = true;
      return {
        backend: 'simulated',
        modelId: this.modelId,
        zeroFrameUpload: true,
        zeroDiskRecording: true,
        fallbackReason: null,
      };
    }

    const mediaDevices = this.resolveMediaDevices();
    if (!mediaDevices) {
      return this.enterSimulatedFallback('media_devices_unavailable');
    }

    try {
      const loaded = this.runtimeLoader
        ? await this.runtimeLoader(this.modelId)
        : await this.loadDefaultRuntimes();
      const stream = await mediaDevices.getUserMedia({ video: true, audio: false });
      this.activeStream = stream;
      this.runtimeSession = loaded.session ?? null;
      this.activeBackend = 'mediapipe_m69';
      this.running = true;
      return {
        backend: 'mediapipe_m69',
        modelId: this.modelId,
        zeroFrameUpload: true,
        zeroDiskRecording: true,
        fallbackReason: null,
      };
    } catch {
      this.stop();
      return this.enterSimulatedFallback('webcam_or_runtime_unavailable');
    }
  }

  public stop(): void {
    if (this.activeStream) {
      for (const track of this.activeStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Suppress track teardown errors so all remaining tracks release cleanly.
        }
      }
      this.activeStream = null;
    }
    if (this.runtimeSession?.dispose) {
      try {
        this.runtimeSession.dispose();
      } catch {
        // Ignore optional runtime teardown errors.
      }
    }
    this.runtimeSession = null;
    this.running = false;
  }

  public processRawSample(sample: RawGazeSample): { raw: RawGazeSample; smoothed: SmoothedGazePoint } {
    const calibrated = applyGazeCalibration(sample.x, sample.y, this.calibration);
    const calibratedSample: RawGazeSample = {
      ...sample,
      x: calibrated.x,
      y: calibrated.y,
    };
    const smoothed = this.smoother.update(calibratedSample);
    this.onSample?.(calibratedSample, smoothed);
    return { raw: calibratedSample, smoothed };
  }

  public injectSimulatedGaze(
    x: number,
    y: number,
    confidence = 0.96,
    timestampMs = Date.now(),
  ): { raw: RawGazeSample; smoothed: SmoothedGazePoint } {
    return this.processRawSample({
      x,
      y,
      confidence,
      timestampMs,
      source: 'simulated',
    });
  }

  private enterSimulatedFallback(reason: string): GazeEngineStartResult {
    this.activeBackend = 'simulated';
    this.running = true;
    return {
      backend: 'simulated',
      modelId: this.modelId,
      zeroFrameUpload: true,
      zeroDiskRecording: true,
      fallbackReason: reason,
    };
  }

  private resolveMediaDevices(): MediaDevicesLike | null {
    if (this.mediaDevicesOverride) return this.mediaDevicesOverride;
    const nav = (globalThis as { navigator?: { mediaDevices?: Partial<MediaDevicesLike> } }).navigator;
    if (nav?.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function') {
      return nav.mediaDevices as MediaDevicesLike;
    }
    return null;
  }

  private async loadDefaultRuntimes(): Promise<{
    vision: unknown;
    onnxRuntime: unknown;
    session?: MediaPipeRuntimeSession;
  }> {
    const mediaPipePkg = '@mediapipe/tasks-vision';
    const onnxPkg = 'onnxruntime-web';
    const [vision, onnxRuntime] = await Promise.all([
      defaultOptionalDynamicImport(mediaPipePkg),
      defaultOptionalDynamicImport(onnxPkg),
    ]);
    return { vision, onnxRuntime };
  }
}
