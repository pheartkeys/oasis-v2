import type { AboundTierId, MosaicItem, PointBuckets } from '../types';
import { computeVaultEffectiveCostAdjustment } from '../vault/vaultCostAdjustment';
import type { VaultItem } from '../vault/vaultTypes';
import { stackPartnerCartridges, type ActiveCartridgeSelection } from './cartridgeStacker';
import type {
  EffectiveCostBreakdown,
  FifoBurnPlan,
  FifoBurnStep,
  LoyaltyWalletProfile,
} from './domainTypes';
import { getMvcTierRule, inferMvcTierFromPoints, MVC_ABOUND_CARTRIDGE } from './mvcCartridge';
import type { PartnerCartridgeV2 } from './partnerCartridgeRegistry';

export const DEFAULT_LOYALTY_WALLET: LoyaltyWalletProfile = {
  hasChaseSapphireReserve: true,
  csrTravelCreditRemainingUsd: 300,
  hasAmexPlatinum: true,
  amexFhrCreditRemainingUsd: 200,
  marriottBonvoyTier: 'Titanium',
  bonvoyPointsBalance: 240_000,
  bonvoyFnaCount: 1,
  bonvoyFnaMaxPts: 85_000,
  hyattTier: 'Globalist',
  airlineEliteTier: 'Platinum',
  mvcAboundTier: 'Reserve',
  mvcDeveloperQualifying: true,
  mvcPointBuckets: {
    holdingAccount: 1200,
    bankedExpiring: 3500,
    currentUseYear: 32000,
    borrowableNextYear: 10000,
    enrolledWeeksAvailable: 1,
    hotelLoyaltyPoints: 240_000,
  },
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const isBonvoyProperty = (item: MosaicItem): boolean =>
  Boolean(item.bonvoyBridge || item.aboundVilla || item.ring === 2) ||
  /marriott|bonvoy|ritz|westin|sheraton|st\.?\s*regis|w hotel|jw/i.test(item.title);
const isHyattProperty = (item: MosaicItem): boolean =>
  /hyatt|andaz|alila|park hyatt|thompson/i.test(item.title);

const AIRLINE_WAIVER_USD: Record<Exclude<LoyaltyWalletProfile['airlineEliteTier'], 'None'>, number> = {
  Silver: 45,
  Gold: 85,
  Platinum: 125,
  Executive: 175,
};

/** Tab 1: Itemized Effective Cost breakdown across card credits, elite perks, and points/FNAs. */
export function computeEffectiveCostBreakdown(
  item: MosaicItem,
  wallet: LoyaltyWalletProfile = DEFAULT_LOYALTY_WALLET,
  options?: {
    nights?: number;
    applyPointsOrFna?: boolean;
    vaultItems?: readonly VaultItem[];
    activeCartridges?: readonly ActiveCartridgeSelection[];
    customCartridges?: readonly PartnerCartridgeV2[];
  },
): EffectiveCostBreakdown {
  const nights = Math.max(1, options?.nights ?? (item.vertical === 'experience' ? 1 : 5));
  const retailPrice = Math.max(0, item.price);
  const mandatoryLocalFee = Math.max(0, item.mandatoryLocalFee);
  const isLodging = item.vertical === 'hotel' || item.vertical === 'resort';
  const notes: string[] = [];
  let cardCreditOffset = 0;
  let elitePerkValue = 0;
  let pointsOrFnaOffset = 0;

  const hasActiveCartridges = Boolean(options?.activeCartridges?.some((c) => c.enabled !== false));
  if (hasActiveCartridges && options?.activeCartridges) {
    const stacked = stackPartnerCartridges({
      item,
      wallet,
      activeCartridges: options.activeCartridges,
      nights,
      customCartridges: options.customCartridges,
    });
    cardCreditOffset += stacked.totalCardAndStatementCreditsUsd;
    elitePerkValue += stacked.totalNonDoubleCountedPerksUsd + stacked.totalMemberDiscountUsd;
    notes.push(...stacked.notes);
  } else {
    if (wallet.hasChaseSapphireReserve && wallet.csrTravelCreditRemainingUsd > 0) {
      const csr = Math.min(wallet.csrTravelCreditRemainingUsd, 300, retailPrice);
      if (csr > 0) {
        cardCreditOffset += csr;
        notes.push(`Chase Sapphire Reserve: -$${round2(csr)} travel statement credit`);
      }
    }

    if (wallet.hasAmexPlatinum && isLodging && retailPrice >= 250) {
      const fhrCredit = Math.min(wallet.amexFhrCreditRemainingUsd, 200, Math.max(0, retailPrice - cardCreditOffset));
      if (fhrCredit > 0) {
        cardCreditOffset += fhrCredit;
        notes.push(`Amex Platinum FHR: -$${round2(fhrCredit)} prepaid hotel credit`);
      }
      const fhrPerks = 100 + Math.min(nights, 5) * 45;
      elitePerkValue += fhrPerks;
      notes.push(`Amex FHR perks: -$${fhrPerks} ($100 property credit + daily breakfast)`);
    }

    if (isLodging && isBonvoyProperty(item) && wallet.marriottBonvoyTier !== 'None') {
      if (wallet.marriottBonvoyTier === 'Gold') {
        elitePerkValue += 40;
        notes.push('Marriott Bonvoy Gold: -$40 late checkout & upgrade value');
      } else if (wallet.marriottBonvoyTier !== 'Silver') {
        const bfst = (item.bonvoyBridge?.eliteBreakfastIncluded === false ? 30 : 55) * Math.min(nights, 7);
        elitePerkValue += bfst;
        notes.push(`Marriott Bonvoy ${wallet.marriottBonvoyTier}: -$${bfst} breakfast & lounge`);
      }
    }

    if (isLodging && wallet.hyattTier === 'Globalist' && mandatoryLocalFee > 0 && (isHyattProperty(item) || item.ring === 3)) {
      elitePerkValue += mandatoryLocalFee;
      notes.push(`World of Hyatt Globalist: -$${round2(mandatoryLocalFee)} resort fee waived`);
    }
  }

  if (isLodging && isBonvoyProperty(item) && wallet.marriottBonvoyTier !== 'None' && options?.applyPointsOrFna !== false && item.bonvoyBridge) {
    const avgNightly = round2(retailPrice / nights);
    if (nights >= 5 && item.bonvoyBridge.fifthNightFreeEligible && wallet.bonvoyPointsBalance >= item.bonvoyBridge.pointsPerNight * 4) {
      pointsOrFnaOffset += avgNightly;
      notes.push(`Marriott Bonvoy 5th-Night-Free: -$${avgNightly} award night offset`);
    } else if (wallet.bonvoyFnaCount > 0 && item.bonvoyBridge.pointsPerNight <= wallet.bonvoyFnaMaxPts) {
      pointsOrFnaOffset += avgNightly;
      notes.push(`Marriott Bonvoy FNA (<= ${wallet.bonvoyFnaMaxPts.toLocaleString()} pts): -$${avgNightly}`);
    }
  }

  const isAir = item.vertical === 'private_jet' || item.specs.directFlight || /flight|air|charter/i.test(item.title);
  if (isAir && wallet.airlineEliteTier !== 'None') {
    const waiver = AIRLINE_WAIVER_USD[wallet.airlineEliteTier];
    elitePerkValue += waiver;
    notes.push(`Airline ${wallet.airlineEliteTier} Elite: -$${waiver} bag & seat fee waiver`);
  }

  let giftCardOffset = 0;
  let vaultLoyaltyOffset = 0;
  if (options?.vaultItems && options.vaultItems.length > 0) {
    const vaultAdj = computeVaultEffectiveCostAdjustment(options.vaultItems, item);
    giftCardOffset = vaultAdj.giftCardOffsetUsd;
    vaultLoyaltyOffset = vaultAdj.loyaltyOffsetUsd;
    cardCreditOffset += vaultAdj.cardCreditOffsetUsd;
    pointsOrFnaOffset += vaultAdj.loyaltyOffsetUsd;
    for (const n of vaultAdj.notes) notes.push(`Vault · ${n}`);
  }

  const grossAllIn = retailPrice + mandatoryLocalFee;
  const netEffectiveCost = round2(
    Math.max(0, grossAllIn - cardCreditOffset - elitePerkValue - pointsOrFnaOffset - giftCardOffset),
  );
  return {
    itemId: item.id,
    retailPrice: round2(retailPrice),
    mandatoryLocalFee: round2(mandatoryLocalFee),
    cardCreditOffset: round2(cardCreditOffset),
    elitePerkValue: round2(elitePerkValue),
    pointsOrFnaOffset: round2(pointsOrFnaOffset),
    giftCardOffset: round2(giftCardOffset),
    vaultLoyaltyOffset: round2(vaultLoyaltyOffset),
    netEffectiveCost,
    savingsTotal: round2(Math.max(0, grossAllIn - netEffectiveCost)),
    notes,
  };
}

export interface MvcFifoBurnInput {
  tierId: AboundTierId;
  totalPointsRequired: number;
  pointBuckets: PointBuckets & { currentUseYearPastBanking?: number; currentUseYearBankable?: number };
  daysUntilCheckIn: number;
  developerQualifying?: boolean;
  daysUntilUseYearEnd?: number;
}

/** Tab 2: MVC Abound FIFO burn plan driven strictly by `MVC_ABOUND_CARTRIDGE`. */
export function computeMvcFifoBurnPlan(input: MvcFifoBurnInput): FifoBurnPlan {
  const requestedRule = getMvcTierRule(input.tierId);
  const devQual = input.developerQualifying ?? !requestedRule.requiresDeveloperQualifying;
  const effectiveRule =
    requestedRule.requiresDeveloperQualifying && !devQual
      ? inferMvcTierFromPoints(requestedRule.minAnnualPoints, false)
      : requestedRule;

  const notes: string[] = [];
  if (effectiveRule.tierId !== requestedRule.tierId) {
    notes.push(`${requestedRule.tierId} requires developer-qualifying points; applied ${effectiveRule.tierId}.`);
  }

  const feePerPt = MVC_ABOUND_CARTRIDGE.valuationBaselines.maintenanceFeePerPoint;
  const grossPointsRequired = Math.max(0, Math.round(input.totalPointsRequired));
  const qualifiesDiscount =
    effectiveRule.lastMinuteDiscountPercent > 0 &&
    effectiveRule.lastMinuteDiscountWindowDays > 0 &&
    input.daysUntilCheckIn >= 0 &&
    input.daysUntilCheckIn <= effectiveRule.lastMinuteDiscountWindowDays;
  const discountPercentApplied = qualifiesDiscount ? effectiveRule.lastMinuteDiscountPercent : 0;
  const netPointsRequired = qualifiesDiscount
    ? Math.ceil(grossPointsRequired * (1 - discountPercentApplied / 100))
    : grossPointsRequired;

  if (qualifiesDiscount) {
    notes.push(`${effectiveRule.tierId} ${discountPercentApplied}% last-minute discount (<= ${effectiveRule.lastMinuteDiscountWindowDays}d).`);
  }

  const pastBank =
    input.daysUntilUseYearEnd !== undefined &&
    input.daysUntilUseYearEnd <= effectiveRule.bankingDeadlineDaysBeforeUseYearEnd;
  const curTotal = Math.max(0, input.pointBuckets.currentUseYear ?? 0);
  const available: Record<FifoBurnStep['bucket'], number> = {
    holdingAccount: Math.max(0, input.pointBuckets.holdingAccount ?? 0),
    bankedExpiring: Math.max(0, input.pointBuckets.bankedExpiring ?? 0),
    currentUseYearPastBanking:
      input.pointBuckets.currentUseYearPastBanking !== undefined
        ? Math.max(0, input.pointBuckets.currentUseYearPastBanking)
        : pastBank ? curTotal : 0,
    currentUseYearBankable:
      input.pointBuckets.currentUseYearBankable !== undefined
        ? Math.max(0, input.pointBuckets.currentUseYearBankable)
        : pastBank ? 0 : curTotal,
    ownerCashDiscountOrBorrow: Math.max(0, input.pointBuckets.borrowableNextYear ?? 0),
  };

  let remainingNeeded = netPointsRequired;
  const steps: FifoBurnStep[] = [];
  for (const bucket of MVC_ABOUND_CARTRIDGE.fifoBurnOrder) {
    const pool = available[bucket];
    if (bucket === 'holdingAccount' && input.daysUntilCheckIn > effectiveRule.holdingAccountWindowDays) {
      steps.push({
        bucket,
        pointsBurned: 0,
        duesEquivalentUsd: 0,
        remainingInBucket: pool,
        note: `Holding account locked until <= ${effectiveRule.holdingAccountWindowDays}d before check-in`,
      });
      continue;
    }
    const burned = Math.min(pool, remainingNeeded);
    remainingNeeded -= burned;
    steps.push({
      bucket,
      pointsBurned: burned,
      duesEquivalentUsd: round2(burned * feePerPt),
      remainingInBucket: pool - burned,
      note:
        bucket === 'ownerCashDiscountOrBorrow' && remainingNeeded > 0
          ? `Borrowed ${burned} pts; ${remainingNeeded} pts left for ${effectiveRule.ownerCashRentalDiscountPercent.max}% owner cash bridge`
          : burned > 0 ? `Burned ${burned} pts at $${feePerPt}/pt dues baseline` : 'No points burned',
    });
  }

  const totalPointsCovered = netPointsRequired - remainingNeeded;
  return {
    requestedTierId: requestedRule.tierId,
    effectiveTierId: effectiveRule.tierId,
    grossPointsRequired,
    discountPercentApplied,
    netPointsRequired,
    totalPointsCovered,
    shortfallPoints: remainingNeeded,
    duesEquivalentUsd: round2(totalPointsCovered * feePerPt),
    steps,
    notes,
  };
}

export interface BonvoyDilutionEvaluation {
  tierId: AboundTierId;
  conversionRatio: number;
  maxConversionPercent: number;
  clubPointsToConvert: number;
  bonvoyPointsReceived: number;
  clubDuesValueUsd: number;
  bonvoyValueUsd: number;
  effectiveUsdPerClubPoint: number;
  valueLossUsd: number;
  dilutionPercent: number;
  isDilutive: boolean;
  warningMessage: string | null;
}

/** Evaluates Club Points -> Bonvoy conversion dilution strictly against cartridge baselines. */
export function evaluateBonvoyConversionDilution(
  tierId: AboundTierId,
  clubPointsToConvert: number,
): BonvoyDilutionEvaluation {
  const tier = getMvcTierRule(tierId);
  const { maintenanceFeePerPoint, bonvoyPointBaselineUsd, dilutionWarningMaxRatio } =
    MVC_ABOUND_CARTRIDGE.valuationBaselines;
  const pts = Math.max(0, Math.round(clubPointsToConvert));
  const bonvoyPointsReceived = pts * tier.bonvoyConversionRatio;
  const clubDuesValueUsd = round2(pts * maintenanceFeePerPoint);
  const bonvoyValueUsd = round2(bonvoyPointsReceived * bonvoyPointBaselineUsd);
  const effectiveUsdPerClubPoint = Math.round(tier.bonvoyConversionRatio * bonvoyPointBaselineUsd * 10_000) / 10_000;
  const valueLossUsd = round2(Math.max(0, clubDuesValueUsd - bonvoyValueUsd));
  const dilutionPercent = round2(((maintenanceFeePerPoint - effectiveUsdPerClubPoint) / maintenanceFeePerPoint) * 100);
  const isDilutive = effectiveUsdPerClubPoint < maintenanceFeePerPoint || tier.bonvoyConversionRatio <= dilutionWarningMaxRatio;

  return {
    tierId: tier.tierId,
    conversionRatio: tier.bonvoyConversionRatio,
    maxConversionPercent: tier.bonvoyConversionMaxPercent,
    clubPointsToConvert: pts,
    bonvoyPointsReceived,
    clubDuesValueUsd,
    bonvoyValueUsd,
    effectiveUsdPerClubPoint,
    valueLossUsd,
    dilutionPercent,
    isDilutive,
    warningMessage: isDilutive
      ? `Dilutive conversion (${tier.tierId} ${tier.bonvoyConversionRatio}:1 = $${effectiveUsdPerClubPoint.toFixed(2)}/pt vs $${maintenanceFeePerPoint.toFixed(4)}/pt dues; ~${dilutionPercent}% loss).`
      : null,
  };
}
