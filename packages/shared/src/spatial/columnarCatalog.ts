import {
  computeInteractionScoreAdjustment,
  rebalancePortfolioMmr,
} from '../intelligence/mmrAndCascade';
import type {
  AttributionChip,
  EnclaveSanitizedPolicy,
  MosaicItem,
  PortfolioRole,
  SalienceDimensionKey,
  SaliencePolicyPayload,
  TripConstitution,
} from '../types';
import { sealEnclaveSanitizedPolicy } from '../types';

export const CapabilityBit = {
  STEP_FREE: 1 << 0,
  CABIN_PET_OK: 1 << 1,
  FAST_WIFI: 1 << 2,
  REFUNDABLE: 1 << 3,
  MVC_RING_1: 1 << 4,
  BONVOY_RING_2: 1 << 5,
  OPEN_RING_3: 1 << 6,
  OCCUPANCY_4PLUS: 1 << 7,
  DIRECT_ROUTE: 1 << 8,
  CURATED_PREFERRED: 1 << 9,
} as const;

export interface ColumnarCatalog {
  count: number;
  ids: string[];
  verticalIndex: Uint8Array;
  regionHash: Uint32Array;
  price: Float32Array;
  effectiveCost: Float32Array;
  rating: Float32Array;
  durationHours: Float32Array;
  avgTempF: Float32Array;
  distanceToCenterMi: Float32Array;
  perkValue: Float32Array;
  pointEfficiency: Float32Array;
  wifiMbps: Float32Array;
  basePriority: Float32Array;
  maxGuests: Uint8Array;
  connectionFragility: Float32Array;
  weekendCashSpike: Float32Array;
  capabilityMask: Uint32Array;
  maxPriceObserved: number;
  maxDurationObserved: number;
  maxDistanceObserved: number;
}

const VERTICAL_TO_IDX: Record<string, number> = {
  resort: 0,
  hotel: 1,
  cruise: 2,
  private_jet: 3,
  airbnb_cabin: 4,
  experience: 5,
};

