import {
  CapabilityBit,
  createDefaultSaliencePolicy,
} from '../spatial/columnarCatalog';
import {
  sealEnclaveSanitizedPolicy,
  type EnclaveSanitizedPolicy,
  type SalienceDimensionKey,
  type SaliencePolicyPayload,
} from '../types';
import type { ModelGovernanceEngine } from '../governance/modelGovernanceEngine';
import type {
  CompiledSalienceBundle,
  CoupledInteractionWeights,
  SalienceCompileInput,
} from './intelligenceTypes';

const EMA_CLAMP_ABS = 0.18;
const NUDGE_CLAMP_ABS = 0.5;
const WEIGHT_MIN = 0.1;
const WEIGHT_MAX = 2.4;

export function clampEmaTendency(value: number): number {
  return Number(Math.max(-EMA_CLAMP_ABS, Math.min(EMA_CLAMP_ABS, value)).toFixed(4));
}

export function resetLearnedTendencies(): Record<SalienceDimensionKey, number> {
  return {
    effectiveCost: 0,
    rating: 0,
    durationHours: 0,
    avgTempF: 0,
    distanceToCenterMi: 0,
    perkValue: 0,
    pointEfficiency: 0,
    wifiMbps: 0,
    refundability: 0,
    groupConsensus: 0,
  };
}

function clampWeight(val: number): number {
  return Number(Math.max(WEIGHT_MIN, Math.min(WEIGHT_MAX, val)).toFixed(3));
}

/**
 * Speed 1 Deterministic Salience Compiler (`< 5ms`, `< 4 KB` `EnclaveSanitizedPolicy`).
 * Strictly enforces `SKILL.md`'s 5-level Trait-Collision Precedence Hierarchy:
 *  1. Safety, Medical, Accessibility & Quarantine
 *  2. Immovable Hard-Anchor Arrival Buffers
 *  3. Tier 1 Hard Constraints, Vetoes & Anonymous Room Comfort Caps
 *  4. Irreversible Fiduciary & Point Expiration Cliffs
 *  5. Soft Taste, Pacing, Brand Perk & Point-Efficiency Optimization
 */
