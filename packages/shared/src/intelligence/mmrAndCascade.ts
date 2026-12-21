import {
  CapabilityBit,
  type ColumnarCatalog,
  type ColumnarEvaluation,
} from '../spatial/columnarCatalog';
import type {
  EnclaveSanitizedPolicy,
  LayoutRect,
  MosaicItem,
  PortfolioRole,
} from '../types';
import type {
  CoupledInteractionWeights,
  SpotlightRadarPip,
} from './intelligenceTypes';

const DEFAULT_INTERACTIONS: CoupledInteractionWeights = {
  hardEvent_x_connectionFragility: 0.15,
  expiringFifoPoints_x_weekendCashSpike: 0.2,
  groupDivergence_x_leastMisery: 0.25,
  bleisureWork_x_quietWifi: 0.15,
};

/**
 * Applies the 4 coupled interaction terms + Least-Misery group safety modifier
 * directly over contiguous `Float32Array` columnar arrays.
 */
export function computeInteractionScoreAdjustment(
  catalog: ColumnarCatalog,
  index: number,
  policy: EnclaveSanitizedPolicy,
): number {
  const extra = (policy as EnclaveSanitizedPolicy & { interactionWeights?: CoupledInteractionWeights })
    .interactionWeights;
  const iw = extra ?? DEFAULT_INTERACTIONS;

  const fragilityPenalty = catalog.connectionFragility[index] * iw.hardEvent_x_connectionFragility * 0.42;
  const ring1Bonus = (catalog.capabilityMask[index] & CapabilityBit.MVC_RING_1) !== 0 ? 1 : 0;
  const weekendArbitrageBonus =
    ring1Bonus * (1 - catalog.weekendCashSpike[index] * 0.4) * iw.expiringFifoPoints_x_weekendCashSpike * 0.35;

  const wifiNorm = Math.min(1, catalog.wifiMbps[index] / 300);
  const bleisureBonus = wifiNorm * iw.bleisureWork_x_quietWifi * 0.32;

  // Least-Misery: penalize extreme price or low-rating outliers when group divergence is high
  const ratingFloorPenalty =
    catalog.rating[index] < 4.35 ? (4.35 - catalog.rating[index]) * iw.groupDivergence_x_leastMisery * 0.8 : 0;

  return weekendArbitrageBonus + bleisureBonus - fragilityPenalty - ratingFloorPenalty;
}

/**
 * Maximal Marginal Relevance (MMR) Portfolio Balancer enforcing `core_fit`,
 * `pareto_contrast`, and `opportunity_probe` quotas across evaluated items.
 */
export function rebalancePortfolioMmr(
  evaluations: ColumnarEvaluation[],
  catalog: ColumnarCatalog,
  policy: EnclaveSanitizedPolicy,
): { counts: Record<PortfolioRole, number>; ratios: Record<PortfolioRole, number> } {
  const feasible = evaluations.filter((e) => e.isFeasible);
  const total = Math.max(1, feasible.length);

  const quotas = policy.portfolioQuotas;
  const targetCore = Math.round(total * quotas.coreFitRatio);
  const targetContrast = Math.round(total * quotas.paretoContrastRatio);
  const targetProbe = Math.max(0, total - targetCore - targetContrast);

  // Sort feasible by descending score
  const sorted = [...feasible].sort((a, b) => b.score - a.score);
  const seenVerticals = new Map<number, number>();
  const seenRegions = new Map<number, number>();

  let coreUsed = 0;
  let contrastUsed = 0;
  let probeUsed = 0;

  for (const ev of sorted) {
    const idx = ev.index;
    const vIdx = catalog.verticalIndex[idx];
    const rHash = catalog.regionHash[idx];
    const mask = catalog.capabilityMask[idx];

    const isProbeCandidate =
      (mask & CapabilityBit.MVC_RING_1) !== 0 ||
      (mask & CapabilityBit.BONVOY_RING_2) !== 0 ||
      catalog.pointEfficiency[idx] >= 0.72;

    const vCount = seenVerticals.get(vIdx) ?? 0;
    const rCount = seenRegions.get(rHash) ?? 0;
    const novelty = 1 / (1 + vCount * 0.35 + rCount * 0.25);

    if (isProbeCandidate && probeUsed < targetProbe) {
      ev.portfolioRole = 'opportunity_probe';
      probeUsed += 1;
    } else if (novelty >= 0.55 && contrastUsed < targetContrast && coreUsed >= Math.min(6, targetCore)) {
      ev.portfolioRole = 'pareto_contrast';
      contrastUsed += 1;
    } else if (coreUsed < targetCore) {
      ev.portfolioRole = 'core_fit';
      coreUsed += 1;
    } else if (contrastUsed < targetContrast) {
      ev.portfolioRole = 'pareto_contrast';
      contrastUsed += 1;
    } else {
      ev.portfolioRole = 'opportunity_probe';
      probeUsed += 1;
    }

    seenVerticals.set(vIdx, vCount + 1);
    seenRegions.set(rHash, rCount + 1);
  }

  const counts: Record<PortfolioRole, number> = {
    core_fit: coreUsed,
    pareto_contrast: contrastUsed,
    opportunity_probe: probeUsed,
  };
  return {
    counts,
    ratios: {
      core_fit: Number((coreUsed / total).toFixed(3)),
      pareto_contrast: Number((contrastUsed / total).toFixed(3)),
      opportunity_probe: Number((probeUsed / total).toFixed(3)),
    },
  };
}

/**
 * Computes edge radar pips for high-salience matching tiles currently outside
 * the camera viewport during `spotlight` mode.
 */
export function computeSpotlightEdgeRadarPips(params: {
  rects: readonly LayoutRect[];
  itemsById: ReadonlyMap<string, MosaicItem>;
  camera: { x: number; y: number; scale: number };
  viewport: { width: number; height: number };
  maxPips?: number;
}): SpotlightRadarPip[] {
  const { rects, itemsById, camera, viewport, maxPips = 6 } = params;
  const s = Math.max(0.1, camera.scale);
  const minWX = -camera.x / s;
  const maxWX = (viewport.width - camera.x) / s;
  const minWY = -camera.y / s;
  const maxWY = (viewport.height - camera.y) / s;
  const centerWX = (minWX + maxWX) * 0.5;
  const centerWY = (minWY + maxWY) * 0.5;

  const offscreen = rects
    .filter((r) => {
      if (!r.matchesSearch) return false;
      const cx = r.x + r.width * 0.5;
      const cy = r.y + r.height * 0.5;
      return cx < minWX || cx > maxWX || cy < minWY || cy > maxWY;
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, maxPips);

  return offscreen.map((r) => {
    const cx = r.x + r.width * 0.5;
    const cy = r.y + r.height * 0.5;
    const dx = cx - centerWX;
    const dy = cy - centerWY;
    const edge: SpotlightRadarPip['edge'] =
      Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'top' : 'bottom';
    const norm =
      edge === 'left' || edge === 'right'
        ? Math.max(0.12, Math.min(0.88, (cy - minWY) / Math.max(1, maxWY - minWY)))
        : Math.max(0.12, Math.min(0.88, (cx - minWX) / Math.max(1, maxWX - minWX)));
    return {
      itemId: r.id,
      title: itemsById.get(r.id)?.title ?? r.id,
      edge,
      normalizedPos: Number(norm.toFixed(3)),
      score: r.priorityScore,
    };
  });
}
