import type { PartnerOverlayConfig } from '../types';
import type { ProactiveWatcherAlert } from './domainTypes';
import {
  getMvcTierRule,
  inferMvcTierFromPoints,
  MVC_ABOUND_CARTRIDGE,
  normalizeMvcTierId,
} from './mvcCartridge';

export interface WatchedCashItemInput {
  itemId: string;
  title: string;
  baselinePrice: number;
  currentPrice: number;
}

export interface ProactiveWatcherInput {
  tripId: string;
  overlay: PartnerOverlayConfig;
  daysUntilUseYearEnd: number;
  daysUntilCheckIn: number;
  heldPointsCount?: number;
  watchedCashItems?: WatchedCashItemInput[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const SEVERITY_RANK: Record<ProactiveWatcherAlert['severity'], number> = {
  critical: 3,
  warning: 2,
  info: 1,
};

/**
 * Evaluates proactive MVC Abound portfolio cliffs & cash reprice opportunities
 * strictly driven by `MVC_ABOUND_CARTRIDGE.watcherTriggers` and `getMvcTierRule`.
 */
export function evaluateProactivePortfolioWatchers(
  input: ProactiveWatcherInput,
): ProactiveWatcherAlert[] {
  const alerts: ProactiveWatcherAlert[] = [];
  const triggers = MVC_ABOUND_CARTRIDGE.watcherTriggers;
  const feePerPt = MVC_ABOUND_CARTRIDGE.valuationBaselines.maintenanceFeePerPoint;

  const normalizedTierId = normalizeMvcTierId(input.overlay.memberTier);
  const rawTier = getMvcTierRule(normalizedTierId);
  const devQual = input.overlay.developerQualifying ?? !rawTier.requiresDeveloperQualifying;
  const tier =
    rawTier.requiresDeveloperQualifying && !devQual
      ? inferMvcTierFromPoints(rawTier.minAnnualPoints, false)
      : rawTier;

  // 1. Banking Cliff Alert (`bankingCliffAlertDays: [30, 7]`)
  const currentUseYearPts = Math.max(0, input.overlay.pointBuckets?.currentUseYear ?? 0);
  const daysUntilBankingCliff =
    input.daysUntilUseYearEnd - tier.bankingDeadlineDaysBeforeUseYearEnd;
  const maxBankingAlertDay = Math.max(...triggers.bankingCliffAlertDays);
  const criticalBankingAlertDay = Math.min(...triggers.bankingCliffAlertDays);

  if (
    currentUseYearPts > 0 &&
    daysUntilBankingCliff >= 0 &&
    daysUntilBankingCliff <= maxBankingAlertDay
  ) {
    const severity: ProactiveWatcherAlert['severity'] =
      daysUntilBankingCliff <= criticalBankingAlertDay ? 'critical' : 'warning';
    const expectedValueUsd = round2(currentUseYearPts * feePerPt);
    const autoBankNote =
      tier.autoBankOptInPercent > 0
        ? ` (${tier.tierId} auto-bank opt-in covers up to ${tier.autoBankOptInPercent}% if enabled.)`
        : '';

    alerts.push({
      id: `watch-banking-${input.tripId}-${tier.tierId}`,
      tripId: input.tripId,
      category: 'banking_cliff',
      severity,
      title: `Banking cliff in ${daysUntilBankingCliff}d (${tier.tierId})`,
      detail: `${currentUseYearPts.toLocaleString()} current-year Club Points (~$${expectedValueUsd.toLocaleString()} dues value) must be banked at least ${tier.bankingDeadlineDaysBeforeUseYearEnd}d before Use-Year end.${autoBankNote}`,
      expectedValueUsd,
      daysRemaining: daysUntilBankingCliff,
      actionLabel: 'Bank Current-Year Points',
    });
  }

  // 2. Holding Account Rescue (`holdingAccountRescueEnabled` + tier `holdingAccountWindowDays`)
  const heldPts = Math.max(
    0,
    input.heldPointsCount ?? input.overlay.pointBuckets?.holdingAccount ?? 0,
  );
  if (triggers.holdingAccountRescueEnabled && heldPts > 0) {
    const withinCheckInWindow =
      input.daysUntilCheckIn >= 0 &&
      input.daysUntilCheckIn <= tier.holdingAccountWindowDays;
    const withinExpiryWindow =
      input.daysUntilUseYearEnd >= 0 &&
      input.daysUntilUseYearEnd <= tier.holdingAccountWindowDays;

    if (withinCheckInWindow || withinExpiryWindow) {
      const expectedValueUsd = round2(heldPts * feePerPt);
      const severity: ProactiveWatcherAlert['severity'] =
        input.daysUntilUseYearEnd <= 30 ? 'critical' : 'warning';
      alerts.push({
        id: `watch-holding-${input.tripId}-${tier.tierId}`,
        tripId: input.tripId,
        category: 'holding_rescue',
        severity,
        title: `Rescue ${heldPts.toLocaleString()} Holding Account points`,
        detail: `${tier.tierId} holding window is <= ${tier.holdingAccountWindowDays}d prior to check-in. Burn holding points first (FIFO #1) before Use-Year expiration (${input.daysUntilUseYearEnd}d left).`,
        expectedValueUsd,
        daysRemaining: Math.min(input.daysUntilCheckIn, input.daysUntilUseYearEnd),
        actionLabel: 'Apply Holding Points First',
      });
    }
  }

  // 3. Last-Minute Discount Reprice (`lastMinuteRepriceCheckDays: [60, 30]`)
  const maxRepriceDay = Math.max(...triggers.lastMinuteRepriceCheckDays);
  const repriceWindow = Math.min(tier.lastMinuteDiscountWindowDays, maxRepriceDay);
  if (
    tier.lastMinuteDiscountPercent > 0 &&
    repriceWindow > 0 &&
    input.daysUntilCheckIn > 0 &&
    input.daysUntilCheckIn <= repriceWindow
  ) {
    const sampleTripPts = Math.min(4500, Math.max(1500, currentUseYearPts || 3000));
    const savedPts = Math.round(sampleTripPts * (tier.lastMinuteDiscountPercent / 100));
    const expectedValueUsd = round2(savedPts * feePerPt);
    alerts.push({
      id: `watch-reprice-${input.tripId}-${tier.tierId}`,
      tripId: input.tripId,
      category: 'last_minute_reprice',
      severity: input.daysUntilCheckIn <= Math.min(...triggers.lastMinuteRepriceCheckDays) ? 'warning' : 'info',
      title: `${tier.lastMinuteDiscountPercent}% Last-Minute Point Discount window open`,
      detail: `Check-in is ${input.daysUntilCheckIn}d away (within ${tier.tierId} ${tier.lastMinuteDiscountWindowDays}d window). Inspect availability for cancel-and-rebook savings (~${savedPts.toLocaleString()} pts).`,
      expectedValueUsd,
      daysRemaining: input.daysUntilCheckIn,
      actionLabel: 'Check Reprice Inventory',
    });
  }

  // 4. 61-Day Penalty-Free Cancellation Churn Window (`cancellationChurnWindowDays: 61`)
  const churnDay = triggers.cancellationChurnWindowDays;
  if (input.daysUntilCheckIn >= churnDay && input.daysUntilCheckIn <= churnDay + 7) {
    const daysToBoundary = input.daysUntilCheckIn - churnDay;
    alerts.push({
      id: `watch-churn61-${input.tripId}`,
      tripId: input.tripId,
      category: 'cancellation_churn_61d',
      severity: daysToBoundary <= 2 ? 'warning' : 'info',
      title: `61-day cancellation churn window (${input.daysUntilCheckIn}d out)`,
      detail: `Last ${daysToBoundary === 0 ? 'day' : `${daysToBoundary}d`} to cancel/modify without points dropping into the restricted Holding Account at <= ${churnDay - 1}d. Also prime waitlist release window.`,
      expectedValueUsd: round2(2500 * feePerPt),
      daysRemaining: daysToBoundary,
      actionLabel: 'Review Reservation Lock',
    });
  }

  // 5. Cash Price Drops (>= 10% drop)
  for (const watched of input.watchedCashItems ?? []) {
    if (watched.baselinePrice <= 0 || watched.currentPrice >= watched.baselinePrice) {
      continue;
    }
    const savingsUsd = round2(watched.baselinePrice - watched.currentPrice);
    const dropPct = (savingsUsd / watched.baselinePrice) * 100;
    if (dropPct >= 10) {
      alerts.push({
        id: `watch-cash-${input.tripId}-${watched.itemId}`,
        tripId: input.tripId,
        category: 'cash_price_drop',
        severity: dropPct >= 20 ? 'critical' : 'warning',
        title: `Price drop ${Math.round(dropPct)}% on ${watched.title}`,
        detail: `Dropped from $${round2(watched.baselinePrice).toLocaleString()} to $${round2(watched.currentPrice).toLocaleString()} (-$${savingsUsd.toLocaleString()}). Rebook if refundable.`,
        expectedValueUsd: savingsUsd,
        daysRemaining: Math.max(0, input.daysUntilCheckIn),
        itemId: watched.itemId,
        actionLabel: 'Reprice Refundable Rate',
      });
    }
  }

  return alerts.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      b.expectedValueUsd - a.expectedValueUsd,
  );
}