export function compileSaliencePolicy(
  input: SalienceCompileInput,
  prevVersion = 0,
): CompiledSalienceBundle {
  const t0 = performance.now();
  const base = createDefaultSaliencePolicy();
  const weights: Record<SalienceDimensionKey, number> = { ...base.featureWeights };
  const widgetSalience = { ...base.widgetSalience };
  const rulesApplied: string[] = [];

  const { tripDna } = input;
  const sub = new Set(tripDna.subTriggers);
  const traits = new Set(tripDna.activeTraits);
  let requiredBitmask = 0;

  // ---- LEVEL 1: Human Safety, Medical, Accessibility & Quarantine ----
  if (sub.has('powered_mobility_aid') || sub.has('manual_wheelchair_or_step_free')) {
    requiredBitmask |= CapabilityBit.STEP_FREE;
    widgetSalience.TraitPhysicsRow = 1.0;
    rulesApplied.push('L1:STEP_FREE_ENFORCED');
  }
  if (sub.has('in_cabin_pet') || sub.has('service_animal')) {
    requiredBitmask |= CapabilityBit.CABIN_PET_OK;
    widgetSalience.TraitPhysicsRow = 1.0;
    rulesApplied.push('L1:CABIN_PET_ENFORCED');
  }
  if (sub.has('chronic_fatigue_pacing') || sub.has('frail_senior_support') || sub.has('pregnancy_travel')) {
    weights.durationHours += 0.35;
    weights.distanceToCenterMi += 0.3;
    rulesApplied.push('L1:CARE_PACING_PRIORITY');
  }

  // ---- LEVEL 2: Immovable Hard-Anchor Arrival Buffers ----
  const hasHardAnchor =
    sub.has('cruise_embarkation_anchor') ||
    sub.has('wedding_or_keynote_anchor') ||
    sub.has('medical_or_exam_anchor') ||
    sub.has('client_meeting_anchor');
  if (hasHardAnchor) {
    requiredBitmask |= CapabilityBit.DIRECT_ROUTE;
    weights.durationHours += 0.4;
    weights.refundability += 0.35;
    rulesApplied.push('L2:HARD_ANCHOR_DIRECT_BUFFER');
  }

  // ---- LEVEL 3: Tier 1 Hard Constraints, Vetoes & Anonymous Comfort Caps ----
  const numericCeilings: SaliencePolicyPayload['numericCeilings'] = {
    vetoedItemIds: [...(input.vetoedItemIds ?? [])],
  };
  if (typeof input.anonymousComfortCap === 'number' && input.anonymousComfortCap > 0) {
    numericCeilings.maxEffectiveCost = input.anonymousComfortCap;
    weights.effectiveCost += 0.35;
    rulesApplied.push('L3:ANONYMOUS_COMFORT_CAP');
  }
  if (typeof input.minGuests === 'number' && input.minGuests >= 4) {
    requiredBitmask |= CapabilityBit.OCCUPANCY_4PLUS;
    numericCeilings.minGuests = input.minGuests;
    rulesApplied.push('L3:OCCUPANCY_4PLUS');
  }

  // ---- LEVEL 4: Irreversible Fiduciary & Point Expiration Cliffs ----
  const hasExpiringFifo =
    Boolean(input.hasExpiringFifoPoints) ||
    sub.has('holding_account_points') ||
    sub.has('banking_cliff_imminent') ||
    sub.has('statement_credits_expiring');
  if (hasExpiringFifo) {
    weights.pointEfficiency += 0.45;
    weights.perkValue += 0.3;
    widgetSalience.MvcSplitStayPill = 1.0;
    rulesApplied.push('L4:FIFO_POINT_CLIFF');
  }

  // ---- DUAL-CLOCK TEMPORAL & RESOURCE RUNWAY ----
  const days = input.daysUntilDeparture ?? 75;
  let temporalRunwayBand: CompiledSalienceBundle['meta']['temporalRunwayBand'] = 'standard';
  if (days < 1 || tripDna.velocityMode === 'crisis_triage' || sub.has('active_flight_disruption')) {
    temporalRunwayBand = 'crisis_under_24h';
    weights.refundability += 0.55;
    weights.durationHours += 0.45;
    weights.distanceToCenterMi += 0.3;
    rulesApplied.push('CLOCK:CRISIS_UNDER_24H');
  } else if (days > 270) {
    temporalRunwayBand = 'scarcity_270d_plus';
    weights.pointEfficiency += 0.35;
    weights.rating += 0.2;
    rulesApplied.push('CLOCK:SCARCITY_270D_PLUS');
  } else if (days >= 30 && days <= 90) {
    temporalRunwayBand = 'cliff_30_90d';
    weights.pointEfficiency += 0.25;
    weights.effectiveCost += 0.2;
    rulesApplied.push('CLOCK:CLIFF_30_90D');
  }

  const budgetPressure = (input.budgetCommittedRatio ?? 0) >= 0.75;
  const staminaPressure = (input.staminaCommittedRatio ?? 0) >= 0.75;
  const resourcePressureActive = budgetPressure || staminaPressure;
  if (budgetPressure) {
    weights.effectiveCost += 0.4;
    rulesApplied.push('RUNWAY:BUDGET_75PCT');
  }
  if (staminaPressure) {
    weights.durationHours += 0.3;
    weights.distanceToCenterMi += 0.25;
    rulesApplied.push('RUNWAY:STAMINA_75PCT');
  }

  // ---- LEVEL 5: Soft Taste, Pacing, Bleisure & Brand Perks ----
  const isBleisure = traits.has('bleisure_corporate') || sub.has('remote_work_calls');
  if (isBleisure) {
    requiredBitmask |= CapabilityBit.FAST_WIFI;
    numericCeilings.minWifiMbps = 150;
    weights.wifiMbps += 0.55;
    weights.distanceToCenterMi += 0.25;
    rulesApplied.push('L5:BLEISURE_WIFI_QUIET');
  }
  if (traits.has('vacation_ownership')) {
    weights.pointEfficiency += 0.25;
    weights.perkValue += 0.2;
  }
  if (tripDna.tripConstitution.pace <= 0.35) {
    weights.rating += 0.18;
    weights.durationHours += 0.15;
  }

  // ---- 4 COUPLED INTERACTION TERMS ----
  const groupDiv = Math.max(0, Math.min(1, input.groupDivergenceScore ?? (traits.has('group_mediation') ? 0.65 : 0.15)));
  const interactions: CoupledInteractionWeights = {
    hardEvent_x_connectionFragility: hasHardAnchor ? 0.85 : 0.15,
    expiringFifoPoints_x_weekendCashSpike: hasExpiringFifo ? 0.82 : 0.2,
    groupDivergence_x_leastMisery: Number((groupDiv * 0.9).toFixed(3)),
    bleisureWork_x_quietWifi: isBleisure ? 0.8 : 0.15,
  };

  // ---- CLAMPED EMA TENDENCIES ([-0.18, +0.18]) & USER WEIGHT NUDGES ----
  for (const key of Object.keys(weights) as SalienceDimensionKey[]) {
    const ema = clampEmaTendency(input.emaTendencies?.[key] ?? 0);
    const nudge = Math.max(-NUDGE_CLAMP_ABS, Math.min(NUDGE_CLAMP_ABS, input.userWeightNudges?.[key] ?? 0));
    weights[key] = clampWeight(weights[key] + ema + nudge);
  }

  const rawPayload: SaliencePolicyPayload & { interactionWeights?: CoupledInteractionWeights } = {
    version: prevVersion + 1,
    requiredBitmask,
    numericCeilings,
    featureWeights: weights,
    widgetSalience,
    portfolioQuotas:
      temporalRunwayBand === 'crisis_under_24h'
        ? { coreFitRatio: 0.78, paretoContrastRatio: 0.16, opportunityProbeRatio: 0.06 }
        : { coreFitRatio: 0.62, paretoContrastRatio: 0.24, opportunityProbeRatio: 0.14 },
    ...(typeof input.agencyCuratedBoost === 'number' && input.agencyCuratedBoost > 1
      ? { agencyCuratedBoost: Number(Math.max(1.15, Math.min(1.6, input.agencyCuratedBoost)).toFixed(2)) }
      : {}),
    interactionWeights: interactions,
  };

  const policy = sealEnclaveSanitizedPolicy(rawPayload);
  const payloadBytes = JSON.stringify(policy).length;

  return {
    policy,
    meta: {
      compiledAt: Date.now(),
      compileDurationMs: Number((performance.now() - t0).toFixed(3)),
      payloadBytes,
      precedenceRulesApplied: rulesApplied,
      temporalRunwayBand,
      resourcePressureActive,
      interactions,
    },
  };
}

