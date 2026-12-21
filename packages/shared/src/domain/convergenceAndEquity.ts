export interface OriginTravelerInput { userId: string; name: string; originIata: string; }
export interface SynchronizedOriginLeg {
  userId: string; name: string; originIata: string; destIata: string; carrier: string;
  flightNumber: string; departIso: string; arriveIso: string; durationMinutes: number; priceUsd: number;
}

export interface MultiOriginConvergenceResult {
  destination: string;
  destIata: string;
  legs: SynchronizedOriginLeg[];
  earliestArriveIso: string;
  latestArriveIso: string;
  arrivalSpreadMinutes: number;
  withinOptimalWindow: boolean;
  lod2bBadgeLabel: string;
  totalGroupAirUsd: number;
  sharedTransferPickupIso: string;
}

export type BedroomRoomTier = 'master_king' | 'guest_queen' | 'studio_lockoff';

export const BEDROOM_EQUITY_WEIGHTS: Readonly<Record<BedroomRoomTier, number>> = {
  master_king: 1.38,
  guest_queen: 1.0,
  studio_lockoff: 0.72,
};

export interface BedroomEquityAssignment {
  userId: string;
  name: string;
  roomTier: BedroomRoomTier;
  sponsorContributionUsd?: number;
  familySubsidyReceivedUsd?: number;
}

export interface BedroomEquityShare {
  userId: string;
  name: string;
  roomTier: BedroomRoomTier;
  weight: number;
  weightSharePct: number;
  baseBedroomShareUsd: number;
  sponsorContributionUsd: number;
  subsidyReceivedUsd: number;
  subsidyCoveredUsd: number;
  netPayableUsd: number;
  effectiveSharePct: number;
  clubPointsShare?: number;
}

export interface VillaBedroomEquityResult {
  villaType: '2BR Lock-Off' | '3BR Villa';
  totalCostUsd: number;
  totalClubPoints?: number;
  totalSponsorPoolUsd: number;
  totalSubsidyAppliedUsd: number;
  shares: BedroomEquityShare[];
  sumPayableUsd: number;
  sumClubPoints?: number;
}

interface OriginFlightProfile {
  carrier: string;
  flightPrefix: string;
  baseDurationMin: number;
  arrivalOffsetMin: number;
  basePriceUsd: number;
}

const DESTINATION_IATA_MAP: ReadonlyArray<readonly [RegExp, string, number]> = [
  [/maui|kahului|kaanapali|wailea|\bogg\b/i, 'OGG', 0],
  [/honolulu|oahu|waikiki|\bhnl\b/i, 'HNL', -10],
  [/tokyo|haneda|narita|\bhnd\b|\bnrt\b/i, 'HND', 260],
  [/amalfi|naples|positano|capri|\bnap\b/i, 'NAP', 210],
  [/aspen|snowmass|\base\b/i, 'ASE', -140],
  [/miami|south beach|\bmia\b/i, 'MIA', -130],
  [/paris|\bcdg\b/i, 'CDG', 170],
  [/london|\blhr\b/i, 'LHR', 150],
  [/rome|\bfco\b/i, 'FCO', 200],
  [/cancun|riviera maya|\bcun\b/i, 'CUN', -120],
  [/cabo|los cabos|\bsjd\b/i, 'SJD', -130],
  [/zurich|swiss alps|\bzrh\b/i, 'ZRH', 190],
  [/new york|\bjfk\b/i, 'JFK', -150],
  [/san francisco|\bsfo\b/i, 'SFO', -160],
  [/los angeles|\blax\b/i, 'LAX', -165],
];

const ORIGIN_PROFILES: Readonly<Record<string, OriginFlightProfile>> = {
  LAX: { carrier: 'Hawaiian Airlines', flightPrefix: 'HA', baseDurationMin: 345, arrivalOffsetMin: 0, basePriceUsd: 540 },
  SFO: { carrier: 'United Airlines', flightPrefix: 'UA', baseDurationMin: 335, arrivalOffsetMin: 15, basePriceUsd: 565 },
  SEA: { carrier: 'Alaska Airlines', flightPrefix: 'AS', baseDurationMin: 365, arrivalOffsetMin: 20, basePriceUsd: 580 },
  ORD: { carrier: 'United Airlines', flightPrefix: 'UA', baseDurationMin: 525, arrivalOffsetMin: 35, basePriceUsd: 785 },
  DFW: { carrier: 'American Airlines', flightPrefix: 'AA', baseDurationMin: 485, arrivalOffsetMin: 40, basePriceUsd: 740 },
  AUS: { carrier: 'American Airlines', flightPrefix: 'AA', baseDurationMin: 510, arrivalOffsetMin: 50, basePriceUsd: 760 },
  JFK: { carrier: 'Delta Air Lines', flightPrefix: 'DL', baseDurationMin: 615, arrivalOffsetMin: 65, basePriceUsd: 890 },
  BOS: { carrier: 'Delta Air Lines', flightPrefix: 'DL', baseDurationMin: 630, arrivalOffsetMin: 70, basePriceUsd: 910 },
  MIA: { carrier: 'American Airlines', flightPrefix: 'AA', baseDurationMin: 605, arrivalOffsetMin: 75, basePriceUsd: 865 },
};

