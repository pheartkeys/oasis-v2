import type { SweepstakesDetails, SweepstakesEntryReceipt } from './marketplaceTypes';

export const NO_PURCHASE_NECESSARY_NOTICE =
  'NO PURCHASE NECESSARY TO ENTER OR WIN. A purchase will not increase your chances of winning. Void where prohibited.';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

let entrySequence = 0;

function fnv1a32(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function formatSweepstakesCountdown(
  endsAtIso: string,
  nowMs = Date.now(),
): { days: number; hours: number; minutes: number; expired: boolean; label: string } {
  const endMs = Date.parse(endsAtIso);
  if (!Number.isFinite(endMs) || endMs <= nowMs) {
    return { days: 0, hours: 0, minutes: 0, expired: true, label: 'Ended' };
  }

  const remainingMs = endMs - nowMs;
  const days = Math.floor(remainingMs / MS_PER_DAY);
  const hours = Math.floor((remainingMs % MS_PER_DAY) / MS_PER_HOUR);
  const minutes = Math.floor((remainingMs % MS_PER_HOUR) / MS_PER_MINUTE);

  let label: string;
  if (days > 0) {
    label = `${days}d ${hours}h ${minutes}m left`;
  } else if (hours > 0) {
    label = `${hours}h ${minutes}m left`;
  } else if (minutes > 0) {
    label = `${minutes}m left`;
  } else {
    label = '< 1m left';
  }

  return { days, hours, minutes, expired: false, label };
}

export function validateSweepstakesEligibility(
  details: SweepstakesDetails,
  opts?: {
    ageYears?: number;
    countryCode?: string;
    existingEntryCount?: number;
    nowMs?: number;
  },
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const countdown = formatSweepstakesCountdown(details.endsAtIso, opts?.nowMs);

  if (countdown.expired) {
    reasons.push('Sweepstakes entry window has closed.');
  }

  if (details.noPurchaseNecessary !== true) {
    reasons.push('Official rules must confirm no purchase necessary.');
  }

  const minAgeMatch = details.eligibility.match(/\b(18|19|21)\+/);
  const minAge = minAgeMatch ? Number(minAgeMatch[1]) : 18;
  if (opts?.ageYears !== undefined && opts.ageYears < minAge) {
    reasons.push(`Must be at least ${minAge} years old to enter.`);
  }

  if (opts?.countryCode !== undefined) {
    const normalized = opts.countryCode.trim().toUpperCase();
    const mentionsUs = /\b(us|u\.s\.|united states)\b/i.test(details.eligibility);
    const mentionsCanada = /\b(ca|canada)\b/i.test(details.eligibility);
    if (!normalized) {
      reasons.push('Country code is required to verify eligibility.');
    } else if (mentionsUs) {
      const allowed = mentionsCanada ? new Set(['US', 'CA']) : new Set(['US']);
      if (!allowed.has(normalized)) {
        reasons.push(`Not eligible in country ${normalized}.`);
      }
    }
  }

  if (
    opts?.existingEntryCount !== undefined &&
    opts.existingEntryCount >= details.maxEntriesPerUser
  ) {
    reasons.push(`Maximum entries per user (${details.maxEntriesPerUser}) reached.`);
  }

  return { eligible: reasons.length === 0, reasons };
}

export function buildOfficialRulesDisclosure(details: SweepstakesDetails): {
  headline: string;
  noPurchaseNotice: string;
  eligibility: string;
  odds: string;
  prizeValueLabel: string;
  summary: string;
} {
  return {
    headline: `${details.prizeTitle} — Official Rules`,
    noPurchaseNotice: NO_PURCHASE_NECESSARY_NOTICE,
    eligibility: details.eligibility,
    odds: details.oddsDisclosure,
    prizeValueLabel: `ARV $${Math.round(details.prizeValueUsd).toLocaleString('en-US')}`,
    summary: details.officialRulesSummary,
  };
}

export function createSweepstakesEntryReceipt(params: {
  details: SweepstakesDetails;
  itemId: string;
  tripId: string;
  nowMs?: number;
}): SweepstakesEntryReceipt {
  const enteredAt = params.nowMs ?? Date.now();
  entrySequence += 1;
  const seed = `${params.details.sweepstakesId}|${params.itemId}|${params.tripId}|${enteredAt}|${entrySequence}`;
  const hashA = fnv1a32(seed).toString(36).toUpperCase().padStart(6, '0').slice(0, 4);
  const hashB = fnv1a32(`oasis:${seed}`).toString(36).toUpperCase().padStart(6, '0').slice(0, 4);
  const entryId = `swp-entry-${enteredAt.toString(36)}-${entrySequence.toString(36)}`;

  return {
    entryId,
    sweepstakesId: params.details.sweepstakesId,
    itemId: params.itemId,
    tripId: params.tripId,
    enteredAt,
    confirmationCode: `SWP-${hashA}-${hashB}`,
    noPurchaseNecessaryAcknowledged: true,
  };
}
