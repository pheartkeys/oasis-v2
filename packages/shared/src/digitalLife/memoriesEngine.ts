import type { FxCurrency, SharedExpenseEntry } from '../domain/domainTypes';
import { FxAndExpenseLedger, convertCurrency } from '../domain/fxAndExpenseLedger';
import type { MosaicItem, TripSegment } from '../types';
import type {
  GroupIouSettlementLink,
  MemoryHighlightStop,
  ResidualAirlineECredit,
  ResidualECreditAlert,
  TripMemoriesJournal,
} from './digitalLifeTypes';

const MAX_WEIGHT_DELTA = 0.08;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clampDelta(value: number): number {
  return Math.round(Math.max(-MAX_WEIGHT_DELTA, Math.min(MAX_WEIGHT_DELTA, value)) * 1000) / 1000;
}

function extractCarrierFromTitle(title: string): string {
  const cleaned = title.replace(/^residual\s+credit:\s*/i, '').trim();
  const carrierMatch = cleaned.match(/\b(United|Delta|American|Alaska|Hawaiian|JetBlue|Southwest|ANA|JAL|British Airways|Lufthansa|Air France|Emirates)\b/i);
  if (carrierMatch) return carrierMatch[1];
  const iataMatch = cleaned.match(/\b([A-Z]{2})\s?\d{1,4}\b/);
  if (iataMatch) return iataMatch[1];
  return cleaned.slice(0, 32) || 'Airline Partner';
}

/**
 * Wraps `FxAndExpenseLedger.computeNetIouSettlements` to emit minimal-transfer
 * Stripe, Venmo, and Splitwise settlement deep links.
 */
export function buildGroupIouSettlementLinks(
  expenses: readonly SharedExpenseEntry[],
  currency: FxCurrency = 'USD',
): GroupIouSettlementLink[] {
  if (expenses.length === 0) return [];
  const ledger = new FxAndExpenseLedger();
  for (const exp of expenses) {
    ledger.addExpense(exp);
  }
  const settlements = ledger.computeNetIouSettlements(currency);
  return settlements.map((s, idx) => {
    const amt = s.amount.toFixed(2);
    const amountUsd = currency === 'USD' ? round2(s.amount) : convertCurrency(s.amount, currency, 'USD');
    const note = `Oasis trip settlement: ${s.fromUserId} -> ${s.toUserId}`;
    const encFrom = encodeURIComponent(s.fromUserId);
    const encTo = encodeURIComponent(s.toUserId);
    const encCurr = encodeURIComponent(currency);
    const encNote = encodeURIComponent(note);
    return {
      id: `iou-${idx + 1}-${s.fromUserId}-${s.toUserId}`,
      fromUserId: s.fromUserId,
      toUserId: s.toUserId,
      amountUsd,
      currency,
      stripeUrl: `https://buy.stripe.com/oasis-settle?from=${encFrom}&to=${encTo}&amount=${amt}&currency=${encCurr}`,
      venmoUrl: `https://venmo.com/?txn=pay&recipients=${encTo}&amount=${amt}&note=${encNote}`,
      splitwiseUrl: `https://secure.splitwise.com/#/expenses/new?amount=${amt}&currency=${encCurr}&description=${encNote}`,
      settled: false,
    };
  });
}

/**
 * Evaluates residual airline eCredits for post-trip expiry alerts:
 * `< 45` days = `'critical'`, `< 120` days = `'warning'`, else `'nominal'`.
 */