/**
 * Non-blocking Tier Y Policy Refiner Hook: overlays bounded `[-0.25, +0.25]`
 * salience nudges suggested by `ModelGovernanceEngine` without blocking Speed 1.
 */
export async function refineSalienceWithTierY(params: {
  basePolicy: EnclaveSanitizedPolicy;
  engine: ModelGovernanceEngine;
  tripId: string;
  tripDna: SalienceCompileInput['tripDna'];
  utterance: string;
}): Promise<{ policy: EnclaveSanitizedPolicy; appliedNudges: Record<string, number> }> {
  const trace = await params.engine.execute({
    tripId: params.tripId,
    task: 'spatial_steer',
    targetSurface: 'spatial_hud',
    objective: 'min_latency',
    userArchetype: params.tripDna.userArchetype,
    tripContext: {
      velocityMode: params.tripDna.velocityMode,
      coupledConstraintCount: 1,
      activeTraitCount: params.tripDna.activeTraits.length,
    },
    opportunityValue: { estimatedSavingsUsd: 50 },
    tripDna: params.tripDna,
    userInput: params.utterance,
  });

  const nudges = trace.tierYResult?.salienceNudges ?? {};
  const nextWeights = { ...params.basePolicy.featureWeights };
  const applied: Record<string, number> = {};
  for (const [k, rawDelta] of Object.entries(nudges)) {
    if (k in nextWeights && typeof rawDelta === 'number') {
      const clamped = Math.max(-0.25, Math.min(0.25, rawDelta));
      nextWeights[k as SalienceDimensionKey] = clampWeight(nextWeights[k as SalienceDimensionKey] + clamped);
      applied[k] = clamped;
    }
  }

  return {
    policy: sealEnclaveSanitizedPolicy({
      ...params.basePolicy,
      version: params.basePolicy.version + 1,
      featureWeights: nextWeights,
    }),
    appliedNudges: applied,
  };
}
