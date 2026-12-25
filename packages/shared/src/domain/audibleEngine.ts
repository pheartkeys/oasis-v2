import type { OpportunityAlertPill } from '../intelligence/intelligenceTypes';
import { compileSaliencePolicy } from '../intelligence/salienceCompiler';
import type { EnclaveSanitizedPolicy, MosaicItem, SubTriggerId, TripDnaV2, TripSegment } from '../types';
import type { IcsBusyWindow, TripGraphIssue, TripGraphSegmentInput } from './domainTypes';
import { validateTripGraph } from './tripGraph';

export type DisruptionKind = 'flight_delay' | 'weather_washout' | 'venue_closure' | 'pace_slip';

export interface DisruptionRippleStep {
  segmentId: string;
  title: string;
  impact: 'delayed' | 'missed_connection' | 'late_checkin' | 'cancelled_outdoor' | 'pushed_reservation';
  deltaMinutes: number;
  detail: string;
}

export interface PreSolvedAudible {
  id: 'audible_a' | 'audible_b';
  trackKind: 'continuity' | 'goal_aligned_pivot';
  title: string;
  subtitle: string;
  rationale: string;
  fareDeltaUsd: number;
  irreversiblePoints: boolean;
  requiresTier3Gate: boolean;
  affectedSegmentCount: number;
  cascadedSegments: TripSegment[];
  replacementItem?: MosaicItem;
  commsActions: string[];
  timeSavedOrRecoveredMin: number;
}

export interface StatutoryClaimSummary {
  regime: 'EU261' | 'UK261' | 'US_DOT';
  eligible: boolean;
  estimatedAmountLabel: string;
  summary: string;
}

export interface DisruptionAudibleBundle {
  id: string;
  tripId: string;
  kind: DisruptionKind;
  headline: string;
  detail: string;
  delayMinutes: number;
  crisisPolicy: EnclaveSanitizedPolicy;
  criticalAlertPill: OpportunityAlertPill & { criticalScheduleCollision: boolean };
  graphIssues: TripGraphIssue[];
  rippleChain: DisruptionRippleStep[];
  audibleA: PreSolvedAudible;
  audibleB: PreSolvedAudible;
  autoStagedStatutoryClaim: StatutoryClaimSummary | null;
  createdAt: number;
}

function shiftIso(isoOrDate: string, deltaMinutes: number, fallbackHour = 14): string {
  const raw = isoOrDate.includes('T') ? isoOrDate : `${isoOrDate.slice(0, 10)}T${String(fallbackHour).padStart(2, '0')}:00:00Z`;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms + deltaMinutes * 60_000).toISOString() : isoOrDate;
}

function fmtDelta(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h > 0 ? `+${h}h${m > 0 ? ` ${m}m` : ''}` : `+${m}m`;
}

function detectStatutoryClaim(kind: DisruptionKind, delayMinutes: number, seg?: TripSegment): StatutoryClaimSummary | null {
  if (kind !== 'flight_delay' || delayMinutes < 165) return null;
  const ext = seg as TripGraphSegmentInput | undefined;
  const hay = `${seg?.title ?? ''} ${seg?.location ?? ''} ${ext?.originIata ?? ''} ${ext?.destIata ?? ''}`.toUpperCase();
  if (/LONDON|LHR|LGW|UK|EDINBURGH/.test(hay)) {
    return { regime: 'UK261', eligible: true, estimatedAmountLabel: '£520 per passenger', summary: `UK261 claim auto-staged for ${fmtDelta(delayMinutes)} delay (£520/pax + meal care).` };
  }
  if (/PARIS|ROME|AMALFI|COMO|ZURICH|ZERMATT|LISBON|SANTORINI|CDG|ORY|FCO|MXP|NAP|ZRH/.test(hay)) {
    return { regime: 'EU261', eligible: true, estimatedAmountLabel: '€600 per passenger', summary: `EU261 (EC 261/2004) claim auto-staged for ${fmtDelta(delayMinutes)} delay (€600/pax).` };
  }
  return { regime: 'US_DOT', eligible: true, estimatedAmountLabel: '$200–$450 Care + Carrier Credit', summary: `US DOT disruption claim staged for ${fmtDelta(delayMinutes)} delay (fee waiver + care voucher).` };
}

