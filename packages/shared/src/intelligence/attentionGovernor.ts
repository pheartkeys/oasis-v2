import type { LodStage } from '../spatial/lod';
import type { SalienceDimensionKey } from '../types';
import type { OpportunityAlertPill } from './intelligenceTypes';

const DEFAULT_MIN_WEIGHT_SHIFT_RATIO = 0.1; // 10% weight-shift damper
const DEFAULT_BATCH_WINDOW_MS = 1600; // 1600ms background reflow batch
const MAX_AMBIENT_OPPORTUNITY_PILLS = 2;
export const MAX_COMMERCIAL_CARDS_PER_VIEWPORT = 1;

/**
 * Enforces `<= 1` commercial card inside any 4–6 card `LOD 2B` viewport neighborhood
 * (and at most 1 per 6 visible cards on wider grids), strictly in `opportunity_probe` slots.
 */
export function enforceCommercialViewportDensityCap<
  T extends { itemId: string; portfolioRole?: string },
>(
  candidates: readonly T[],
  viewportCardCount = 6,
): { allowed: Array<T & { assignedSlot: 'opportunity_probe' }>; cappedIds: string[] } {
  const maxAllowed =
    viewportCardCount <= 0
      ? 0
      : viewportCardCount <= 6
        ? MAX_COMMERCIAL_CARDS_PER_VIEWPORT
        : Math.max(MAX_COMMERCIAL_CARDS_PER_VIEWPORT, Math.floor(viewportCardCount / 6));

  const prioritized = [...candidates].sort((a, b) => {
    const aProbe = !a.portfolioRole || a.portfolioRole === 'opportunity_probe' ? 0 : 1;
    const bProbe = !b.portfolioRole || b.portfolioRole === 'opportunity_probe' ? 0 : 1;
    return aProbe - bProbe;
  });

  const allowed: Array<T & { assignedSlot: 'opportunity_probe' }> = [];
  const cappedIds: string[] = [];
  for (const candidate of prioritized) {
    if (allowed.length < maxAllowed) {
      allowed.push({ ...candidate, assignedSlot: 'opportunity_probe' });
    } else {
      cappedIds.push(candidate.itemId);
    }
  }
  return { allowed, cappedIds };
}

export interface ReflowCheckInput {
  prevWeights: Record<SalienceDimensionKey, number>;
  nextWeights: Record<SalienceDimensionKey, number>;
  isCardHovered: boolean;
  lodStage: LodStage;
  nowMs?: number;
}

export interface ReflowDecision {
  shouldReflowNow: boolean;
  frozenReason: 'card_hovered' | 'lod_3_or_4' | 'below_10pct_shift' | 'batch_cooldown' | null;
  maxRelativeShift: number;
  deferredPending: boolean;
}

/**
 * Attention Governor:
 *  1. Enforces the `10%` weight-shift background reflow damper (`1600ms` batch,
 *     completely frozen while a card is hovered or in `LOD 3` / `LOD 4`).
 *  2. Enforces the Interruption Value Gate (`expectedValue * cliffUrgency - focusFriction`),
 *     capping ambient HUD Opportunity Pills to `<= 2` with snooze cooldowns while
 *     passing critical schedule collisions immediately!
 */
export class AttentionGovernor {
  private lastReflowAtMs = 0;
  private deferredPending = false;
  private snoozedUntilMs = new Map<string, number>();
  private readonly minShiftRatio: number;
  private readonly batchWindowMs: number;

  constructor(opts?: { minShiftRatio?: number; batchWindowMs?: number }) {
    this.minShiftRatio = opts?.minShiftRatio ?? DEFAULT_MIN_WEIGHT_SHIFT_RATIO;
    this.batchWindowMs = opts?.batchWindowMs ?? DEFAULT_BATCH_WINDOW_MS;
  }

