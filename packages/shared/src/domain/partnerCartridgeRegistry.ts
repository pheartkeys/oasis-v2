import amexFhrRaw from '../../../../skills/oasis-trip-orchestrator/partners/amex-fhr-chase-edit/cartridge.json';
import hgvMaxRaw from '../../../../skills/oasis-trip-orchestrator/partners/hgv-max/cartridge.json';
import mvcAboundRaw from '../../../../skills/oasis-trip-orchestrator/partners/mvc-abound/cartridge.json';
import virtuosoStarsRaw from '../../../../skills/oasis-trip-orchestrator/partners/virtuoso-stars/cartridge.json';

export interface PartnerCartridgeTierRule {
  tierId: string;
  minAnnualPoints: number;
  maxAnnualPoints?: number | null;
  requiresDeveloperQualifying?: boolean;
  linkedHotelTier: string;
  advanceBookingWindows?: Record<string, unknown>;
  preferredWaitlistPriority?: number | null;
  bankingDeadlineDaysBeforeUseYearEnd: number;
  bankedPointsValidityMonths?: number;
  autoBankOptInPercent?: number;
  holdingAccountWindowDays?: number;
  lastMinuteDiscountPercent: number;
  lastMinuteDiscountWindowDays?: number;
  ownerCashRentalDiscountPercent: { min: number; max: number };
  bonvoyConversionMaxPercent?: number;
  bonvoyConversionRatio?: number;
  enrolledWeekElectionDeadline?: string;
}

export interface PartnerCartridgeV2 {
  $schema?: string;
  schemaVersion: '2.0.0';
  overlayId: string;
  brandName: string;
  ecosystemBrands?: string[];
  linkedLoyaltyProgram?: string;
  exchangeNetworks?: string[];
  effectiveYear: string;
  rolloutVerificationNote?: string;
  valuationBaselines: {
    currency: string;
    maintenanceFeePerPoint: number;
    annualClubDuesRange?: { min: number; max: number };
    bonvoyPointBaselineUsd?: number;
    dilutionWarningMaxRatio?: number;
    marginalTaxEstimatePerNightUsd?: { min: number; max: number };
  };
  fifoBurnOrder: string[];
  tiers: PartnerCartridgeTierRule[];
  watcherTriggers: {
    bankingCliffAlertDays: number[];
    cancellationChurnWindowDays: number;
    lastMinuteRepriceCheckDays?: number[];
    holdingAccountRescueEnabled?: boolean;
  };
  uiTokens: { ring1Badge: string; ring2Badge: string; ring3Badge: string; accentHex: string };
}

export interface CartridgeValidationResult { valid: boolean; errors: string[]; }

export interface CartridgeCohortImpactPreview {
  overlayId: string;
  matchedTierId: string;
  baselineOwners: number;
  avgAnnualPoints: number;
  projectedRetentionLiftPct: number;
  pointUtilizationPct: number;
  savedBreakageUsd: number;
  churnFillCaptureRatePct: number;
  assumptions: string[];
}

export const BUILTIN_PARTNER_CARTRIDGES: readonly PartnerCartridgeV2[] = Object.freeze([
  mvcAboundRaw as unknown as PartnerCartridgeV2,
  hgvMaxRaw as unknown as PartnerCartridgeV2,
  amexFhrRaw as unknown as PartnerCartridgeV2,
  virtuosoStarsRaw as unknown as PartnerCartridgeV2,
]);

export const PARTNER_CARTRIDGES_BY_ID: ReadonlyMap<string, PartnerCartridgeV2> = new Map(
  BUILTIN_PARTNER_CARTRIDGES.map((c) => [c.overlayId, c]),
);

export function getPartnerCartridge(overlayId: string): PartnerCartridgeV2 | undefined {
  return PARTNER_CARTRIDGES_BY_ID.get(overlayId);
}

const ALLOWED_ROOT_KEYS = new Set([
  '$schema', 'schemaVersion', 'overlayId', 'brandName', 'ecosystemBrands', 'linkedLoyaltyProgram',
  'exchangeNetworks', 'effectiveYear', 'rolloutVerificationNote', 'valuationBaselines',
  'fifoBurnOrder', 'tiers', 'watcherTriggers', 'uiTokens',
]);
const REQUIRED_ROOT_KEYS = [
  'schemaVersion', 'overlayId', 'brandName', 'effectiveYear', 'valuationBaselines',
  'fifoBurnOrder', 'tiers', 'watcherTriggers', 'uiTokens',
] as const;
const OVERLAY_ID_RE = /^partner:[a-z0-9_]+$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
const ACCENT_HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const MMDD_RE = /^[0-1][0-9]-[0-3][0-9]$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown, min: number, max = Infinity): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const round2 = (n: number): number => Math.round(n * 100) / 100;