function pickGoalAlignedReplacement(
  catalog: readonly MosaicItem[],
  tripDna: TripDnaV2,
  targetLocation: string,
  excludeIds: ReadonlySet<string>,
  kind: DisruptionKind,
): MosaicItem | undefined {
  const goals = new Set(tripDna.tripConstitution.goals.map((g) => g.toLowerCase()));
  const city = targetLocation.split(',')[0]?.trim().toLowerCase() ?? '';
  let best: MosaicItem | undefined;
  let bestScore = -Infinity;
  for (const item of catalog) {
    if (excludeIds.has(item.id)) continue;
    let score = item.rating * 10 + (item.specs.refundable ? 15 : 0) + (city && item.location.toLowerCase().includes(city) ? 45 : 0);
    for (const tag of item.goalTags) if (goals.has(tag.toLowerCase())) score += 22;
    if ((kind === 'weather_washout' || kind === 'venue_closure') && /spa|thermal|sommelier|counter|museum|artisan|wellness|hotel|resort/i.test(`${item.title} ${item.vertical}`)) score += 28;
    if (kind === 'flight_delay' && (item.specs.directFlight || item.vertical === 'experience' || item.vertical === 'hotel')) score += 18;
    if (score > bestScore) { bestScore = score; best = item; }
  }
  return best ?? catalog[0];
}

