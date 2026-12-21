import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CompanionRelayServer } from '@oasis/companion-relay';
import {
  CATALOG_ITEMS,
  computeEffectiveCostBreakdown,
  computeMvcFifoBurnPlan,
  computeMvcSplitStayOptions,
  DEFAULT_LOYALTY_WALLET,
  evaluateBonvoyConversionDilution,
  evaluateProactivePortfolioWatchers,
  getMvcTierRule,
  inferMvcTierFromPoints,
  MVC_ABOUND_CARTRIDGE,
} from '@oasis/shared';

describe('Layer 4 — Executable cartridge.json MVC Abound Overlay & Loyalty Engine', () => {
  it('binds directly to skills/oasis-trip-orchestrator/partners/mvc-abound/cartridge.json as Single Source of Truth across all 7 tiers', () => {
    const rawOnDisk = JSON.parse(
      fs.readFileSync(
        path.resolve(__dirname, '../../skills/oasis-trip-orchestrator/partners/mvc-abound/cartridge.json'),
        'utf8',
      ),
    );
    expect(MVC_ABOUND_CARTRIDGE.overlayId).toBe(rawOnDisk.overlayId);
    expect(MVC_ABOUND_CARTRIDGE.tiers).toHaveLength(7);
    expect(MVC_ABOUND_CARTRIDGE.valuationBaselines.maintenanceFeePerPoint).toBe(
      rawOnDisk.valuationBaselines.maintenanceFeePerPoint,
    );

    const tierIds = MVC_ABOUND_CARTRIDGE.tiers.map((t) => t.tierId);
    expect(tierIds).toEqual([
      'Owner',
      'Select',
      'Executive',
      'Presidential',
      'Chairmans_Club',
      'Reserve',
      'Pinnacle',
    ]);

    // Reserve (30k+) & Pinnacle (50k+) require developer-qualifying points
    expect(inferMvcTierFromPoints(55_000, true).tierId).toBe('Pinnacle');
    expect(inferMvcTierFromPoints(55_000, false).tierId).toBe('Chairmans_Club');
    expect(getMvcTierRule('Pinnacle').lastMinuteDiscountPercent).toBe(50);
    expect(getMvcTierRule('Pinnacle').bankingDeadlineDaysBeforeUseYearEnd).toBe(14);
    expect(getMvcTierRule('Owner').bankingDeadlineDaysBeforeUseYearEnd).toBe(180);
  });

  it('executes strict FIFO bucket burn, last-minute tier discounts, and Bonvoy dilution warnings', () => {
    // 25 days before check-in -> Reserve gets 40% last-minute discount (window 60d) and can burn Holding Account (window 120d)
    const burn = computeMvcFifoBurnPlan({
      tierId: 'Reserve',
      developerQualifying: true,
      totalPointsRequired: 5000,
      daysUntilCheckIn: 25,
      pointBuckets: {
        holdingAccount: 1000,
        bankedExpiring: 1200,
        currentUseYear: 10000,
        borrowableNextYear: 5000,
        enrolledWeeksAvailable: 1,
        hotelLoyaltyPoints: 200000,
      },
    });

    const reserveRule = getMvcTierRule('Reserve');
    expect(burn.discountPercentApplied).toBe(reserveRule.lastMinuteDiscountPercent);
    const expectedNet = Math.ceil(5000 * (1 - reserveRule.lastMinuteDiscountPercent / 100));
    expect(burn.netPointsRequired).toBe(expectedNet);
    // Strict FIFO order: holdingAccount (1000) -> bankedExpiring (1200) -> currentUseYearBankable (rest)
    expect(burn.steps[0].bucket).toBe('holdingAccount');
    expect(burn.steps[0].pointsBurned).toBe(1000);
    expect(burn.steps[1].bucket).toBe('bankedExpiring');
    expect(burn.steps[1].pointsBurned).toBe(1200);
    expect(burn.shortfallPoints).toBe(0);
    expect(burn.duesEquivalentUsd).toBeCloseTo(
      expectedNet * MVC_ABOUND_CARTRIDGE.valuationBaselines.maintenanceFeePerPoint,
      1,
    );

    // Bonvoy conversion dilution: Owner 45:1 at $0.008 = $0.36/pt vs $0.8148/pt dues -> clearly dilutive
    const ownerDilution = evaluateBonvoyConversionDilution('Owner', 2000);
    expect(ownerDilution.conversionRatio).toBe(45);
    expect(ownerDilution.isDilutive).toBe(true);
    expect(ownerDilution.warningMessage).toContain('45:1');

    const pinnacleDilution = evaluateBonvoyConversionDilution('Pinnacle', 2000);
    expect(pinnacleDilution.conversionRatio).toBe(75);
    expect(pinnacleDilution.isDilutive).toBe(true);
    expect(pinnacleDilution.effectiveUsdPerClubPoint).toBeCloseTo(0.6, 2);
  });

  it('computes Options A/B/C Split-Stay Arbitrage for Ring 1 MVC villas and Tab 1 Effective Cost netting', () => {
    const mauiVilla = CATALOG_ITEMS.find((i) => i.ring === 1 && i.aboundVilla);
    expect(mauiVilla).toBeDefined();

    const options = computeMvcSplitStayOptions({
      item: mauiVilla!,
      tierId: 'Chairmans_Club',
      villaLayout: '2BR Lock-Off',
      daysUntilCheckIn: 45,
      pace: 0.6,
      pointBuckets: DEFAULT_LOYALTY_WALLET.mvcPointBuckets!,
    });

    expect(options.map((o) => o.optionId)).toEqual(['option_a', 'option_b', 'option_c']);
    expect(options[0].roomMoves).toBe(0);
    expect(options[1].requiresRoomContinuityRequest).toBe(true);
    expect(options[2].roomMoves).toBe(1);
    expect(options.filter((o) => o.recommended)).toHaveLength(1);

    // Slow pace with infants/mobility should prefer 0 room moves (Option A or Option B)
    const slowOptions = computeMvcSplitStayOptions({
      item: mauiVilla!,
      tierId: 'Chairmans_Club',
      villaLayout: '2BR Lock-Off',
      daysUntilCheckIn: 90,
      pace: 0.2,
      hasInfantsOrMobility: true,
      pointBuckets: DEFAULT_LOYALTY_WALLET.mvcPointBuckets!,
    });
    const slowRec = slowOptions.find((o) => o.recommended);
    expect(slowRec?.roomMoves).toBe(0);

    // Tab 1 Effective Cost breakdown nets CSR + Amex FHR + Bonvoy perks
    const ring2Hotel = CATALOG_ITEMS.find((i) => i.ring === 2 && i.bonvoyBridge) ?? CATALOG_ITEMS[0];
    const eff = computeEffectiveCostBreakdown(ring2Hotel, DEFAULT_LOYALTY_WALLET);
    expect(eff.savingsTotal).toBeGreaterThan(0);
    expect(eff.netEffectiveCost).toBeLessThan(eff.retailPrice + eff.mandatoryLocalFee);
  });

  it('fires proactive Banking Cliff, Holding Rescue, Last-Minute Reprice, 61d Churn, and Cash Drop watchers from cartridge rules', () => {
    // Owner banking deadline = 180d before use-year end; daysUntilUseYearEnd = 185 => 5d to banking cliff (critical!)
    const alerts = evaluateProactivePortfolioWatchers({
      tripId: 'trip-maui',
      overlay: {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Owner',
        developerQualifying: false,
        pointBuckets: {
          holdingAccount: 900,
          bankedExpiring: 1000,
          currentUseYear: 4500,
          borrowableNextYear: 2000,
          enrolledWeeksAvailable: 1,
          hotelLoyaltyPoints: 80000,
        },
        canvasScope: 'open_market_plus_member',
      },
      daysUntilUseYearEnd: 185,
      daysUntilCheckIn: 62, // Within 61-68d penalty-free cancellation churn window!
      watchedCashItems: [
        {
          itemId: 'maui-hotel-1',
          title: 'Wailea Beach Resort',
          baselinePrice: 3200,
          currentPrice: 2700,
        },
      ],
    });

    const categories = new Set(alerts.map((a) => a.category));
    expect(categories.has('banking_cliff')).toBe(true);
    expect(categories.has('cancellation_churn_61d')).toBe(true);
    expect(categories.has('cash_price_drop')).toBe(true);

    const bankingAlert = alerts.find((a) => a.category === 'banking_cliff');
    expect(bankingAlert?.severity).toBe('critical');

    // Reserve at 45d out triggers both holding_rescue (<=120d window) and last_minute_reprice (<=60d window)
    const reserveAlerts = evaluateProactivePortfolioWatchers({
      tripId: 'trip-maui',
      overlay: {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Reserve',
        developerQualifying: true,
        pointBuckets: {
          holdingAccount: 900,
          bankedExpiring: 1000,
          currentUseYear: 12000,
          borrowableNextYear: 2000,
          enrolledWeeksAvailable: 1,
          hotelLoyaltyPoints: 80000,
        },
        canvasScope: 'open_market_plus_member',
      },
      daysUntilUseYearEnd: 90,
      daysUntilCheckIn: 45,
    });
    const reserveCats = new Set(reserveAlerts.map((a) => a.category));
    expect(reserveCats.has('holding_rescue')).toBe(true);
    expect(reserveCats.has('last_minute_reprice')).toBe(true);

    // CompanionRelayServer lid-closed sweep shares the exact same isomorphic cartridge engine
    const relay = new CompanionRelayServer('test-secret');
    const relayAlerts = relay.runPortfolioWatcherSweep({
      tripId: 'trip-maui',
      overlay: {
        overlayId: 'partner:mvc_abound',
        memberTier: 'Reserve',
        developerQualifying: true,
        pointBuckets: { holdingAccount: 1200, currentUseYear: 8000 },
        canvasScope: 'open_market_plus_member',
      },
      daysUntilUseYearEnd: 40,
      daysUntilCheckIn: 30,
    });
    expect(relayAlerts.length).toBeGreaterThanOrEqual(2);
    expect(relayAlerts.some((a) => a.category === 'holding_rescue')).toBe(true);
  });
});
