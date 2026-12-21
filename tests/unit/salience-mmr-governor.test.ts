import { describe, expect, it } from 'vitest';
import {
  AttentionGovernor,
  buildColumnarCatalog,
  CapabilityBit,
  CATALOG_ITEMS,
  compileSaliencePolicy,
  createDefaultTripDnaV2,
  evaluateColumnarCatalog,
  rebalancePortfolioMmr,
  resetLearnedTendencies,
} from '@oasis/shared';

describe('Two-Speed Salience Compiler, MMR Portfolio Balancer & Attention Governor', () => {
  it('compiles < 4 KB EnclaveSanitizedPolicy in < 5ms enforcing 5-level Precedence Hierarchy, dual-clock runway, and 4 coupled interactions', () => {
    const dna = createDefaultTripDnaV2({
      activeTraits: ['vacation_ownership', 'bleisure_corporate', 'accessibility_care_family', 'group_mediation'],
      subTriggers: [
        'manual_wheelchair_or_step_free',
        'cruise_embarkation_anchor',
        'holding_account_points',
        'remote_work_calls',
      ],
    });

    const compiled = compileSaliencePolicy({
      tripDna: dna,
      daysUntilDeparture: 42,
      budgetCommittedRatio: 0.82,
      anonymousComfortCap: 380,
      vetoedItemIds: ['veto-1'],
      minGuests: 4,
      groupDivergenceScore: 0.8,
      hasExpiringFifoPoints: true,
      emaTendencies: { effectiveCost: 0.99, rating: -0.99 }, // must clamp to [-0.18, +0.18]
      userWeightNudges: { perkValue: 0.25 },
    });

    expect(compiled.meta.compileDurationMs).toBeLessThan(5);
    expect(compiled.meta.payloadBytes).toBeLessThan(4096);
    expect((compiled.policy.requiredBitmask & CapabilityBit.STEP_FREE) !== 0).toBe(true);
    expect((compiled.policy.requiredBitmask & CapabilityBit.DIRECT_ROUTE) !== 0).toBe(true);
    expect((compiled.policy.requiredBitmask & CapabilityBit.OCCUPANCY_4PLUS) !== 0).toBe(true);
    expect((compiled.policy.requiredBitmask & CapabilityBit.FAST_WIFI) !== 0).toBe(true);
    expect(compiled.policy.numericCeilings.maxEffectiveCost).toBe(380);
    expect(compiled.policy.numericCeilings.vetoedItemIds).toEqual(['veto-1']);
    expect(compiled.meta.temporalRunwayBand).toBe('cliff_30_90d');
    expect(compiled.meta.resourcePressureActive).toBe(true);
    expect(compiled.meta.interactions.hardEvent_x_connectionFragility).toBeGreaterThan(0.7);
    expect(compiled.meta.interactions.expiringFifoPoints_x_weekendCashSpike).toBeGreaterThan(0.7);
    expect(compiled.meta.interactions.bleisureWork_x_quietWifi).toBeGreaterThan(0.7);

    // Reset Learned Tendencies zeroes all EMA dimensions
    const zeroed = resetLearnedTendencies();
    expect(Object.values(zeroed).every((v) => v === 0)).toBe(true);
  });

  it('balances MMR portfolio quotas (core_fit / pareto_contrast / opportunity_probe) across columnar evaluations', () => {
    const columnar = buildColumnarCatalog(CATALOG_ITEMS);
    const { policy } = compileSaliencePolicy({ tripDna: createDefaultTripDnaV2() });
    const evalOut = evaluateColumnarCatalog(columnar, policy, { items: CATALOG_ITEMS });
    const mmr = rebalancePortfolioMmr(evalOut.evaluations, columnar, policy);

    expect(mmr.counts.core_fit).toBeGreaterThan(0);
    expect(mmr.counts.pareto_contrast).toBeGreaterThan(0);
    expect(mmr.counts.opportunity_probe).toBeGreaterThan(0);
    expect(Math.abs(mmr.ratios.core_fit - policy.portfolioQuotas.coreFitRatio)).toBeLessThan(0.08);
  });

  it('enforces 10% weight-shift damper, 1600ms batch cooldown, hover/LOD3+ freeze, <= 2 ambient pills, and critical collision bypass', () => {
    const gov = new AttentionGovernor();
    const prev = compileSaliencePolicy({ tripDna: createDefaultTripDnaV2() }).policy.featureWeights;

    // < 10% shift is suppressed
    const tiny = { ...prev, rating: Number((prev.rating * 1.04).toFixed(3)) };
    expect(gov.evaluateBackgroundReflow({ prevWeights: prev, nextWeights: tiny, isCardHovered: false, lodStage: 'LOD 1', nowMs: 1000 }).shouldReflowNow).toBe(false);

    // >= 10% shift frozen on hover or LOD 3+
    const big = { ...prev, rating: Number((prev.rating * 1.25).toFixed(3)) };
    expect(gov.evaluateBackgroundReflow({ prevWeights: prev, nextWeights: big, isCardHovered: true, lodStage: 'LOD 2B', nowMs: 2000 }).frozenReason).toBe('card_hovered');
    expect(gov.evaluateBackgroundReflow({ prevWeights: prev, nextWeights: big, isCardHovered: false, lodStage: 'LOD 3', nowMs: 2100 }).frozenReason).toBe('lod_3_or_4');

    // Fires cleanly once unhovered at LOD 2B, then cools down for 1600ms
    expect(gov.evaluateBackgroundReflow({ prevWeights: prev, nextWeights: big, isCardHovered: false, lodStage: 'LOD 2B', nowMs: 3000 }).shouldReflowNow).toBe(true);
    expect(gov.evaluateBackgroundReflow({ prevWeights: prev, nextWeights: big, isCardHovered: false, lodStage: 'LOD 2B', nowMs: 3800 }).frozenReason).toBe('batch_cooldown');
    expect(gov.evaluateBackgroundReflow({ prevWeights: prev, nextWeights: big, isCardHovered: false, lodStage: 'LOD 2B', nowMs: 4700 }).shouldReflowNow).toBe(true);

    // Interruption value gate: <= 2 ambient pills + snooze + immediate critical collision bypass
    const visible = gov.selectVisiblePills(
      [
        { id: 'p1', title: 'Banking Cliff 7d', detail: '3,500 pts', category: 'banking_cliff', expectedValue: 90, cliffUrgency: 0.9, focusFriction: 10 },
        { id: 'p2', title: '61d Villa Drop', detail: 'Maui 1BR', category: 'churn_61d', expectedValue: 75, cliffUrgency: 0.8, focusFriction: 10 },
        { id: 'p3', title: 'Cash Drop', detail: '$40 off', category: 'price_drop', expectedValue: 50, cliffUrgency: 0.5, focusFriction: 10 },
        { id: 'crit', title: 'MCT Flight Collision', detail: '32m layover', category: 'schedule_collision', expectedValue: 100, cliffUrgency: 1, focusFriction: 5, isCriticalCollision: true },
      ],
      5000,
    );
    expect(visible.criticalAlerts.length).toBe(1);
    expect(visible.ambientPills.length).toBe(2);
    expect(visible.ambientPills.map((p) => p.id)).toEqual(['p1', 'p2']);

    gov.snoozeAlert('p1', 60_000, 5000);
    const afterSnooze = gov.selectVisiblePills(
      [
        { id: 'p1', title: 'Banking Cliff 7d', detail: '3,500 pts', category: 'banking_cliff', expectedValue: 90, cliffUrgency: 0.9, focusFriction: 10 },
        { id: 'p2', title: '61d Villa Drop', detail: 'Maui 1BR', category: 'churn_61d', expectedValue: 75, cliffUrgency: 0.8, focusFriction: 10 },
        { id: 'p3', title: 'Cash Drop', detail: '$40 off', category: 'price_drop', expectedValue: 50, cliffUrgency: 0.5, focusFriction: 10 },
      ],
      5100,
    );
    expect(afterSnooze.ambientPills.map((p) => p.id)).toEqual(['p2', 'p3']);
  });
});