  public evaluateBackgroundReflow(input: ReflowCheckInput): ReflowDecision {
    const now = input.nowMs ?? Date.now();
    let maxShift = 0;
    for (const k of Object.keys(input.nextWeights) as SalienceDimensionKey[]) {
      const prev = Math.max(0.05, Math.abs(input.prevWeights[k] ?? 0.05));
      const diff = Math.abs((input.nextWeights[k] ?? 0) - (input.prevWeights[k] ?? 0));
      const rel = diff / prev;
      if (rel > maxShift) maxShift = rel;
    }
    const roundedShift = Number(maxShift.toFixed(4));

    if (input.lodStage === 'LOD 3' || input.lodStage === 'LOD 4') {
      if (maxShift >= this.minShiftRatio) this.deferredPending = true;
      return {
        shouldReflowNow: false,
        frozenReason: 'lod_3_or_4',
        maxRelativeShift: roundedShift,
        deferredPending: this.deferredPending,
      };
    }

    if (input.isCardHovered) {
      if (maxShift >= this.minShiftRatio) this.deferredPending = true;
      return {
        shouldReflowNow: false,
        frozenReason: 'card_hovered',
        maxRelativeShift: roundedShift,
        deferredPending: this.deferredPending,
      };
    }

    if (maxShift < this.minShiftRatio && !this.deferredPending) {
      return {
        shouldReflowNow: false,
        frozenReason: 'below_10pct_shift',
        maxRelativeShift: roundedShift,
        deferredPending: false,
      };
    }

    if (this.lastReflowAtMs > 0 && now - this.lastReflowAtMs < this.batchWindowMs) {
      this.deferredPending = true;
      return {
        shouldReflowNow: false,
        frozenReason: 'batch_cooldown',
        maxRelativeShift: roundedShift,
        deferredPending: true,
      };
    }

    this.lastReflowAtMs = now;
    this.deferredPending = false;
    return {
      shouldReflowNow: true,
      frozenReason: null,
      maxRelativeShift: roundedShift,
      deferredPending: false,
    };
  }

  public snoozeAlert(alertId: string, cooldownMs = 15 * 60_000, nowMs = Date.now()): void {
    this.snoozedUntilMs.set(alertId, nowMs + cooldownMs);
  }

  public isSnoozed(alertId: string, nowMs = Date.now()): boolean {
    const until = this.snoozedUntilMs.get(alertId);
    if (!until) return false;
    if (nowMs >= until) {
      this.snoozedUntilMs.delete(alertId);
      return false;
    }
    return true;
  }

  public scoreInterruptionUtility(pill: OpportunityAlertPill): number {
    return Number((pill.expectedValue * pill.cliffUrgency - pill.focusFriction).toFixed(2));
  }

  /**
   * Filters candidate alerts via `expectedValue * cliffUrgency - focusFriction`:
   *  - Critical schedule collisions bypass ambient caps and snooze immediately.
   *  - Ambient Opportunity Pills are capped strictly at `<= 2` active pills.
   */
  public selectVisiblePills(
    candidates: readonly OpportunityAlertPill[],
    nowMs = Date.now(),
  ): {
    criticalAlerts: OpportunityAlertPill[];
    ambientPills: OpportunityAlertPill[];
  } {
    const criticalAlerts = candidates.filter((c) => c.isCriticalCollision === true);
    const ambientScored = candidates
      .filter((c) => !c.isCriticalCollision && !this.isSnoozed(c.id, nowMs))
      .map((pill) => ({ pill, netUtility: this.scoreInterruptionUtility(pill) }))
      .filter((entry) => entry.netUtility > 0)
      .sort((a, b) => b.netUtility - a.netUtility)
      .slice(0, MAX_AMBIENT_OPPORTUNITY_PILLS)
      .map((entry) => entry.pill);

    return { criticalAlerts, ambientPills: ambientScored };
  }

  public enforceCommercialDensityCap<T extends { itemId: string; portfolioRole?: string }>(
    candidates: readonly T[],
    viewportCardCount = 6,
  ): { allowed: Array<T & { assignedSlot: 'opportunity_probe' }>; cappedIds: string[] } {
    return enforceCommercialViewportDensityCap(candidates, viewportCardCount);
  }
}
