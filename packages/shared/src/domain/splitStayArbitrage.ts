import type { AboundTierId, MosaicItem, PointBuckets, VillaLayoutType } from '../types';
import type { SplitStayArbitrageOption } from './domainTypes';
import { computeMvcFifoBurnPlan } from './loyaltyEngine';
import {
  getMvcTierRule,
  inferMvcTierFromPoints,
  MVC_ABOUND_CARTRIDGE,
} from './mvcCartridge';

export interface MvcSplitStayInput {
  item: MosaicItem;
  tierId: AboundTierId;
  villaLayout: VillaLayoutType;
  daysUntilCheckIn: number;
  pointBuckets: PointBuckets;
  /** Normalized trip pace in [0, 1]; pace < 0.35 prefers 0 room moves. */
  pace: number;
  hasInfantsOrMobility?: boolean;
  developerQualifying?: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes the canonical 3-option MVC Abound Split-Stay Arbitrage comparison
 * (`option_a`, `option_b`, `option_c`) directly from `MVC_ABOUND_CARTRIDGE`
 * and `item.aboundVilla.unitSchedules[villaLayout]`.
 */
export function computeMvcSplitStayOptions(
  input: MvcSplitStayInput,
): SplitStayArbitrageOption[] {
  const requestedTier = getMvcTierRule(input.tierId);
  const devQual = input.developerQualifying ?? !requestedTier.requiresDeveloperQualifying;
  const tier =
    requestedTier.requiresDeveloperQualifying && !devQual
      ? inferMvcTierFromPoints(requestedTier.minAnnualPoints, false)
      : requestedTier;

  const { maintenanceFeePerPoint, bonvoyPointBaselineUsd, marginalTaxEstimatePerNightUsd } =
    MVC_ABOUND_CARTRIDGE.valuationBaselines;

  const villa = input.item.aboundVilla;
  const fallbackSunThu = Math.max(250, Math.round(input.item.price / 10));
  const fallbackFriSat = Math.round(fallbackSunThu * 1.9);
  const schedule = villa?.unitSchedules?.[input.villaLayout] ?? {
    sunThuPts: villa?.sunThuPtsPerNight ?? fallbackSunThu,
    friSatPts: villa?.friSatPtsPerNight ?? fallbackFriSat,
    sqft: input.item.specs.sqft,
    maxGuests: input.item.specs.maxGuests,
  };

  const marginalTaxPerNight =
    villa?.marginalTaxPerNight ?? marginalTaxEstimatePerNightUsd.min;
  const cashRackFriSat =
    villa?.cashRackRateFriSat ?? Math.max(380, Math.round(input.item.price / 6));
  const nearbyHotelName =
    villa?.nearbyBonvoyHotelName ?? `Nearby ${MVC_ABOUND_CARTRIDGE.linkedLoyaltyProgram} Hotel`;
  const nearbyBonvoyPtsPerNight = villa?.nearbyBonvoyPtsPerNight ?? 65_000;

  // Option A: Pure Club Points — 7 Nights (5 Sun-Thu + 2 Fri-Sat), 0 room moves
  const gross7NightPts = schedule.sunThuPts * 5 + schedule.friSatPts * 2;
  const burnA = computeMvcFifoBurnPlan({
    tierId: tier.tierId,
    totalPointsRequired: gross7NightPts,
    pointBuckets: input.pointBuckets,
    daysUntilCheckIn: input.daysUntilCheckIn,
    developerQualifying: devQual,
  });
  const marginalTaxA = round2(marginalTaxPerNight * 7);
  const duesA = round2(burnA.netPointsRequired * maintenanceFeePerPoint);
  const totalEffectiveA = round2(duesA + marginalTaxA);

  // Shared 5-night Sun-Thu Club Points burn for Options B and C
  const gross5NightPts = schedule.sunThuPts * 5;
  const burn5n = computeMvcFifoBurnPlan({
    tierId: tier.tierId,
    totalPointsRequired: gross5NightPts,
    pointBuckets: input.pointBuckets,
    daysUntilCheckIn: input.daysUntilCheckIn,
    developerQualifying: devQual,
  });
  const dues5n = round2(burn5n.netPointsRequired * maintenanceFeePerPoint);
  const marginalTax5n = round2(marginalTaxPerNight * 5);

  // Option B: Same-Resort Cash Bridge — 5n Sun-Thu Club Points + 2n Fri/Sat Owner Cash Rental Discount
  const ownerCashDiscountPct = tier.ownerCashRentalDiscountPercent.max;
  const discountedWeekendCash = round2(
    cashRackFriSat * 2 * (1 - ownerCashDiscountPct / 100),
  );
  const cashOutOfPocketB = round2(discountedWeekendCash + marginalTax5n);
  const totalEffectiveB = round2(dues5n + cashOutOfPocketB);

  // Option C: Two-Neighborhood Bonvoy Bridge — 5n Sun-Thu Club Villa + 2n Fri/Sat Nearby Bonvoy Hotel
  const weekendBonvoyPts = nearbyBonvoyPtsPerNight * 2;
  const bonvoyValueUsd = round2(weekendBonvoyPts * bonvoyPointBaselineUsd);
  const eliteBreakfastIncluded =
    tier.linkedHotelTier === 'Bonvoy_Platinum' ||
    tier.linkedHotelTier === 'Bonvoy_Titanium';
  const eliteBreakfastCredit = eliteBreakfastIncluded ? 110 : 0;
  const totalEffectiveC = round2(
    Math.max(0, dues5n + bonvoyValueUsd + marginalTax5n - eliteBreakfastCredit),
  );

  const optionA: SplitStayArbitrageOption = {
    optionId: 'option_a',
    label: 'Option A · Pure Club Points (7 Nights)',
    subtitle: `5n Sun–Thu + 2n Fri/Sat in ${input.villaLayout} · Zero room moves`,
    villaLayout: input.villaLayout,
    recommended: false,
    roomMoves: 0,
    requiresRoomContinuityRequest: false,
    clubPointsUsed: burnA.netPointsRequired,
    bonvoyPointsUsed: 0,
    cashOutOfPocketUsd: marginalTaxA,
    duesEquivalentUsd: duesA,
    marginalTaxUsd: marginalTaxA,
    totalEffectiveUsd: totalEffectiveA,
    ownerCashDiscountPctApplied: 0,
    highlights: [
      `0 room moves across all 7 nights (${burnA.netPointsRequired.toLocaleString()} Club Pts)`,
      burnA.discountPercentApplied > 0
        ? `Includes ${burnA.discountPercentApplied}% ${tier.tierId} last-minute point discount`
        : `Valued at $${maintenanceFeePerPoint.toFixed(4)}/pt maintenance dues baseline`,
      `Est. $${marginalTaxA} marginal occupancy tax across 7 nights`,
    ],
  };

  const optionB: SplitStayArbitrageOption = {
    optionId: 'option_b',
    label: 'Option B · Same-Resort Cash Bridge (5n Pts + 2n Cash)',
    subtitle: `5n Sun–Thu Club Points + 2n Fri/Sat at ${ownerCashDiscountPct}% ${tier.tierId} Owner Cash Rental Discount`,
    villaLayout: input.villaLayout,
    recommended: false,
    roomMoves: 0,
    requiresRoomContinuityRequest: true,
    clubPointsUsed: burn5n.netPointsRequired,
    bonvoyPointsUsed: 0,
    cashOutOfPocketUsd: cashOutOfPocketB,
    duesEquivalentUsd: dues5n,
    marginalTaxUsd: marginalTax5n,
    totalEffectiveUsd: totalEffectiveB,
    ownerCashDiscountPctApplied: ownerCashDiscountPct,
    highlights: [
      `Saves ${(burnA.netPointsRequired - burn5n.netPointsRequired).toLocaleString()} weekend Club Points`,
      `${ownerCashDiscountPct}% ${tier.tierId} Owner Cash Discount: $${discountedWeekendCash} for Fri/Sat`,
      'Requires Room Continuity Request with resort front desk to avoid mid-stay villa swap',
    ],
  };

  const optionC: SplitStayArbitrageOption = {
    optionId: 'option_c',
    label: 'Option C · Two-Neighborhood Bonvoy Bridge (5n Villa + 2n Hotel)',
    subtitle: `5n Sun–Thu Club Villa + 2n Fri/Sat at ${nearbyHotelName}`,
    villaLayout: input.villaLayout,
    recommended: false,
    roomMoves: 1,
    requiresRoomContinuityRequest: false,
    clubPointsUsed: burn5n.netPointsRequired,
    bonvoyPointsUsed: weekendBonvoyPts,
    cashOutOfPocketUsd: marginalTax5n,
    duesEquivalentUsd: dues5n,
    marginalTaxUsd: marginalTax5n,
    totalEffectiveUsd: totalEffectiveC,
    ownerCashDiscountPctApplied: 0,
    highlights: [
      `Saves ${(burnA.netPointsRequired - burn5n.netPointsRequired).toLocaleString()} weekend Club Points via ${weekendBonvoyPts.toLocaleString()} Bonvoy Pts`,
      eliteBreakfastIncluded
        ? `Includes ${tier.linkedHotelTier.replace('_', ' ')} complimentary weekend breakfast (-$${eliteBreakfastCredit} eff.)`
        : `Linked ${tier.linkedHotelTier.replace('_', ' ')} perks at ${nearbyHotelName}`,
      '1 luggage transfer between resort villa and urban/coastal Bonvoy hotel',
    ],
  };

  const options: SplitStayArbitrageOption[] = [optionA, optionB, optionC];

  if (input.hasInfantsOrMobility || input.pace < 0.35) {
    optionA.recommended = true;
    optionA.recommendationReason = input.hasInfantsOrMobility
      ? 'Recommended: 0 room moves protects infants/mobility logistics with zero mid-trip checkout friction.'
      : `Recommended: slow restorative pace (${input.pace.toFixed(2)}) prioritizes 0 room moves over weekend arbitrage.`;
  } else {
    let best = optionA;
    for (const candidate of options) {
      if (
        candidate.totalEffectiveUsd < best.totalEffectiveUsd ||
        (candidate.totalEffectiveUsd === best.totalEffectiveUsd &&
          candidate.roomMoves < best.roomMoves)
      ) {
        best = candidate;
      }
    }
    best.recommended = true;
    const savedVsPure = round2(Math.max(0, optionA.totalEffectiveUsd - best.totalEffectiveUsd));
    best.recommendationReason =
      best.optionId === 'option_a'
        ? 'Recommended: lowest total effective cost with 0 room moves.'
        : `Recommended: saves $${savedVsPure} in total effective value vs. Pure Club Points weekend spike.`;
  }

  return options;
}
