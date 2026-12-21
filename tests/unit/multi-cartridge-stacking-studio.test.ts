import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BUILTIN_PARTNER_CARTRIDGES,
  CATALOG_ITEMS,
  cloneCartridgeDraft,
  computeEffectiveCostBreakdown,
  DEFAULT_LOYALTY_WALLET,
  getPartnerCartridge,
  simulateCartridgeCohortImpact,
  stackPartnerCartridges,
  validatePartnerCartridge,
  type MosaicItem,
  type PartnerCartridgeV2,
} from '@oasis/shared';
import {
  LATEST_SQLITE_SCHEMA_VERSION,
  MarketplaceSqliteStore,
  OasisSqliteStore,
} from '../../apps/desktop-electron/src';

function makeBonvoyResortItem(): MosaicItem {
  const base = CATALOG_ITEMS.find((i) => i.aboundVilla || i.bonvoyBridge) ?? CATALOG_ITEMS[0];
  return {
    ...base,
    id: 'test-mvc-maui-stack',
    title: "Marriott's Maui Ocean Club",
    vertical: 'resort',
    ring: 1,
    price: 2400,
    effectiveCost: 2400,
    mandatoryLocalFee: 40,
    specs: { ...base.specs, directFlight: false },
    bonvoyBridge: {
      brand: 'Marriott Vacation Club',
      pointsPerNight: 65_000,
      fifthNightFreeEligible: true,
      eliteBreakfastIncluded: true,
      elitePerks: ['Daily breakfast for 2', 'Late checkout'],
    },
  };
}