function checkRange(v: unknown, label: string, errors: string[], maxBound = Infinity): void {
  if (!isObj(v) || !isNum(v.min) || !isNum(v.max)) {
    errors.push(`${label} must have numeric min and max`);
    return;
  }
  if (v.min < 0 || v.min > maxBound) errors.push(`${label}.min out of range [0, ${maxBound}]`);
  if (v.max < 0 || v.max > maxBound) errors.push(`${label}.max out of range [0, ${maxBound}]`);
  if (v.min > v.max) errors.push(`${label}.min (${v.min}) must be <= max (${v.max})`);
}

function checkIntField(obj: Record<string, unknown>, key: string, p: string, errors: string[], min = 0, max = Infinity, req = false): void {
  if (obj[key] === undefined) { if (req) errors.push(`${p}.${key} is required`); return; }
  if (!isInt(obj[key], min, max)) errors.push(`${p}.${key} must be an integer in [${min}, ${max}]`);
}

function checkNumField(obj: Record<string, unknown>, key: string, p: string, errors: string[], min = 0, max = Infinity, req = false): void {
  if (obj[key] === undefined) { if (req) errors.push(`${p}.${key} is required`); return; }
  if (!isNum(obj[key]) || obj[key] < min || obj[key] > max) errors.push(`${p}.${key} must be a number in [${min}, ${max}]`);
}

function validateTier(raw: unknown, idx: number, errors: string[]): void {
  const p = `tiers[${idx}]`;
  if (!isObj(raw)) { errors.push(`${p} must be an object`); return; }
  if (typeof raw.tierId !== 'string' || !raw.tierId.trim()) errors.push(`${p}.tierId must be a non-empty string`);
  if (typeof raw.linkedHotelTier !== 'string' || !raw.linkedHotelTier.trim()) errors.push(`${p}.linkedHotelTier must be a non-empty string`);
  checkIntField(raw, 'minAnnualPoints', p, errors, 0, Infinity, true);
  if (raw.maxAnnualPoints !== undefined && raw.maxAnnualPoints !== null && !isInt(raw.maxAnnualPoints, 0)) {
    errors.push(`${p}.maxAnnualPoints must be an integer >= 0 or null`);
  }
  if (isInt(raw.minAnnualPoints, 0) && isInt(raw.maxAnnualPoints, 0) && raw.minAnnualPoints > raw.maxAnnualPoints) {
    errors.push(`${p}.minAnnualPoints must be <= maxAnnualPoints`);
  }
  if (raw.requiresDeveloperQualifying !== undefined && typeof raw.requiresDeveloperQualifying !== 'boolean') errors.push(`${p}.requiresDeveloperQualifying must be a boolean`);
  if (raw.advanceBookingWindows !== undefined && !isObj(raw.advanceBookingWindows)) errors.push(`${p}.advanceBookingWindows must be an object`);
  if (raw.preferredWaitlistPriority !== undefined && raw.preferredWaitlistPriority !== null && !Number.isInteger(raw.preferredWaitlistPriority)) {
    errors.push(`${p}.preferredWaitlistPriority must be an integer or null`);
  }
  checkIntField(raw, 'bankingDeadlineDaysBeforeUseYearEnd', p, errors, 0, Infinity, true);
  checkIntField(raw, 'bankedPointsValidityMonths', p, errors, 0);
  checkIntField(raw, 'autoBankOptInPercent', p, errors, 0, 100);
  checkIntField(raw, 'holdingAccountWindowDays', p, errors, 0);
  checkNumField(raw, 'lastMinuteDiscountPercent', p, errors, 0, 100, true);
  checkIntField(raw, 'lastMinuteDiscountWindowDays', p, errors, 0);
  checkRange(raw.ownerCashRentalDiscountPercent, `${p}.ownerCashRentalDiscountPercent`, errors, 100);
  checkNumField(raw, 'bonvoyConversionMaxPercent', p, errors, 0, 100);
  checkNumField(raw, 'bonvoyConversionRatio', p, errors, 1);
  if (raw.enrolledWeekElectionDeadline !== undefined && (typeof raw.enrolledWeekElectionDeadline !== 'string' || !MMDD_RE.test(raw.enrolledWeekElectionDeadline))) {
    errors.push(`${p}.enrolledWeekElectionDeadline must match MM-DD`);
  }
}

