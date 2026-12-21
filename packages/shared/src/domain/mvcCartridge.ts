import rawCartridge from '../../../../skills/oasis-trip-orchestrator/partners/mvc-abound/cartridge.json';
import type { AboundTierId } from '../types';
import type { FifoBucketKey } from './domainTypes';

export interface MvcCartridgeTierRule {
  tierId: AboundTierId;
  minAnnualPoints: number;
  maxAnnualPoints: number | null;
  requiresDeveloperQualifying: boolean;
  linkedHotelTier: string;
  advanceBookingWindows: {
    mvc13MoMinNights: number;
    vistana12MoMinNights: number;
    singleNightClubWindowMonths: number;
    luxuryAccess13Mo?: boolean;
  };
  preferredWaitlistPriority: number | null;
  bankingDeadlineDaysBeforeUseYearEnd: number;
  bankedPointsValidityMonths: number;
  autoBankOptInPercent: number;
  holdingAccountWindowDays: number;
  lastMinuteDiscountPercent: number;
  lastMinuteDiscountWindowDays: number;
  ownerCashRentalDiscountPercent: { min: number; max: number };
  bonvoyConversionMaxPercent: number;
  bonvoyConversionRatio: number;
  enrolledWeekElectionDeadline: string;
}

export interface MvcAboundCartridgeData {
  schemaVersion: string;
  overlayId: string;
  brandName: string;
  ecosystemBrands: string[];
  linkedLoyaltyProgram: string;
  exchangeNetworks: string[];
  effectiveYear: string;
  rolloutVerificationNote: string;
  valuationBaselines: {
    currency: string;
    maintenanceFeePerPoint: number;
    annualClubDuesRange: { min: number; max: number };
    bonvoyPointBaselineUsd: number;
    dilutionWarningMaxRatio: number;
    marginalTaxEstimatePerNightUsd: { min: number; max: number };
  };
  fifoBurnOrder: FifoBucketKey[];
  tiers: MvcCartridgeTierRule[];
  watcherTriggers: {
    bankingCliffAlertDays: number[];
    cancellationChurnWindowDays: number;
    lastMinuteRepriceCheckDays: number[];
    holdingAccountRescueEnabled: boolean;
  };
  uiTokens: { ring1Badge: string; ring2Badge: string; ring3Badge: string; accentHex: string };
}

/** Single Source of Truth loaded directly from the MVC Abound Partner Cartridge JSON. */
export const MVC_ABOUND_CARTRIDGE: MvcAboundCartridgeData =
  rawCartridge as unknown as MvcAboundCartridgeData;

const TIER_MAP = new Map<AboundTierId, MvcCartridgeTierRule>(
  MVC_ABOUND_CARTRIDGE.tiers.map((tier) => [tier.tierId, tier]),
);
const TIERS_DESC = [...MVC_ABOUND_CARTRIDGE.tiers].sort(
  (a, b) => b.minAnnualPoints - a.minAnnualPoints,
);

export function getMvcTierRule(tierId: AboundTierId): MvcCartridgeTierRule {
  const found = TIER_MAP.get(tierId);
  if (!found) throw new Error(`Unknown MVC Abound tierId "${tierId}" in cartridge`);
  return found;
}

export function normalizeMvcTierId(rawTier: string): AboundTierId {
  const cleaned = rawTier.trim().replace(/[\s'-]+/g, '_').toLowerCase();
  for (const tier of MVC_ABOUND_CARTRIDGE.tiers) {
    if (tier.tierId.toLowerCase() === cleaned) return tier.tierId;
  }
  return cleaned.includes('chairman') ? 'Chairmans_Club' : 'Owner';
}

/**
 * Infers the highest eligible MVC Abound tier from annual points, strictly enforcing
 * `requiresDeveloperQualifying` for Reserve (30k+) and Pinnacle (50k+).
 */
export function inferMvcTierFromPoints(
  annualPoints: number,
  developerQualifying: boolean,
): MvcCartridgeTierRule {
  const safePoints = Math.max(0, Number.isFinite(annualPoints) ? annualPoints : 0);
  for (const tier of TIERS_DESC) {
    if (tier.requiresDeveloperQualifying && !developerQualifying) continue;
    if (safePoints >= tier.minAnnualPoints) return tier;
  }
  return getMvcTierRule('Owner');
}
