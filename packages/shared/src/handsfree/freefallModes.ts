import type { DryRunGhostDiff, FreeFallOperatingMode } from './handsfreeTypes';

export const FREEFALL_MODES: readonly FreeFallOperatingMode[] = [
  'dry_run',
  'background',
  'guide',
  'drive',
];

export const BACKGROUND_TIER1_SAFE_TOOLS: readonly string[] = [
  'trigger_scout_audit',
  'get_visible_tiles',
  'get_salience_policy',
  'explain_tile_salience',
  'get_mission_control_alerts',
];

const BACKGROUND_SAFE_SET: ReadonlySet<string> = new Set(BACKGROUND_TIER1_SAFE_TOOLS);

export interface FreeFallModeMeta {
  label: string;
  badgeTone: 'slate' | 'sky' | 'amber' | 'emerald';
  description: string;
  mutatesCanvas: boolean;
  allowsBackgroundTier1: boolean;
  requiresHumanGateForTier3: true;
}

export const FREEFALL_MODE_META: Record<FreeFallOperatingMode, FreeFallModeMeta> = {
  dry_run: {
    label: 'Preview only',
    badgeTone: 'slate',
    description: 'Shows what would change without changing anything.',
    mutatesCanvas: false,
    allowsBackgroundTier1: false,
    requiresHumanGateForTier3: true,
  },
  background: {
    label: 'Check quietly',
    badgeTone: 'sky',
    description: 'Looks things up in the background and leaves your view alone.',
    mutatesCanvas: false,
    allowsBackgroundTier1: true,
    requiresHumanGateForTier3: true,
  },
  guide: {
    label: 'Suggest',
    badgeTone: 'amber',
    description: 'Highlights suggestions and waits for you.',
    mutatesCanvas: false,
    allowsBackgroundTier1: true,
    requiresHumanGateForTier3: true,
  },
  drive: {
    label: 'Do it for me',
    badgeTone: 'emerald',
    description: 'Makes changes for you. You can undo every one.',
    mutatesCanvas: true,
    allowsBackgroundTier1: true,
    requiresHumanGateForTier3: true,
  },
};

export interface EvaluateFreeFallPolicyParams {
  mode: FreeFallOperatingMode;
  toolName: string;
  mutatesState: boolean;
  autonomyTier: 1 | 2 | 3;
  guideModeBehavior: 'allow' | 'convert_to_spotlight' | 'block';
  isBackgroundSafe?: boolean;
  args?: Record<string, unknown>;
}

export type FreeFallPolicyOutcome =
  | 'execute'
  | 'tier3_human_gate_required'
  | 'dry_run_preview'
  | 'deferred_in_background_mode'
  | 'staged_in_guide_mode';

export interface FreeFallPolicyDecision {
  allowExecute: boolean;
  outcome: FreeFallPolicyOutcome;
  reason: string;
  ghostDiff?: DryRunGhostDiff;
  convertToSpotlight?: boolean;
  blocked?: boolean;
}

function buildGhostDiff(
  toolName: string,
  args: Record<string, unknown>,
  mutatesState: boolean,
): DryRunGhostDiff {
  const keys = Object.keys(args);
  const summary =
    keys.length > 0
      ? `Dry Run preview for "${toolName}" (${keys.join(', ')})`
      : `Dry Run preview for "${toolName}"`;
  return {
    id: `dryrun-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    toolName,
    args: { ...args },
    summary,
    wouldMutateState: mutatesState,
    createdAt: Date.now(),
  };
}

/**
 * Evaluates FreeFall 4-mode execution governance (`dry_run` | `background` | `guide` | `drive`).
 * Tier 3 human gates are strictly un-bypassable across all 4 modes.
 */
export function evaluateFreeFallPolicy(params: EvaluateFreeFallPolicyParams): FreeFallPolicyDecision {
  const { mode, toolName, mutatesState, autonomyTier, guideModeBehavior, isBackgroundSafe, args = {} } = params;

  if (autonomyTier === 3) {
    return {
      allowExecute: false,
      outcome: 'tier3_human_gate_required',
      reason: `Tool "${toolName}" is Tier 3 gated and requires human confirmation in ${mode} mode`,
    };
  }

  if (mode === 'dry_run') {
    const ghostDiff = buildGhostDiff(toolName, args, mutatesState);
    return {
      allowExecute: false,
      outcome: 'dry_run_preview',
      ghostDiff,
      reason: `Dry Run active: previewed "${toolName}" as ghost diff with zero state mutation`,
    };
  }

  if (mode === 'background') {
    const bgAllowed =
      isBackgroundSafe ?? ((!mutatesState && autonomyTier === 1) || BACKGROUND_SAFE_SET.has(toolName));
    if (bgAllowed) {
      return {
        allowExecute: true,
        outcome: 'execute',
        reason: `Background mode permitted Tier 1/read-only tool "${toolName}"`,
      };
    }
    return {
      allowExecute: false,
      outcome: 'deferred_in_background_mode',
      reason: `Background mode deferred foreground mutation "${toolName}" until Guide or Drive mode`,
    };
  }

  if (mode === 'guide') {
    if (guideModeBehavior === 'convert_to_spotlight') {
      return {
        allowExecute: false,
        outcome: 'staged_in_guide_mode',
        convertToSpotlight: true,
        reason: `Guide Mode active: staged "${toolName}" non-destructively as spotlight suggestion`,
      };
    }
    if (guideModeBehavior === 'block') {
      return {
        allowExecute: false,
        outcome: 'staged_in_guide_mode',
        convertToSpotlight: false,
        blocked: true,
        reason: `Guide Mode blocked "${toolName}" until Drive Mode or human confirmation`,
      };
    }
  }

  return {
    allowExecute: true,
    outcome: 'execute',
    reason: `Executed "${toolName}" (${mode} mode)`,
  };
}