export function synthesizeDisruptionAudibles(params: {
  tripId: string;
  kind: DisruptionKind;
  delayMinutes?: number;
  affectedSegmentId?: string;
  segments: readonly TripSegment[];
  catalog: readonly MosaicItem[];
  tripDna: TripDnaV2;
}): DisruptionAudibleBundle {
  const createdAt = Date.now();
  const delayMinutes = params.delayMinutes ?? (params.kind === 'flight_delay' ? 165 : params.kind === 'pace_slip' ? 75 : 120);
  const deltaLabel = fmtDelta(delayMinutes);
  const trigger: SubTriggerId = params.kind === 'flight_delay' ? 'active_flight_disruption' : params.kind === 'weather_washout' ? 'severe_weather_washout' : 'venue_closure_or_pace_slip';

  const crisisPolicy = compileSaliencePolicy({
    tripDna: {
      ...params.tripDna,
      velocityMode: 'crisis_triage',
      activeTraits: Array.from(new Set([...params.tripDna.activeTraits, 'hard_anchor_crisis'])),
      subTriggers: Array.from(new Set([...params.tripDna.subTriggers, trigger])),
    },
    daysUntilDeparture: 2 / 24,
  }).policy;

  const ordered = [...params.segments].sort((a, b) => a.pinnedAt - b.pinnedAt);
  const foundIdx = params.affectedSegmentId
    ? ordered.findIndex((s) => s.id === params.affectedSegmentId)
    : params.kind === 'flight_delay'
      ? ordered.findIndex((s) => s.vertical === 'private_jet' || /flight|airline|charter/i.test(s.title))
      : params.kind === 'weather_washout' || params.kind === 'venue_closure'
        ? ordered.findIndex((s) => s.vertical === 'experience')
        : 0;
  const safeIdx = foundIdx >= 0 ? foundIdx : 0;
  const primarySeg = ordered[safeIdx];

  const rippleChain: DisruptionRippleStep[] = [];
  if (params.kind === 'flight_delay') {
    const [s1, s2, s3] = [primarySeg, ordered[safeIdx + 1], ordered[safeIdx + 2]];
    const s2Flight = Boolean(s2 && ((s2 as TripGraphSegmentInput).isFlight || /flight|connect/i.test(s2.title)));
    rippleChain.push(
      { segmentId: s1?.id ?? 'seg-flight-primary', title: s1?.title ?? 'Outbound Carrier Flight', impact: 'delayed', deltaMinutes: delayMinutes, detail: `Carrier posted ${deltaLabel} (${delayMinutes}m) arrival slip.` },
      { segmentId: s2?.id ?? 'seg-transfer-checkin', title: s2?.title ?? 'Airport Ground Transfer & Resort Check-In', impact: s2Flight ? 'missed_connection' : 'late_checkin', deltaMinutes: Math.max(30, delayMinutes - 25), detail: s2Flight ? `Inbound ${deltaLabel} delay breaches MCT for ${s2?.title}.` : `Airport transfer & resort check-in pushed ${fmtDelta(Math.max(30, delayMinutes - 25))}.` },
      { segmentId: s3?.id ?? 'seg-evening-dining', title: s3?.title ?? 'Evening Dining & Excursion', impact: 'pushed_reservation', deltaMinutes: Math.max(30, delayMinutes - 45), detail: `Evening dining/excursion window compressed by +${Math.max(30, delayMinutes - 45)}m.` },
    );
  } else {
    const nextSeg = ordered[safeIdx + 1];
    rippleChain.push(
      { segmentId: primarySeg?.id ?? 'seg-disrupted-primary', title: primarySeg?.title ?? 'Scheduled Activity', impact: params.kind === 'weather_washout' ? 'cancelled_outdoor' : 'delayed', deltaMinutes: delayMinutes, detail: `${params.kind.replace('_', ' ')} disrupts ${delayMinutes}m scheduled block.` },
      { segmentId: nextSeg?.id ?? 'seg-downstream-slot', title: nextSeg?.title ?? 'Downstream Evening Reservation', impact: 'pushed_reservation', deltaMinutes: Math.max(30, Math.round(delayMinutes * 0.6)), detail: 'Downstream buffer compressed; requires slot cushion or indoor pivot.' },
    );
  }

  const shiftedForGraph: TripGraphSegmentInput[] = ordered.map((seg, idx) => {
    const ext = seg as TripGraphSegmentInput;
    if (idx !== safeIdx) return { ...ext };
    return { ...ext, isFlight: ext.isFlight ?? params.kind === 'flight_delay', departIso: shiftIso(ext.departIso ?? seg.checkIn, delayMinutes, 11), arriveIso: shiftIso(ext.arriveIso ?? seg.checkOut, delayMinutes, 16) };
  });
  const baseDate = (primarySeg?.checkIn ?? '2027-08-12').slice(0, 10);
  const busyHold: IcsBusyWindow[] = rippleChain.length >= 2 ? [{
    id: 'busy-downstream-hold', title: rippleChain[rippleChain.length - 1].title,
    startIso: `${baseDate}T16:30:00Z`, endIso: `${baseDate}T19:30:00Z`,
  }] : [];
  const graphValidation = validateTripGraph(shiftedForGraph, { icsBusyWindows: busyHold });

  const headlines: Record<DisruptionKind, string> = {
    flight_delay: `Flight Delay ${deltaLabel}: 3-Segment Downstream Ripple Detected`,
    weather_washout: 'Weather Washout Alert: Outdoor Slot Compromised',
    venue_closure: 'Venue Closure Alert: Immediate Replacement Staged',
    pace_slip: `Pace Slip (${deltaLabel}): Restorative Buffer Compressed`,
  };
  const headline = headlines[params.kind];
  const detail = `${rippleChain.map((r) => `${r.title} (${r.impact.replace('_', ' ')})`).join(' -> ')}. Two pre-solved Audibles staged.`;
  const bundleId = `audible-bundle-${params.tripId}-${params.kind}-${createdAt}`;

  const criticalAlertPill: OpportunityAlertPill & { criticalScheduleCollision: boolean } = {
    id: `alert-${bundleId}`, title: headline, detail, category: 'schedule_collision',
    expectedValue: 480, cliffUrgency: 1.0, focusFriction: 0.05,
    isCriticalCollision: true, criticalScheduleCollision: true, itemId: primarySeg?.itemId,
  };

  const cascadedContinuity: TripSegment[] = ordered.map((seg, idx) =>
    idx < safeIdx ? { ...seg } : {
      ...seg,
      checkIn: shiftIso(seg.checkIn, idx === safeIdx ? delayMinutes : Math.max(30, delayMinutes - 30), 12 + idx * 2),
      checkOut: shiftIso(seg.checkOut, idx === safeIdx ? delayMinutes : Math.max(30, delayMinutes - 30), 14 + idx * 2),
    },
  );
  const fareDeltaA = params.kind === 'flight_delay' ? 180 : params.kind === 'venue_closure' ? 45 : 0;
  const audibleA: PreSolvedAudible = {
    id: 'audible_a', trackKind: 'continuity',
    title: params.kind === 'flight_delay' ? 'Priority Carrier Rebook + Shifted Arrival Cascade' : 'Continuity Slot Shift & Buffer Protection',
    subtitle: `Preserves anchor bookings · shifts ${rippleChain.length} downstream windows`,
    rationale: 'Protects core lodging & dining anchors by absorbing the delay across downstream concierge holds.',
    fareDeltaUsd: fareDeltaA, irreversiblePoints: false, requiresTier3Gate: fareDeltaA > 0,
    affectedSegmentCount: rippleChain.length, cascadedSegments: cascadedContinuity,
    commsActions: ['Dispatch revised ETA to Resort Bell Desk & Private Driver', `Slide evening dining table hold ${fmtDelta(Math.max(30, delayMinutes - 45))}`],
    timeSavedOrRecoveredMin: Math.max(45, Math.round(delayMinutes * 0.65)),
  };

  const replacementItem = pickGoalAlignedReplacement(params.catalog, params.tripDna, primarySeg?.location ?? params.catalog[0]?.location ?? '', new Set(ordered.map((s) => s.itemId)), params.kind);
  const swapIdx = params.kind === 'flight_delay' && ordered.length > 1 ? ordered.length - 1 : safeIdx;
  const cascadedPivot: TripSegment[] = ordered.map((seg, idx) =>
    idx === swapIdx && replacementItem
      ? { ...seg, itemId: replacementItem.id, title: replacementItem.title, vertical: replacementItem.vertical, location: replacementItem.location, price: replacementItem.price, effectiveCost: replacementItem.effectiveCost, refundable: replacementItem.specs.refundable }
      : { ...seg },
  );
  const goalsLabel = params.tripDna.tripConstitution.goals.slice(0, 2).join(' & ') || 'Restorative';
  const audibleB: PreSolvedAudible = {
    id: 'audible_b', trackKind: 'goal_aligned_pivot',
    title: replacementItem ? `Goal-Aligned Pivot: ${replacementItem.title}` : 'Low-Friction Weather-Proof Sanctuary Pivot',
    subtitle: `Matches ${goalsLabel} constitution · $0 fare delta`,
    rationale: `Swaps stressed slot into high-rated (${replacementItem?.rating ?? 4.9}★) low-friction alternative aligned with ${goalsLabel}.`,
    fareDeltaUsd: 0, irreversiblePoints: false, requiresTier3Gate: false,
    affectedSegmentCount: Math.max(1, rippleChain.length - 1), cascadedSegments: cascadedPivot, replacementItem,
    commsActions: [`Confirm zero-fee swap into ${replacementItem?.title ?? 'indoor sanctuary slot'}`, 'Release conflicted reservation without penalty'],
    timeSavedOrRecoveredMin: Math.max(60, Math.round(delayMinutes * 0.8)),
  };

  return {
    id: bundleId, tripId: params.tripId, kind: params.kind, headline, detail, delayMinutes,
    crisisPolicy, criticalAlertPill, graphIssues: graphValidation.issues, rippleChain,
    audibleA, audibleB, autoStagedStatutoryClaim: detectStatutoryClaim(params.kind, delayMinutes, primarySeg), createdAt,
  };
}