function fnv1a32(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function computeItemCapabilityMask(
  item: MosaicItem,
  curatedSet?: ReadonlySet<string>,
): number {
  let mask = 0;
  if (item.traitPhysics.stepFreeEntry && item.traitPhysics.stepFreeDoorWidthIn >= 32) mask |= CapabilityBit.STEP_FREE;
  if (item.traitPhysics.cabinPetMaxLbs > 0 && item.traitPhysics.cabinPetQuotaRemaining > 0) mask |= CapabilityBit.CABIN_PET_OK;
  if (item.traitPhysics.wifiMbps >= 150) mask |= CapabilityBit.FAST_WIFI;
  if (item.specs.refundable) mask |= CapabilityBit.REFUNDABLE;
  if (item.ring === 1) mask |= CapabilityBit.MVC_RING_1;
  else if (item.ring === 2) mask |= CapabilityBit.BONVOY_RING_2;
  else mask |= CapabilityBit.OPEN_RING_3;
  if (item.specs.maxGuests >= 4) mask |= CapabilityBit.OCCUPANCY_4PLUS;
  if (item.specs.directFlight) mask |= CapabilityBit.DIRECT_ROUTE;
  if (item.isHero || curatedSet?.has(item.id)) mask |= CapabilityBit.CURATED_PREFERRED;
  return mask >>> 0;
}

export function buildColumnarCatalog(
  items: readonly MosaicItem[],
  curatedPreferredIds?: readonly string[],
): ColumnarCatalog {
  const curatedSet = curatedPreferredIds?.length ? new Set(curatedPreferredIds) : undefined;
  const n = items.length;
  const ids = new Array<string>(n);
  const verticalIndex = new Uint8Array(n);
  const regionHash = new Uint32Array(n);
  const price = new Float32Array(n);
  const effectiveCost = new Float32Array(n);
  const rating = new Float32Array(n);
  const durationHours = new Float32Array(n);
  const avgTempF = new Float32Array(n);
  const distanceToCenterMi = new Float32Array(n);
  const perkValue = new Float32Array(n);
  const pointEfficiency = new Float32Array(n);
  const wifiMbps = new Float32Array(n);
  const basePriority = new Float32Array(n);
  const maxGuests = new Uint8Array(n);
  const connectionFragility = new Float32Array(n);
  const weekendCashSpike = new Float32Array(n);
  const capabilityMask = new Uint32Array(n);

  let maxPriceObserved = 1000;
  let maxDurationObserved = 6;
  let maxDistanceObserved = 5;

  for (let i = 0; i < n; i++) {
    const it = items[i];
    ids[i] = it.id;
    verticalIndex[i] = VERTICAL_TO_IDX[it.vertical] ?? 0;
    regionHash[i] = fnv1a32(it.region);
    price[i] = it.price;
    effectiveCost[i] = it.effectiveCost;
    rating[i] = it.rating;
    durationHours[i] = it.durationHours;
    avgTempF[i] = it.avgTempF;
    distanceToCenterMi[i] = it.distanceToCenterMi;
    perkValue[i] = Math.max(0, it.price - it.effectiveCost);

    const savingsRatio = Math.max(0, (it.price - it.effectiveCost) / Math.max(1, it.price));
    const ringBonus = it.ring === 1 ? 0.55 : it.ring === 2 ? 0.35 : 0.05;
    pointEfficiency[i] = Math.min(1, savingsRatio * 1.4 + ringBonus);
    wifiMbps[i] = it.traitPhysics.wifiMbps;
    basePriority[i] = it.basePriority;
    maxGuests[i] = Math.min(255, Math.max(1, it.specs.maxGuests));

    const mask = computeItemCapabilityMask(it, curatedSet);
    capabilityMask[i] = mask;
    connectionFragility[i] = Math.min(
      1,
      ((mask & CapabilityBit.DIRECT_ROUTE) === 0 ? 0.45 : 0.08) +
        Math.min(0.35, it.durationHours / 18) +
        ((mask & CapabilityBit.REFUNDABLE) === 0 ? 0.2 : 0),
    );
    if (it.ring === 1 && it.aboundVilla) {
      const surge = (it.aboundVilla.friSatPtsPerNight - it.aboundVilla.sunThuPtsPerNight) / Math.max(1, it.aboundVilla.sunThuPtsPerNight);
      weekendCashSpike[i] = Math.min(1, 0.45 + Math.max(0, surge) * 0.55);
    } else {
      weekendCashSpike[i] = it.ring === 2 ? 0.4 : 0.08;
    }

    if (it.price > maxPriceObserved) maxPriceObserved = it.price;
    if (it.durationHours > maxDurationObserved) maxDurationObserved = it.durationHours;
    if (it.distanceToCenterMi > maxDistanceObserved) maxDistanceObserved = it.distanceToCenterMi;
  }

  return {
    count: n,
    ids,
    verticalIndex,
    regionHash,
    price,
    effectiveCost,
    rating,
    durationHours,
    avgTempF,
    distanceToCenterMi,
    perkValue,
    pointEfficiency,
    wifiMbps,
    basePriority,
    maxGuests,
    connectionFragility,
    weekendCashSpike,
    capabilityMask,
    maxPriceObserved,
    maxDurationObserved,
    maxDistanceObserved,
  };
}

export function createDefaultSaliencePolicy(
  overrides?: Partial<SaliencePolicyPayload>,
): EnclaveSanitizedPolicy {
  const base: SaliencePolicyPayload = {
    version: 1,
    requiredBitmask: 0,
    numericCeilings: { vetoedItemIds: [] },
    featureWeights: {
      effectiveCost: 0.95,
      rating: 1.05,
      durationHours: 0.45,
      avgTempF: 0.35,
      distanceToCenterMi: 0.5,
      perkValue: 0.65,
      pointEfficiency: 0.8,
      wifiMbps: 0.45,
      refundability: 0.4,
      groupConsensus: 0.55,
    },
    widgetSalience: {
      AttributionSteeringBar: 0.92,
      ScrubbablePhotoStrip: 0.9,
      DateFlexSparkline: 0.88,
      MvcSplitStayPill: 0.96,
      DualValuationLedger: 0.9,
      TraitPhysicsRow: 0.82,
      MiniNeighborhoodMap: 0.78,
      OnTripQrPass: 1.0,
      LocalLanguageTaxiCard: 0.94,
      MultilingualAllergyCard: 0.92,
      MvcVillaUtilityNote: 0.88,
    },
    portfolioQuotas: { coreFitRatio: 0.62, paretoContrastRatio: 0.24, opportunityProbeRatio: 0.14 },
    ...overrides,
  };
  return sealEnclaveSanitizedPolicy(base);
}

export interface ColumnarEvaluation {
  index: number;
  id: string;
  isFeasible: boolean;
  score: number;
  attributions: AttributionChip[];
  portfolioRole: PortfolioRole;
}

export interface ColumnarEvalResult {
  evaluations: ColumnarEvaluation[];
  feasibleCount: number;
  durationMs: number;
}

const DIMS: readonly SalienceDimensionKey[] = [
  'effectiveCost', 'rating', 'durationHours', 'avgTempF', 'distanceToCenterMi',
  'perkValue', 'pointEfficiency', 'wifiMbps', 'refundability', 'groupConsensus',
];
const DIM_KEYS: readonly string[] = DIMS.map((d) => `attr-${d}`);
const DIM_LABELS: readonly string[] = [
  'Net Value Fit', 'Top Guest Rating', 'Fast Transit', 'Ideal Climate', 'Central Access',
  'Loyalty Offset', 'Point Arbitrage', 'Fast Work Wi-Fi', 'Refundable Flex', 'Consensus Fit',
];

export function evaluateColumnarCatalog(
  catalog: ColumnarCatalog,
  policy: EnclaveSanitizedPolicy,
  options?: { items?: readonly MosaicItem[]; constitution?: TripConstitution; extractAttributions?: boolean },
): ColumnarEvalResult {
  const t0 = performance.now();
  const n = catalog.count;
  const reqMask = policy.requiredBitmask;
  const ceilings = policy.numericCeilings;
  const vetoSet = ceilings.vetoedItemIds.length > 0 ? new Set(ceilings.vetoedItemIds) : null;
  const fw = policy.featureWeights;

  const invPrice = 1 / Math.max(1, catalog.maxPriceObserved);
  const invDur = 1 / Math.max(1, catalog.maxDurationObserved);
  const invDist = 1 / Math.max(1, catalog.maxDistanceObserved);
  const extractAttr = options?.extractAttributions !== false;
  const items = options?.items;
  const goals = options?.constitution?.goals;

  const evaluations = new Array<ColumnarEvaluation>(n);
  const contrib = new Float32Array(10);
  let feasibleCount = 0;

  for (let i = 0; i < n; i++) {
    const id = catalog.ids[i];
    const mask = catalog.capabilityMask[i];

    let feasible = (mask & reqMask) === reqMask;
    if (feasible && vetoSet?.has(id)) feasible = false;
    if (feasible && ceilings.maxEffectiveCost !== undefined && catalog.effectiveCost[i] > ceilings.maxEffectiveCost) feasible = false;
    if (feasible && ceilings.maxPrice !== undefined && catalog.price[i] > ceilings.maxPrice) feasible = false;
    if (feasible && ceilings.minGuests !== undefined && catalog.maxGuests[i] < ceilings.minGuests) feasible = false;
    if (feasible && ceilings.minWifiMbps !== undefined && catalog.wifiMbps[i] < ceilings.minWifiMbps) feasible = false;
    if (feasible) feasibleCount += 1;

    contrib[0] = (1 - Math.min(1, catalog.effectiveCost[i] * invPrice)) * fw.effectiveCost;
    contrib[1] = Math.max(0, Math.min(1, (catalog.rating[i] - 3.6) / 1.4)) * fw.rating;
    contrib[2] = (1 - Math.min(1, catalog.durationHours[i] * invDur)) * fw.durationHours;
    contrib[3] = Math.max(0, Math.min(1, (catalog.avgTempF[i] - 35) / 55)) * fw.avgTempF;
    contrib[4] = (1 - Math.min(1, catalog.distanceToCenterMi[i] * invDist)) * fw.distanceToCenterMi;
    contrib[5] = Math.min(1, catalog.perkValue[i] / Math.max(250, catalog.price[i] * 0.35)) * fw.perkValue;
    contrib[6] = catalog.pointEfficiency[i] * fw.pointEfficiency;
    contrib[7] = Math.min(1, catalog.wifiMbps[i] / 250) * fw.wifiMbps;
    contrib[8] = ((mask & CapabilityBit.REFUNDABLE) !== 0 ? 1 : 0) * fw.refundability;
    contrib[9] = 0.55 * fw.groupConsensus;

    let raw = catalog.basePriority[i] * 0.6 + computeInteractionScoreAdjustment(catalog, i, policy);
    for (let k = 0; k < 10; k++) raw += contrib[k];

    if (items && goals?.length) {
      const it = items[i];
      let hits = 0;
      for (let g = 0; g < it.goalTags.length; g++) {
        if (goals.includes(it.goalTags[g])) hits += 1;
      }
      if (hits > 0) raw *= 1 + hits * 0.18;
      if (it.isHero) raw *= 1.12;
    }

    if (policy.agencyCuratedBoost && policy.agencyCuratedBoost > 1 && (mask & CapabilityBit.CURATED_PREFERRED) !== 0) {
      raw *= Math.max(1.15, Math.min(1.6, policy.agencyCuratedBoost));
    }

    if (!feasible) raw *= 0.32;
    const score = Math.round(Math.max(0.45, Math.min(5.2, raw)) * 1000) * 0.001;

    const attributions: AttributionChip[] = [];
    if (extractAttr && feasible) {
      let i1 = -1, i2 = -1, i3 = -1;
      let v1 = -Infinity, v2 = -Infinity, v3 = -Infinity;
      let posSum = 0;
      for (let k = 0; k < 10; k++) {
        const v = contrib[k];
        if (v > 0) posSum += v;
        if (v > v1) { v3 = v2; i3 = i2; v2 = v1; i2 = i1; v1 = v; i1 = k; }
        else if (v > v2) { v3 = v2; i3 = i2; v2 = v; i2 = k; }
        else if (v > v3) { v3 = v; i3 = k; }
      }
      const invSum = 1 / Math.max(0.01, posSum);
      if (i1 >= 0 && contrib[i1] > 0.01) {
        attributions.push({ key: DIM_KEYS[i1], label: DIM_LABELS[i1], dimension: DIMS[i1], weightShare: Math.round(contrib[i1] * invSum * 1000) * 0.001 });
      }
      if (i2 >= 0 && contrib[i2] > 0.01) {
        attributions.push({ key: DIM_KEYS[i2], label: DIM_LABELS[i2], dimension: DIMS[i2], weightShare: Math.round(contrib[i2] * invSum * 1000) * 0.001 });
      }
      if (i3 >= 0 && contrib[i3] > 0.01) {
        attributions.push({ key: DIM_KEYS[i3], label: DIM_LABELS[i3], dimension: DIMS[i3], weightShare: Math.round(contrib[i3] * invSum * 1000) * 0.001 });
      }
    }

    const portfolioRole: PortfolioRole =
      (mask & CapabilityBit.MVC_RING_1) !== 0
        ? 'opportunity_probe'
        : i % 5 === 0
          ? 'pareto_contrast'
          : 'core_fit';

    evaluations[i] = { index: i, id, isFeasible: feasible, score, attributions, portfolioRole };
  }

  if (n <= 1200) {
    rebalancePortfolioMmr(evaluations, catalog, policy);
  }
  return { evaluations, feasibleCount, durationMs: Number((performance.now() - t0).toFixed(3)) };
}