const EXTREME_OFFSET_ORIGINS = new Set(['SYD', 'SIN', 'DXB', 'JNB', 'BOM', 'DEL', 'HKG', 'ICN']);
const round2 = (n: number): number => Math.round(n * 100) / 100;

function resolveDestinationIata(destination: string): { destIata: string; durationDeltaMin: number } {
  const trimmed = destination.trim();
  for (const [pattern, iata, delta] of DESTINATION_IATA_MAP) {
    if (pattern.test(trimmed)) return { destIata: iata, durationDeltaMin: delta };
  }
  const letters = trimmed.replace(/[^a-zA-Z]/g, '').toUpperCase();
  return { destIata: (letters.slice(0, 3) || 'DST').padEnd(3, 'X'), durationDeltaMin: 0 };
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Evaluates synchronized multi-origin air arrivals, spread, LOD 2B badge, and shared transfer pickup (+35m). */
export function evaluateMultiOriginConvergence(params: {
  destination: string;
  travelers: readonly OriginTravelerInput[];
  targetDate?: string;
  maxSpreadMinutes?: number;
}): MultiOriginConvergenceResult {
  const { destIata, durationDeltaMin } = resolveDestinationIata(params.destination);
  const maxSpreadMinutes = params.maxSpreadMinutes ?? 120;
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(params.targetDate ?? '') ? params.targetDate! : '2026-07-18';
  const baseArrivalMs = Date.parse(`${dateStr}T19:00:00.000Z`);

  if (params.travelers.length === 0) {
    const iso = new Date(baseArrivalMs).toISOString();
    return {
      destination: params.destination, destIata, legs: [], earliestArriveIso: iso, latestArriveIso: iso,
      arrivalSpreadMinutes: 0, withinOptimalWindow: true, lod2bBadgeLabel: '0 origins · 0m spread (<=90m sync)',
      totalGroupAirUsd: 0, sharedTransferPickupIso: new Date(baseArrivalMs + 35 * 60_000).toISOString(),
    };
  }

  const legs: SynchronizedOriginLeg[] = params.travelers.map((t, idx) => {
    const originIata = t.originIata.trim().toUpperCase() || 'LAX';
    const profile = ORIGIN_PROFILES[originIata];
    const hash = hashSeed(`${originIata}:${destIata}:${t.userId}`);
    const isExtreme = EXTREME_OFFSET_ORIGINS.has(originIata);
    const arrivalOffsetMin = profile ? profile.arrivalOffsetMin : isExtreme ? 155 + (hash % 35) : 25 + (hash % 45);
    const durationMinutes = Math.max(95, (profile ? profile.baseDurationMin : isExtreme ? 780 : 390) + durationDeltaMin);
    const arriveMs = baseArrivalMs + arrivalOffsetMin * 60_000;
    const departMs = arriveMs - durationMinutes * 60_000;
    const prefix = profile?.flightPrefix ?? (isExtreme ? 'SQ' : 'UA');
    return {
      userId: t.userId, name: t.name, originIata, destIata,
      carrier: profile?.carrier ?? (isExtreme ? 'Singapore Airlines' : 'United Airlines'),
      flightNumber: `${prefix}${100 + ((hash + idx * 17) % 850)}`,
      departIso: new Date(departMs).toISOString(),
      arriveIso: new Date(arriveMs).toISOString(),
      durationMinutes,
      priceUsd: round2((profile?.basePriceUsd ?? (isExtreme ? 1380 : 695)) + Math.max(-120, Math.round(durationDeltaMin * 0.8))),
    };
  });

  const times = legs.map((l) => Date.parse(l.arriveIso));
  const earliestMs = Math.min(...times);
  const latestMs = Math.max(...times);
  const arrivalSpreadMinutes = Math.round((latestMs - earliestMs) / 60_000);
  const withinOptimalWindow = arrivalSpreadMinutes <= maxSpreadMinutes;
  const uniqueOrigins = new Set(legs.map((l) => l.originIata)).size;
  const syncSuffix = arrivalSpreadMinutes <= 90 ? '<=90m sync' : withinOptimalWindow ? `<=${maxSpreadMinutes}m sync` : `>${maxSpreadMinutes}m staggered`;

  return {
    destination: params.destination, destIata, legs,
    earliestArriveIso: new Date(earliestMs).toISOString(),
    latestArriveIso: new Date(latestMs).toISOString(),
    arrivalSpreadMinutes, withinOptimalWindow,
    lod2bBadgeLabel: `${uniqueOrigins} origins · ${arrivalSpreadMinutes}m spread (${syncSuffix})`,
    totalGroupAirUsd: round2(legs.reduce((sum, l) => sum + l.priceUsd, 0)),
    sharedTransferPickupIso: new Date(latestMs + 35 * 60_000).toISOString(),
  };
}

function allocateByWeights(totalUnits: number, weights: readonly number[]): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const safe = totalWeight > 0 ? weights : weights.map(() => 1);
  const denom = safe.reduce((a, b) => a + b, 0);
  const raw = safe.map((w) => (totalUnits * w) / denom);
  const floored = raw.map((v) => Math.floor(v));
  let rem = totalUnits - floored.reduce((a, b) => a + b, 0);
  const order = raw.map((v, idx) => ({ idx, frac: v - floored[idx] })).sort((a, b) => b.frac - a.frac || a.idx - b.idx);
  for (let i = 0; i < order.length && rem > 0; i++, rem--) floored[order[i].idx] += 1;
  return floored;
}

