import type { MosaicItem, SalienceDimensionKey } from '../types';
import { clampEmaTendency } from './salienceCompiler';
import type { EliminationDecision, EliminationReason } from './intelligenceTypes';

const CLUSTER_Z_SPREAD_THRESHOLD = 0.45;
const SESSION_NUDGE_MAGNITUDE = 0.25;
const DAMPED_EMA_MAGNITUDE = 0.04;

interface DismissedFeatureSample {
  itemId: string;
  priceZ: number;
  distanceZ: number;
  ratingZ: number;
}

const REASON_TO_DIM: Record<Exclude<EliminationReason, 'just_this_one'>, { dim: SalienceDimensionKey; dir: 1 | -1 }> = {
  too_pricey: { dim: 'effectiveCost', dir: 1 }, // boost effectiveCost preference -> penalize pricey options
  too_far: { dim: 'distanceToCenterMi', dir: 1 }, // boost central proximity preference -> penalize far options
  wrong_vibe: { dim: 'groupConsensus', dir: -1 }, // reduce current vibe cluster weight
};

function computeMeanStd(values: number[]): { mean: number; std: number } {
  if (values.length === 0) return { mean: 0, std: 1 };
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return { mean, std: Math.max(0.01, Math.sqrt(variance)) };
}

/**
 * Scoped Option Elimination Engine:
 *  - Bare `✕` / `Backspace` or `[Just this one]`: removes tile from session layout with
 *    ZERO mutation to persistent `emaTendencies`!
 *  - Explicit reason chip (`too_pricey` / `too_far` / `wrong_vibe`) OR dismissing 3 items
 *    within a tight z-score cluster (`spread <= 0.45`): applies `±0.25` session nudge +
 *    `±0.04` damped EMA tendency shift (clamped to `[-0.18, +0.18]`).
 *  - Fully reversible via `commandBus.dispatchTransaction` (`Cmd+Z` / `[Undo]`).
 */
export class ScopedEliminationEngine {
  private recentSamples: DismissedFeatureSample[] = [];

  public resetSession(): void {
    this.recentSamples = [];
  }

  public recordDismissal(params: {
    item: MosaicItem;
    catalog: readonly MosaicItem[];
    reason?: EliminationReason;
  }): EliminationDecision {
    const reason = params.reason ?? 'just_this_one';

    const sameVertical = params.catalog.filter((i) => i.vertical === params.item.vertical);
    const referencePool = sameVertical.length >= 4 ? sameVertical : params.catalog;
    const priceStats = computeMeanStd(referencePool.map((i) => i.effectiveCost));
    const distStats = computeMeanStd(referencePool.map((i) => i.distanceToCenterMi));
    const ratingStats = computeMeanStd(referencePool.map((i) => i.rating));

    const sample: DismissedFeatureSample = {
      itemId: params.item.id,
      priceZ: (params.item.effectiveCost - priceStats.mean) / priceStats.std,
      distanceZ: (params.item.distanceToCenterMi - distStats.mean) / distStats.std,
      ratingZ: (params.item.rating - ratingStats.mean) / ratingStats.std,
    };

    // Keep last 6 bare dismissals to detect 3-item tight z-score clusters
    this.recentSamples = [...this.recentSamples.filter((s) => s.itemId !== sample.itemId), sample].slice(-6);

    if (reason !== 'just_this_one') {
      const mapping = REASON_TO_DIM[reason];
      return {
        itemId: params.item.id,
        reason,
        clusterTriggered: false,
        mutatedEma: true,
        sessionNudgeDimension: mapping.dim,
        sessionNudgeDelta: mapping.dir * SESSION_NUDGE_MAGNITUDE,
        emaDimension: mapping.dim,
        emaDelta: mapping.dir * DAMPED_EMA_MAGNITUDE,
      };
    }

    // Check if last 3 bare dismissals form a tight z-score cluster on high price or far distance
    if (this.recentSamples.length >= 3) {
      const last3 = this.recentSamples.slice(-3);
      const priceRange = Math.max(...last3.map((s) => s.priceZ)) - Math.min(...last3.map((s) => s.priceZ));
      const avgPriceZ = last3.reduce((sum, s) => sum + s.priceZ, 0) / 3;
      if (priceRange <= CLUSTER_Z_SPREAD_THRESHOLD && avgPriceZ >= 0.2) {
        return {
          itemId: params.item.id,
          reason: 'too_pricey',
          clusterTriggered: true,
          mutatedEma: true,
          sessionNudgeDimension: 'effectiveCost',
          sessionNudgeDelta: SESSION_NUDGE_MAGNITUDE,
          emaDimension: 'effectiveCost',
          emaDelta: DAMPED_EMA_MAGNITUDE,
        };
      }

      const distRange = Math.max(...last3.map((s) => s.distanceZ)) - Math.min(...last3.map((s) => s.distanceZ));
      const avgDistZ = last3.reduce((sum, s) => sum + s.distanceZ, 0) / 3;
      if (distRange <= CLUSTER_Z_SPREAD_THRESHOLD && avgDistZ >= 0.2) {
        return {
          itemId: params.item.id,
          reason: 'too_far',
          clusterTriggered: true,
          mutatedEma: true,
          sessionNudgeDimension: 'distanceToCenterMi',
          sessionNudgeDelta: SESSION_NUDGE_MAGNITUDE,
          emaDimension: 'distanceToCenterMi',
          emaDelta: DAMPED_EMA_MAGNITUDE,
        };
      }
    }

    // Bare dismissal / [Just this one] -> ZERO mutation to persistent emaTendencies!
    return {
      itemId: params.item.id,
      reason: 'just_this_one',
      clusterTriggered: false,
      mutatedEma: false,
    };
  }

  public removeSampleOnUndo(itemId: string): void {
    this.recentSamples = this.recentSamples.filter((s) => s.itemId !== itemId);
  }
}

export function applyEliminationDecisionToWeights(params: {
  decision: EliminationDecision;
  sessionNudges: Record<SalienceDimensionKey, number>;
  emaTendencies: Record<SalienceDimensionKey, number>;
}): {
  nextSessionNudges: Record<SalienceDimensionKey, number>;
  nextEmaTendencies: Record<SalienceDimensionKey, number>;
} {
  const nextSessionNudges = { ...params.sessionNudges };
  const nextEmaTendencies = { ...params.emaTendencies };
  const { decision } = params;

  if (decision.mutatedEma && decision.sessionNudgeDimension && decision.sessionNudgeDelta) {
    const dim = decision.sessionNudgeDimension;
    nextSessionNudges[dim] = Number(
      Math.max(-0.5, Math.min(0.5, (nextSessionNudges[dim] ?? 0) + decision.sessionNudgeDelta)).toFixed(3),
    );
  }
  if (decision.mutatedEma && decision.emaDimension && decision.emaDelta) {
    const dim = decision.emaDimension;
    nextEmaTendencies[dim] = clampEmaTendency((nextEmaTendencies[dim] ?? 0) + decision.emaDelta);
  }
  return { nextSessionNudges, nextEmaTendencies };
}