export function audibleToVirtualMosaicItem(audible: PreSolvedAudible, fallbackBaseItem: MosaicItem): MosaicItem {
  const base = audible.replacementItem ?? fallbackBaseItem;
  return {
    ...base,
    id: `virtual-${audible.id}`,
    title: `${audible.id === 'audible_a' ? 'Audible A' : 'Audible B'} · ${audible.title}`,
    price: Math.max(0, base.price + audible.fareDeltaUsd),
    effectiveCost: Math.max(0, base.effectiveCost + audible.fareDeltaUsd),
    summary: `${audible.subtitle}. ${audible.rationale}`,
    perkBadges: [
      audible.trackKind === 'continuity' ? 'Continuity Track' : 'Goal-Aligned Pivot',
      `+${audible.timeSavedOrRecoveredMin}m recovered`,
      audible.requiresTier3Gate ? `+$${audible.fareDeltaUsd} Tier 3 Gate` : '$0 Fare Delta',
    ],
    specs: { ...base.specs, refundable: !audible.irreversiblePoints },
  };
}

export function executeAudibleCascade(params: {
  audible: PreSolvedAudible;
  tier3ApprovalToken?: string;
}): { applied: true; audibleId: 'audible_a' | 'audible_b'; updatedSegments: TripSegment[]; auditSummary: string } {
  const requiresGate = params.audible.fareDeltaUsd > 0 || params.audible.irreversiblePoints || params.audible.requiresTier3Gate;
  if (requiresGate && (!params.tier3ApprovalToken || !params.tier3ApprovalToken.startsWith('tier3_approved_'))) {
    throw new Error(
      `Tier 3 Human Approval Gate required before executing ${params.audible.id} (fareDeltaUsd=${params.audible.fareDeltaUsd}, irreversiblePoints=${params.audible.irreversiblePoints})`,
    );
  }
  return {
    applied: true,
    audibleId: params.audible.id,
    updatedSegments: params.audible.cascadedSegments.map((s) => ({ ...s })),
    auditSummary: `Executed ${params.audible.id} (${params.audible.title}) across ${params.audible.affectedSegmentCount} segments; comms staged: ${params.audible.commsActions.length}.`,
  };
}