describe('Layer 10 — Multi-Cartridge Registry, Non-Double-Counted Stacking, Enterprise Studio & SQLite v9', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('1. validates all 4 built-in partner cartridges and rejects malformed cartridge payloads', () => {
    const ids = BUILTIN_PARTNER_CARTRIDGES.map((c) => c.overlayId);
    expect(ids).toEqual([
      'partner:mvc_abound',
      'partner:hgv_max',
      'partner:amex_fhr_chase_edit',
      'partner:virtuoso_stars',
    ]);

    for (const cartridge of BUILTIN_PARTNER_CARTRIDGES) {
      const check = validatePartnerCartridge(cartridge);
      expect(check.valid, `${cartridge.overlayId}: ${check.errors.join('; ')}`).toBe(true);
      expect(check.errors).toEqual([]);
      expect(getPartnerCartridge(cartridge.overlayId)?.brandName).toBe(cartridge.brandName);
    }

    const base = JSON.parse(JSON.stringify(BUILTIN_PARTNER_CARTRIDGES[0])) as Record<string, any>;

    const badId = validatePartnerCartridge({ ...base, overlayId: 'INVALID-ID!' });
    expect(badId.valid).toBe(false);
    expect(badId.errors.some((e) => e.includes('overlayId'))).toBe(true);

    const extraProp = validatePartnerCartridge({ ...base, rogueField: true });
    expect(extraProp.valid).toBe(false);
    expect(extraProp.errors.some((e) => e.includes('additionalProperties: false'))).toBe(true);

    const badHex = validatePartnerCartridge({
      ...base,
      uiTokens: { ...base.uiTokens, accentHex: 'orange' },
    });
    expect(badHex.valid).toBe(false);
    expect(badHex.errors.some((e) => e.includes('accentHex'))).toBe(true);

    const badDiscount = validatePartnerCartridge({
      ...base,
      tiers: [
        {
          ...base.tiers[0],
          lastMinuteDiscountPercent: 140,
          ownerCashRentalDiscountPercent: { min: 65, max: 35 },
        },
      ],
    });
    expect(badDiscount.valid).toBe(false);
    expect(badDiscount.errors.some((e) => e.includes('lastMinuteDiscountPercent'))).toBe(true);
    expect(badDiscount.errors.some((e) => e.includes('ownerCashRentalDiscountPercent'))).toBe(true);
  });

  it('2. stacks MVC Abound (Reserve) + Amex FHR + Virtuoso/STARS without double-counting overlapping perks', () => {
    const item = makeBonvoyResortItem();
    const activeCartridges = [
      { overlayId: 'partner:mvc_abound', tierId: 'Reserve' },
      { overlayId: 'partner:amex_fhr_chase_edit', tierId: 'Amex_FHR' },
      { overlayId: 'partner:virtuoso_stars', tierId: 'Marriott_STARS_Luminous' },
    ];

    const stacked = stackPartnerCartridges({
      item,
      wallet: DEFAULT_LOYALTY_WALLET,
      activeCartridges,
      nights: 5,
    });

    expect(stacked.activeOverlayIds).toEqual([
      'partner:mvc_abound',
      'partner:amex_fhr_chase_edit',
      'partner:virtuoso_stars',
    ]);

    const breakfasts = stacked.appliedPerks.filter((p) => p.slot === 'breakfast_for_two');
    const supersededBreakfasts = stacked.supersededPerks.filter((p) => p.slot === 'breakfast_for_two');
    expect(breakfasts).toHaveLength(1);
    expect(breakfasts[0].sourceId).toBe('cartridge:partner:mvc_abound:breakfast');
    expect(breakfasts[0].valueUsd).toBe(275);
    expect(supersededBreakfasts.length).toBeGreaterThanOrEqual(2);
    expect(supersededBreakfasts.every((p) => p.supersededBy === breakfasts[0].sourceId)).toBe(true);

    const lateCheckouts = stacked.appliedPerks.filter((p) => p.slot === 'late_checkout');
    expect(lateCheckouts).toHaveLength(1);
    expect(lateCheckouts[0].sourceId).toBe('cartridge:partner:amex_fhr_chase_edit:fhr:late_checkout');
    expect(lateCheckouts[0].valueUsd).toBe(60);

    const upgrades = stacked.appliedPerks.filter((p) => p.slot === 'room_upgrade');
    expect(upgrades).toHaveLength(1);
    expect(upgrades[0].valueUsd).toBe(80);

    const expCredits = stacked.appliedPerks.filter((p) => p.slot === 'property_experience_credit');
    expect(expCredits).toHaveLength(1);
    expect(expCredits[0].valueUsd).toBe(100);

    expect(stacked.totalCardAndStatementCreditsUsd).toBe(500);
    expect(stacked.totalMemberDiscountUsd).toBe(840);
    expect(stacked.totalNonDoubleCountedPerksUsd).toBe(515);
    expect(stacked.totalStackedSavingsUsd).toBe(1855);
    expect(stacked.attributionChips.length).toBe(3);
    expect(stacked.attributionChips.map((c) => c.key)).toEqual([
      'stack:credits',
      'stack:perks',
      'stack:member_discount',
    ]);

    const cost = computeEffectiveCostBreakdown(item, DEFAULT_LOYALTY_WALLET, {
      nights: 5,
      applyPointsOrFna: false,
      activeCartridges,
    });
    expect(cost.cardCreditOffset).toBe(stacked.totalCardAndStatementCreditsUsd);
    expect(cost.elitePerkValue).toBe(
      stacked.totalNonDoubleCountedPerksUsd + stacked.totalMemberDiscountUsd,
    );
    expect(cost.netEffectiveCost).toBe(2440 - 1855);
    expect(cost.savingsTotal).toBe(1855);
  });

  it('3. supports Enterprise Cartridge Studio cloning, tuning, cohort simulation, and JSON round-trip validation', () => {
    expect(() => cloneCartridgeDraft('partner:unknown', 'partner:test')).toThrow();
    expect(() => cloneCartridgeDraft('partner:mvc_abound', 'bad-id')).toThrow();

    const baseline = cloneCartridgeDraft('partner:mvc_abound', 'partner:acme_baseline', 'Acme Baseline');
    const tuned = cloneCartridgeDraft('partner:mvc_abound', 'partner:acme_tuned', 'Acme Tuned Club');

    tuned.tiers = tuned.tiers.map((tier) => ({
      ...tier,
      lastMinuteDiscountPercent: Math.min(80, tier.lastMinuteDiscountPercent + 20),
      bankingDeadlineDaysBeforeUseYearEnd: Math.max(7, Math.floor(tier.bankingDeadlineDaysBeforeUseYearEnd / 2)),
      autoBankOptInPercent: 100,
    }));
    tuned.watcherTriggers = {
      ...tuned.watcherTriggers,
      bankingCliffAlertDays: [90, 45, 14],
      cancellationChurnWindowDays: 90,
      holdingAccountRescueEnabled: true,
    };

    const baseImpact = simulateCartridgeCohortImpact(baseline, {
      baselineOwners: 1500,
      avgAnnualPoints: 10_000,
    });
    const tunedImpact = simulateCartridgeCohortImpact(tuned, {
      baselineOwners: 1500,
      avgAnnualPoints: 10_000,
    });

    expect(tunedImpact.pointUtilizationPct).toBeGreaterThan(baseImpact.pointUtilizationPct);
    expect(tunedImpact.projectedRetentionLiftPct).toBeGreaterThan(baseImpact.projectedRetentionLiftPct);
    expect(tunedImpact.savedBreakageUsd).toBeGreaterThan(baseImpact.savedBreakageUsd);
    expect(tunedImpact.churnFillCaptureRatePct).toBeGreaterThan(baseImpact.churnFillCaptureRatePct);

    const exportedJson = JSON.stringify(tuned, null, 2);
    const reimported = JSON.parse(exportedJson) as PartnerCartridgeV2;
    const roundTripCheck = validatePartnerCartridge(reimported);
    expect(roundTripCheck.valid, roundTripCheck.errors.join('; ')).toBe(true);
    expect(reimported.overlayId).toBe('partner:acme_tuned');
    expect(reimported.brandName).toBe('Acme Tuned Club');
  });

  it('4. migrates OasisSqliteStore to schema v9 and persists MarketplaceSqliteStore CRUD across reopen', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v9-sqlite-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'oasis-v2.sqlite');

    const db1 = new OasisSqliteStore(dbPath);
    expect(LATEST_SQLITE_SCHEMA_VERSION).toBeGreaterThanOrEqual(9);
    expect(db1.getUserVersion()).toBeGreaterThanOrEqual(9);

    const mkt1 = new MarketplaceSqliteStore(db1);
    const customCartridge = cloneCartridgeDraft(
      'partner:hgv_max',
      'partner:custom_club_alpha',
      'Custom Club Alpha',
    );

    mkt1.saveSponsoredListing({
      listingId: 'lst-1',
      tripId: 'trip-maui',
      kind: 'p2p_local_offer',
      disclosureLabel: 'Local Business',
      sponsorName: 'Paia Kitchen',
      payloadJson: JSON.stringify({ title: 'Tasting Menu', discountUsd: 25 }),
      createdAt: 1700000000100,
    });
    mkt1.saveSponsoredListing({
      listingId: 'lst-2',
      tripId: 'trip-kyoto',
      kind: 'promo_deal',
      disclosureLabel: 'Partner Deal',
      sponsorName: 'Kyoto Stay Partners',
      payloadJson: JSON.stringify({ title: 'Ryokan Rebate', discountUsd: 120 }),
      createdAt: 1700000000200,
    });
    mkt1.saveSweepstakesEntry({
      entryId: 'swp-1',
      sweepstakesId: 'swp-maui-2026',
      tripId: 'trip-maui',
      itemId: 'spon-sweep-maui-catamaran',
      confirmationCode: 'SWP-ABCD-1234',
      noPurchaseAck: true,
      enteredAt: 1700000000300,
    });
    mkt1.saveCustomCartridge({
      overlayId: customCartridge.overlayId,
      brandName: customCartridge.brandName,
      schemaVersion: customCartridge.schemaVersion,
      cartridgeJson: JSON.stringify(customCartridge),
      updatedAt: 1700000000400,
    });
    db1.close();

    const db2 = new OasisSqliteStore(dbPath);
    expect(db2.getUserVersion()).toBeGreaterThanOrEqual(9);
    const mkt2 = new MarketplaceSqliteStore(db2);

    expect(mkt2.listSponsoredListings()).toHaveLength(2);
    expect(mkt2.listSponsoredListings('trip-maui')).toMatchObject([
      { listingId: 'lst-1', kind: 'p2p_local_offer', sponsorName: 'Paia Kitchen' },
    ]);

    mkt2.saveSponsoredListing({
      listingId: 'lst-1',
      tripId: 'trip-maui',
      kind: 'p2p_local_offer',
      disclosureLabel: 'Local Business',
      sponsorName: 'Paia Kitchen Updated',
      payloadJson: JSON.stringify({ title: 'Tasting Menu v2', discountUsd: 30 }),
      createdAt: 1700000000500,
    });
    expect(mkt2.listSponsoredListings('trip-maui')[0].sponsorName).toBe('Paia Kitchen Updated');
    expect(mkt2.deleteSponsoredListing('lst-1')).toBe(true);
    expect(mkt2.deleteSponsoredListing('lst-missing')).toBe(false);
    expect(mkt2.listSponsoredListings('trip-maui')).toHaveLength(0);

    expect(mkt2.listSweepstakesEntries('trip-maui')).toMatchObject([
      { entryId: 'swp-1', confirmationCode: 'SWP-ABCD-1234', noPurchaseAck: true },
    ]);
    expect(mkt2.listSweepstakesEntries('trip-kyoto')).toHaveLength(0);

    const savedCartridges = mkt2.listCustomCartridges();
    expect(savedCartridges).toHaveLength(1);
    expect(savedCartridges[0]).toMatchObject({
      overlayId: 'partner:custom_club_alpha',
      brandName: 'Custom Club Alpha',
      schemaVersion: '2.0.0',
    });
    expect(validatePartnerCartridge(JSON.parse(savedCartridges[0].cartridgeJson)).valid).toBe(true);
    expect(mkt2.deleteCustomCartridge('partner:custom_club_alpha')).toBe(true);
    expect(mkt2.listCustomCartridges()).toHaveLength(0);

    db2.close();
  });
});