export function evaluateResidualECreditAlerts(
  credits: readonly (ResidualAirlineECredit & { carrier?: string; travelerUserId?: string })[],
  nowMs = Date.now(),
): ResidualECreditAlert[] {
  const alerts: ResidualECreditAlert[] = [];
  for (const credit of credits) {
    if (credit.status !== 'available') continue;
    const daysRemaining = Math.max(0, Math.ceil((credit.expiresAt - nowMs) / 86_400_000));
    const urgency: ResidualECreditAlert['urgency'] =
      daysRemaining < 45 ? 'critical' : daysRemaining < 120 ? 'warning' : 'nominal';
    const amountUsd =
      credit.currency === 'USD'
        ? round2(credit.amountUsd)
        : convertCurrency(credit.amountUsd, credit.currency, 'USD');
    alerts.push({
      creditId: credit.id,
      carrier: credit.carrier ?? extractCarrierFromTitle(credit.title),
      amountUsd,
      expiresAtIso: new Date(credit.expiresAt).toISOString(),
      daysRemaining,
      urgency,
      travelerUserId: credit.travelerUserId ?? 'primary',
    });
  }
  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

/**
 * Builds the post-trip Memories journal aggregating completed stops, spend/savings totals,
 * minimal-transfer IOU settlement links, and residual eCredit expiry alerts.
 */
export function buildTripMemoriesJournal(params: {
  tripId: string;
  tripTitle: string;
  destination: string;
  completedDates: string;
  segments: readonly TripSegment[];
  catalog: readonly MosaicItem[];
  expenses: readonly SharedExpenseEntry[];
  eCredits: readonly (ResidualAirlineECredit & { carrier?: string; travelerUserId?: string })[];
  nowMs?: number;
}): TripMemoriesJournal {
  const nowMs = params.nowMs ?? Date.now();
  const byId = new Map<string, MosaicItem>(params.catalog.map((item) => [item.id, item]));

  let totalSpendUsd = 0;
  let effectiveTotalUsd = 0;

  const stops: MemoryHighlightStop[] = params.segments.map((seg) => {
    const matched = byId.get(seg.itemId);
    totalSpendUsd += Math.max(0, seg.price);
    effectiveTotalUsd += Math.max(0, seg.effectiveCost);
    const dateRange = seg.checkIn === seg.checkOut ? seg.checkIn : `${seg.checkIn} → ${seg.checkOut}`;
    return {
      segmentId: seg.id,
      itemId: seg.itemId,
      title: seg.title,
      vertical: seg.vertical,
      location: seg.location,
      dateRange,
      imageUrl: matched?.imageUrl ?? '',
      highlightNote: matched?.summary ?? `${seg.selectedTierName} · ${seg.location}`,
      effectiveCostUsd: round2(seg.effectiveCost),
    };
  });

  const roundedTotal = round2(totalSpendUsd);
  const roundedSavings = round2(Math.max(0, totalSpendUsd - effectiveTotalUsd));

  return {
    tripId: params.tripId,
    tripTitle: params.tripTitle,
    destination: params.destination,
    completedDates: params.completedDates,
    totalSpendUsd: roundedTotal,
    effectiveSavingsUsd: roundedSavings,
    stops,
    iouLinks: buildGroupIouSettlementLinks(params.expenses, 'USD'),
    eCreditAlerts: evaluateResidualECreditAlerts(params.eCredits, nowMs),
    profileRefinementOptIn: false,
    ratingDeltas: {},
    updatedAt: nowMs,
  };
}

/**
 * Applies a traveler rating to a completed stop. Computes damped profile weight deltas
 * strictly bounded within `[-0.08, +0.08]` ONLY when `optInProfileRefinement === true`;
 * when `false`, returns `{}` deltas so traveler profile weights remain untouched.
 */
export function applyOptInStopRating(
  journal: TripMemoriesJournal,
  params: {
    segmentId: string;
    rating: 1 | 2 | 3 | 4 | 5;
    optInProfileRefinement: boolean;
  },
): {
  journal: TripMemoriesJournal;
  profileWeightDeltas: Record<string, number>;
} {
  const target = journal.stops.find((s) => s.segmentId === params.segmentId);
  if (!target) {
    return { journal, profileWeightDeltas: {} };
  }

  const stops = journal.stops.map((s) =>
    s.segmentId === params.segmentId ? { ...s, userRating: params.rating } : s,
  );
  const now = Date.now();

  if (!params.optInProfileRefinement) {
    return {
      journal: {
        ...journal,
        stops,
        profileRefinementOptIn: false,
        ratingDeltas: {},
        updatedAt: now,
      },
      profileWeightDeltas: {},
    };
  }

  const rawStep = (params.rating - 3) * 0.04; // 1 -> -0.08, 3 -> 0, 5 -> +0.08
  const stepDelta = clampDelta(rawStep);
  const halfDelta = clampDelta(rawStep * 0.5);
  const verticalKey = `vertical:${target.vertical}`;

  const profileWeightDeltas: Record<string, number> = {
    [verticalKey]: stepDelta,
    rating: stepDelta,
    perkValue: halfDelta,
  };

  const mergedDeltas: Record<string, number> = { ...journal.ratingDeltas };
  for (const [key, delta] of Object.entries(profileWeightDeltas)) {
    mergedDeltas[key] = clampDelta((mergedDeltas[key] ?? 0) + delta);
  }

  return {
    journal: {
      ...journal,
      stops,
      profileRefinementOptIn: true,
      ratingDeltas: mergedDeltas,
      updatedAt: now,
    },
    profileWeightDeltas,
  };
}