/** Validates a candidate PartnerCartridgeV2 strictly against partner-cartridge-schema.json rules. */
export function validatePartnerCartridge(candidate: unknown): CartridgeValidationResult {
  const errors: string[] = [];
  if (!isObj(candidate)) return { valid: false, errors: ['Cartridge root must be a plain object'] };
  for (const key of Object.keys(candidate)) {
    if (!ALLOWED_ROOT_KEYS.has(key)) errors.push(`Unexpected root property "${key}" (additionalProperties: false)`);
  }
  for (const key of REQUIRED_ROOT_KEYS) {
    if (!(key in candidate)) errors.push(`Missing required root property "${key}"`);
  }
  if (candidate.$schema !== undefined && typeof candidate.$schema !== 'string') errors.push('$schema must be a string');
  if (candidate.schemaVersion !== '2.0.0') errors.push('schemaVersion must equal "2.0.0"');
  if (typeof candidate.overlayId !== 'string' || !OVERLAY_ID_RE.test(candidate.overlayId)) errors.push('overlayId must match ^partner:[a-z0-9_]+$');
  if (typeof candidate.brandName !== 'string' || !candidate.brandName.trim()) errors.push('brandName must be a non-empty string');
  if (typeof candidate.effectiveYear !== 'string' || !candidate.effectiveYear.trim()) errors.push('effectiveYear must be a non-empty string');
  for (const k of ['ecosystemBrands', 'exchangeNetworks'] as const) {
    if (candidate[k] !== undefined && !isStrArr(candidate[k])) errors.push(`${k} must be an array of strings`);
  }
  for (const k of ['linkedLoyaltyProgram', 'rolloutVerificationNote'] as const) {
    if (candidate[k] !== undefined && typeof candidate[k] !== 'string') errors.push(`${k} must be a string`);
  }

  if (!isObj(candidate.valuationBaselines)) {
    errors.push('valuationBaselines must be an object');
  } else {
    const vb = candidate.valuationBaselines;
    if (typeof vb.currency !== 'string' || !CURRENCY_RE.test(vb.currency)) errors.push('valuationBaselines.currency must match ^[A-Z]{3}$');
    checkNumField(vb, 'maintenanceFeePerPoint', 'valuationBaselines', errors, 0, Infinity, true);
    if (vb.annualClubDuesRange !== undefined) checkRange(vb.annualClubDuesRange, 'valuationBaselines.annualClubDuesRange', errors);
    checkNumField(vb, 'bonvoyPointBaselineUsd', 'valuationBaselines', errors, 0);
    checkNumField(vb, 'dilutionWarningMaxRatio', 'valuationBaselines', errors, 1);
    if (vb.marginalTaxEstimatePerNightUsd !== undefined) checkRange(vb.marginalTaxEstimatePerNightUsd, 'valuationBaselines.marginalTaxEstimatePerNightUsd', errors);
  }

  if (!isStrArr(candidate.fifoBurnOrder) || candidate.fifoBurnOrder.length < 1) errors.push('fifoBurnOrder must be a non-empty array of strings');
  if (!Array.isArray(candidate.tiers) || candidate.tiers.length < 1) errors.push('tiers must be a non-empty array');
  else candidate.tiers.forEach((tier, idx) => validateTier(tier, idx, errors));

  if (!isObj(candidate.watcherTriggers)) {
    errors.push('watcherTriggers must be an object');
  } else {
    const wt = candidate.watcherTriggers;
    if (!Array.isArray(wt.bankingCliffAlertDays) || !wt.bankingCliffAlertDays.every((d) => isInt(d, 1))) {
      errors.push('watcherTriggers.bankingCliffAlertDays must be an array of integers >= 1');
    }
    checkIntField(wt, 'cancellationChurnWindowDays', 'watcherTriggers', errors, 1, Infinity, true);
    if (wt.lastMinuteRepriceCheckDays !== undefined && (!Array.isArray(wt.lastMinuteRepriceCheckDays) || !wt.lastMinuteRepriceCheckDays.every((d) => isInt(d, 1)))) {
      errors.push('watcherTriggers.lastMinuteRepriceCheckDays must be an array of integers >= 1');
    }
    if (wt.holdingAccountRescueEnabled !== undefined && typeof wt.holdingAccountRescueEnabled !== 'boolean') {
      errors.push('watcherTriggers.holdingAccountRescueEnabled must be a boolean');
    }
  }

  if (!isObj(candidate.uiTokens)) {
    errors.push('uiTokens must be an object');
  } else {
    const ui = candidate.uiTokens;
    for (const k of ['ring1Badge', 'ring2Badge', 'ring3Badge'] as const) {
      if (typeof ui[k] !== 'string' || !ui[k].trim()) errors.push(`uiTokens.${k} must be a non-empty string`);
    }
    if (typeof ui.accentHex !== 'string' || !ACCENT_HEX_RE.test(ui.accentHex)) errors.push('uiTokens.accentHex must match ^#[0-9A-Fa-f]{6}$');
  }

  return { valid: errors.length === 0, errors };
}

