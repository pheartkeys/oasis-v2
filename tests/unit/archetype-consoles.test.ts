import { describe, expect, it } from 'vitest';
import {
  ALL_USER_ARCHETYPES,
  buildCoordinatorLogisticsMatrix,
  CATALOG_ITEMS,
  computeOasisFleetOpsState,
  computeSoloInGroupConsoleState,
  computeSoloTravelerConsoleState,
  computeVoEnterpriseYieldState,
  computeVoMemberConsoleState,
  createDefaultTripDnaV2,
  DEFAULT_LOYALTY_WALLET,
  exportCoordinatorSplitFolioCsv,
  getArchetypeExperienceConfig,
} from '@oasis/shared';

describe('Layer 6 — All 7 Standardized Archetype Console Engines', () => {
  it('provides tailored chrome flags and quick-chips for all 7 canonical UserArchetypeId roles', () => {
    expect(ALL_USER_ARCHETYPES).toHaveLength(7);
    for (const arch of ALL_USER_ARCHETYPES) {
      const cfg = getArchetypeExperienceConfig(arch);
      expect(cfg.archetype).toBe(arch);
      expect(cfg.consoleTitle.length).toBeGreaterThan(3);
      expect(cfg.quickChips.length).toBeGreaterThanOrEqual(2);
    }
    expect(getArchetypeExperienceConfig('solo_traveler').chrome.suppressMultiplayer).toBe(true);
    expect(getArchetypeExperienceConfig('travel_coordinator').chrome.suppressCommissions).toBe(true);
    expect(getArchetypeExperienceConfig('travel_agent').chrome.showBackstageSwitch).toBe(true);
    expect(getArchetypeExperienceConfig('vo_ts_vc_member').chrome.highlightFifoBar).toBe(true);
  });

  it('computes solo_traveler, solo_in_group, and travel_coordinator (10-40 attendees, compliance, zero-commission Split-Folio CSV)', () => {
    const solo = computeSoloTravelerConsoleState(
      CATALOG_ITEMS.slice(0, 30),
      [],
      createDefaultTripDnaV2({ userArchetype: 'solo_traveler', velocityMode: 'express' }),
    );
    expect(solo.expressModeRecommended).toBe(true);
    expect(solo.quickPinPicks.length).toBeGreaterThanOrEqual(1);

    const soloGroup = computeSoloInGroupConsoleState({
      items: CATALOG_ITEMS.slice(0, 20),
      activeUserId: 'user-alex',
      personalOriginIata: 'LAX',
      anonymousComfortCap: 420,
      votesByItemId: { [CATALOG_ITEMS[1].id]: { upvotes: ['user-maya', 'peer-sarah'], vetoes: [] } },
      personalShareUsd: 1120,
    });
    expect(soloGroup.originBadge).toContain('LAX');
    expect(soloGroup.comfortCapStatus).toMatch(/Shuttle Diplomacy|420/i);

    const matrix = buildCoordinatorLogisticsMatrix({ destination: 'Austin, Texas', perDiemCapUsd: 400, attendeeCount: 24 });
    expect(matrix.attendees).toHaveLength(24);
    expect(matrix.compliantCount + matrix.exceptionCount).toBe(24);
    expect(Object.keys(matrix.waveCounts).length).toBeGreaterThanOrEqual(2);
    expect(matrix.waveCounts['Wave A: 11:00–12:15'] + matrix.waveCounts['Wave B: 12:30–13:45']).toBe(24);

    const csv = exportCoordinatorSplitFolioCsv(matrix);
    expect(csv).toContain('AttendeeId,AttendeeName,Department,CostCenter');
    expect(csv.toLowerCase()).not.toContain('commission');
    expect(csv.toLowerCase()).not.toContain('markup');
    expect(csv.toLowerCase()).not.toContain('hostsplit');
  });

  it('computes vo_ts_vc_member FIFO survival, vo_ts_vc_company_member cliff cohorts/61d churn, and oasis_company_member Fleet Ops telemetry', () => {
    const voMember = computeVoMemberConsoleState(DEFAULT_LOYALTY_WALLET, CATALOG_ITEMS);
    expect(voMember.effectiveTierId).toBe('Reserve');
    expect(voMember.fifoSurvival.holdingAccount).toBe(1200);
    expect(voMember.sunThuBridgeItems.length).toBeGreaterThanOrEqual(1);

    const voEnterprise = computeVoEnterpriseYieldState(CATALOG_ITEMS);
    expect(voEnterprise.cohorts.length).toBeGreaterThanOrEqual(3);
    expect(voEnterprise.churnVillaMatches.length).toBeGreaterThanOrEqual(1);
    expect(voEnterprise.cartridgeSummary.tierCount).toBe(7);
    expect(voEnterprise.outreachDrafts.every((d) => d.autonomyTier === 2)).toBe(true);

    const fleetOps = computeOasisFleetOpsState({
      dagTracesCount: 18,
      poolHeadroomPct: 84,
      scoutPagesAudited: 12,
      avgDistilledTokens: 480,
      fpsEstimate: 60,
    });
    expect(fleetOps.tokenSavingsPct).toBeGreaterThan(90);
    expect(fleetOps.cartridgeValidation.valid).toBe(true);
    expect(fleetOps.cartridgeValidation.tierCount).toBe(7);
    expect(fleetOps.frameBudgetMs).toBeLessThanOrEqual(16.7);
  });
});
