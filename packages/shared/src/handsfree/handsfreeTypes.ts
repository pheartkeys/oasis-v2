export const COMMERCIAL_GAZE_MODEL_ID = 'kkrausse/gaze-m69' as const;

export const FORBIDDEN_GAZE_MODEL_PATTERNS: readonly RegExp[] = [/m68/i, /gaze-nc/i];

export function assertCommercialSafeGazeModel(modelId: string): void {
  const trimmed = modelId.trim();
  if (!trimmed) {
    throw new Error(
      `Gaze model ID must not be empty. Use commercial-safe "${COMMERCIAL_GAZE_MODEL_ID}".`,
    );
  }
  for (const pattern of FORBIDDEN_GAZE_MODEL_PATTERNS) {
    if (pattern.test(trimmed)) {
      throw new Error(
        `Non-commercial or forbidden gaze model "${trimmed}" blocked by policy (${pattern}). Use "${COMMERCIAL_GAZE_MODEL_ID}".`,
      );
    }
  }
}

export type GazeEngineBackend = 'mediapipe_m69' | 'eyetrax_sidecar' | 'simulated';

export type GazeSmootherMode = 'kalman_ema' | 'kalman' | 'kde';

export interface RawGazeSample {
  x: number;
  y: number;
  confidence: number;
  timestampMs: number;
  source: GazeEngineBackend;
  irisOffsetX?: number;
  irisOffsetY?: number;
}

export interface SmoothedGazePoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  confidence: number;
  timestampMs: number;
  source: GazeEngineBackend;
}

export interface CalibrationDot {
  id: number;
  nx: number;
  ny: number;
  samples: Array<{ rawX: number; rawY: number }>;
}

export interface GazeCalibrationProfile {
  profileId: string;
  displayKey: string;
  modelId: string;
  affineX: [number, number, number];
  affineY: [number, number, number];
  meanErrorPx: number;
  calibratedAt: number;
}

export interface DwellSnapshot {
  targetId: string | null;
  progress: number;
  dwellMs: number;
  thresholdMs: number;
  committed: boolean;
  committedTargetId: string | null;
  isSaccade: boolean;
}

export interface NumberedOverlayTarget {
  index: number;
  id: string;
  label: string;
  kind: 'card' | 'hud_button' | 'control';
  rect: { x: number; y: number; width: number; height: number };
  mutating: boolean;
  sensitive?: boolean;
}

export interface NumberedVoiceCommand {
  kind: 'show_numbers' | 'hide_numbers' | 'activate_number' | 'confirm_allow' | 'confirm_cancel';
  index?: number;
  verb?: 'click' | 'focus' | 'open' | 'shortlist' | 'compare' | 'pin' | 'throw_away';
  latencyMs: number;
}

export type LookAndSpeakAction =
  | 'zoom_in'
  | 'open'
  | 'throw_away'
  | 'shortlist'
  | 'compare'
  | 'drop_in_general_chat'
  | 'pin_to_trip'
  | 'back';

export interface LookAndSpeakResolution {
  action: LookAndSpeakAction;
  targetItemId: string | null;
  requiresTarget: boolean;
  matchedPhrase: string;
  latencyMs: number;
}

export type FreeFallOperatingMode = 'dry_run' | 'background' | 'guide' | 'drive';

export interface DryRunGhostDiff {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
  wouldMutateState: boolean;
  createdAt: number;
}