/** Deep-clones a built-in cartridge into an isolated mutable Studio draft. */
export function cloneCartridgeDraft(baseOverlayId: string, newOverlayId: string, newBrandName?: string): PartnerCartridgeV2 {
  const base = getPartnerCartridge(baseOverlayId);
  if (!base) throw new Error(`Unknown base partner cartridge "${baseOverlayId}"`);
  if (!OVERLAY_ID_RE.test(newOverlayId)) throw new Error(`Invalid newOverlayId "${newOverlayId}" (must match ^partner:[a-z0-9_]+$)`);
  const cloned = JSON.parse(JSON.stringify(base)) as PartnerCartridgeV2;
  cloned.overlayId = newOverlayId;
  if (newBrandName && newBrandName.trim()) cloned.brandName = newBrandName.trim();
  return cloned;
}

/** Deterministic Studio preview estimating retention, utilization, breakage rescue, and churn fill. */
export function simulateCartridgeCohortImpact(
  cartridge: PartnerCartridgeV2,
  opts?: { baselineOwners?: number; avgAnnualPoints?: number },
): CartridgeCohortImpactPreview {
  const baselineOwners = Math.max(1, Math.round(opts?.baselineOwners ?? 1000));
  const avgAnnualPoints = Math.max(0, Math.round(opts?.avgAnnualPoints ?? 12_000));
  const sortedTiers = [...cartridge.tiers].sort((a, b) => b.minAnnualPoints - a.minAnnualPoints);
  const matchedTier = sortedTiers.find((t) => avgAnnualPoints >= t.minAnnualPoints) ?? sortedTiers[sortedTiers.length - 1];

  const bankingGraceFactor = Math.max(0, 1 - matchedTier.bankingDeadlineDaysBeforeUseYearEnd / 365);
  const autoBankBonus = (matchedTier.autoBankOptInPercent ?? 0) * 0.06;
  const discountLift = matchedTier.lastMinuteDiscountPercent * 0.22;
  const alertBoost = Math.min(8, cartridge.watcherTriggers.bankingCliffAlertDays.length * 2.5);
  const rescueBoost = cartridge.watcherTriggers.holdingAccountRescueEnabled ? 3.5 : 0;

  const pointUtilizationPct = round2(Math.min(98.5, 68 + bankingGraceFactor * 14 + autoBankBonus + discountLift * 0.6 + rescueBoost * 0.8));
  const churnFillCaptureRatePct = round2(Math.min(94, 42 + Math.min(28, cartridge.watcherTriggers.cancellationChurnWindowDays * 0.42) + discountLift * 0.55 + (cartridge.watcherTriggers.lastMinuteRepriceCheckDays?.length ?? 0) * 2.5));
  const projectedRetentionLiftPct = round2(Math.min(22, 1.5 + bankingGraceFactor * 4.5 + discountLift * 0.4 + alertBoost * 0.45 + rescueBoost * 0.5 + autoBankBonus * 0.25));

  const feePerPt = Math.max(0, cartridge.valuationBaselines.maintenanceFeePerPoint);
  const rescuedShare = Math.min(0.28, 0.04 + bankingGraceFactor * 0.08 + autoBankBonus * 0.008 + alertBoost * 0.006 + rescueBoost * 0.01);
  const savedBreakageUsd = feePerPt > 0
    ? round2(baselineOwners * avgAnnualPoints * feePerPt * rescuedShare)
    : round2(baselineOwners * (cartridge.watcherTriggers.lastMinuteRepriceCheckDays?.length ?? 1) * 48);

  return {
    overlayId: cartridge.overlayId,
    matchedTierId: matchedTier.tierId,
    baselineOwners,
    avgAnnualPoints,
    projectedRetentionLiftPct,
    pointUtilizationPct,
    savedBreakageUsd,
    churnFillCaptureRatePct,
    assumptions: [
      `Matched tier ${matchedTier.tierId} at ${avgAnnualPoints.toLocaleString()} avg annual pts`,
      `Banking deadline ${matchedTier.bankingDeadlineDaysBeforeUseYearEnd}d pre-year-end with ${cartridge.watcherTriggers.bankingCliffAlertDays.length} alert stage(s)`,
      `Churn window ${cartridge.watcherTriggers.cancellationChurnWindowDays}d; last-minute discount ${matchedTier.lastMinuteDiscountPercent}%`,
    ],
  };
}