/** Computes cent-accurate bedroom-equity + asymmetric family subsidy splits (USD & optional Club Points). */
export function computeVillaBedroomEquity(params: {
  totalCostUsd: number;
  totalClubPoints?: number;
  villaType: '2BR Lock-Off' | '3BR Villa';
  assignments: readonly BedroomEquityAssignment[];
}): VillaBedroomEquityResult {
  const totalCents = Math.max(0, Math.round(params.totalCostUsd * 100));
  const totalClubPoints = typeof params.totalClubPoints === 'number' ? Math.max(0, Math.round(params.totalClubPoints)) : undefined;
  if (params.assignments.length === 0) {
    return {
      villaType: params.villaType, totalCostUsd: round2(totalCents / 100), totalClubPoints,
      totalSponsorPoolUsd: 0, totalSubsidyAppliedUsd: 0, shares: [], sumPayableUsd: 0,
      sumClubPoints: totalClubPoints !== undefined ? 0 : undefined,
    };
  }

  const weights = params.assignments.map((a) => BEDROOM_EQUITY_WEIGHTS[a.roomTier]);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const reqSponsors = params.assignments.map((a) => Math.max(0, Math.round((a.sponsorContributionUsd ?? 0) * 100)));
  const rawSponsorSum = reqSponsors.reduce((a, b) => a + b, 0);
  const sponsorCents = rawSponsorSum > totalCents ? allocateByWeights(totalCents, reqSponsors) : reqSponsors;
  const totalSponsorCents = sponsorCents.reduce((a, b) => a + b, 0);
  const baseBedroomCents = allocateByWeights(totalCents - totalSponsorCents, weights);

  const subsidyReceivedCents = params.assignments.map((a, idx) =>
    Math.min(baseBedroomCents[idx], Math.max(0, Math.round((a.familySubsidyReceivedUsd ?? 0) * 100))),
  );
  let totalSubsidyCents = subsidyReceivedCents.reduce((a, b) => a + b, 0);
  let coverWeights = sponsorCents.map((c, idx) => (subsidyReceivedCents[idx] > 0 ? 0 : c));
  if (coverWeights.reduce((a, b) => a + b, 0) <= 0) coverWeights = weights.map((w, idx) => (subsidyReceivedCents[idx] > 0 ? 0 : w));
  if (coverWeights.reduce((a, b) => a + b, 0) <= 0) {
    totalSubsidyCents = 0;
    subsidyReceivedCents.fill(0);
  }
  const subsidyCoveredCents = totalSubsidyCents > 0 ? allocateByWeights(totalSubsidyCents, coverWeights) : params.assignments.map(() => 0);
  const netPayableCents = params.assignments.map((_, idx) => baseBedroomCents[idx] + sponsorCents[idx] - subsidyReceivedCents[idx] + subsidyCoveredCents[idx]);
  const clubPointsShares = totalClubPoints !== undefined ? allocateByWeights(totalClubPoints, totalCents > 0 ? netPayableCents : weights) : undefined;

  const shares: BedroomEquityShare[] = params.assignments.map((a, idx) => ({
    userId: a.userId, name: a.name, roomTier: a.roomTier, weight: weights[idx],
    weightSharePct: round2((weights[idx] / totalWeight) * 100),
    baseBedroomShareUsd: round2(baseBedroomCents[idx] / 100),
    sponsorContributionUsd: round2(sponsorCents[idx] / 100),
    subsidyReceivedUsd: round2(subsidyReceivedCents[idx] / 100),
    subsidyCoveredUsd: round2(subsidyCoveredCents[idx] / 100),
    netPayableUsd: round2(netPayableCents[idx] / 100),
    effectiveSharePct: totalCents > 0 ? round2((netPayableCents[idx] / totalCents) * 100) : round2((weights[idx] / totalWeight) * 100),
    clubPointsShare: clubPointsShares ? clubPointsShares[idx] : undefined,
  }));

  return {
    villaType: params.villaType, totalCostUsd: round2(totalCents / 100), totalClubPoints,
    totalSponsorPoolUsd: round2(totalSponsorCents / 100),
    totalSubsidyAppliedUsd: round2(totalSubsidyCents / 100),
    shares, sumPayableUsd: round2(netPayableCents.reduce((a, b) => a + b, 0) / 100),
    sumClubPoints: clubPointsShares ? clubPointsShares.reduce((a, b) => a + b, 0) : undefined,
  };
}
