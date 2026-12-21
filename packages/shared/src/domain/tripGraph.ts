import type { ScenarioBranchRecord } from '../crdt/crdtTypes';
import type {
  BranchGraphComparison,
  IcsBusyWindow,
  TripGraphIssue,
  TripGraphSegmentInput,
  TripGraphValidationResult,
} from './domainTypes';

const FALLBACK_TZ_OFFSETS_MIN: Record<string, number> = {
  UTC: 0, 'Etc/UTC': 0, 'America/New_York': -240, 'America/Chicago': -300,
  'America/Denver': -360, 'America/Los_Angeles': -420, 'America/Phoenix': -420,
  'Pacific/Honolulu': -600, 'Europe/London': 60, 'Europe/Paris': 120,
  'Europe/Rome': 120, 'Europe/Zurich': 120, 'Asia/Tokyo': 540, 'Pacific/Tahiti': -600,
};

const IATA_COUNTRY: Record<string, string> = {
  JFK: 'US', EWR: 'US', LGA: 'US', ORD: 'US', MDW: 'US', LAX: 'US', SFO: 'US',
  HNL: 'US', OGG: 'US', DFW: 'US', ATL: 'US', MIA: 'US', DEN: 'US', SEA: 'US',
  PHX: 'US', LAS: 'US', SLC: 'US', BOS: 'US', IAD: 'US', DCA: 'US',
  NRT: 'JP', HND: 'JP', KIX: 'JP', LHR: 'GB', LGW: 'GB', STN: 'GB',
  CDG: 'FR', ORY: 'FR', FCO: 'IT', NAP: 'IT', MXP: 'IT', ZRH: 'CH', GVA: 'CH',
  YYZ: 'CA', YVR: 'CA', YUL: 'CA', PPT: 'PF', BOB: 'PF',
};

const COTERMINAL_PAIRS = new Set([
  'NRT::HND', 'HND::NRT', 'LHR::LGW', 'LGW::LHR',
  'JFK::EWR', 'EWR::JFK', 'ORD::MDW', 'MDW::ORD',
]);

const isFlight = (seg: TripGraphSegmentInput): boolean =>
  Boolean(seg.isFlight || seg.originIata || seg.destIata || seg.vertical === 'private_jet' || /flight|airline|charter/i.test(seg.title));

const isLodging = (seg: TripGraphSegmentInput): boolean =>
  !isFlight(seg) && (seg.vertical === 'resort' || seg.vertical === 'hotel' || seg.vertical === 'airbnb_cabin');

function parseIsoMs(iso?: string, fallbackDate?: string, hour = 12): number | null {
  const raw = iso ?? (fallbackDate ? `${fallbackDate.slice(0, 10)}T${String(hour).padStart(2, '0')}:00:00Z` : undefined);
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

export function getLocalDateAndMinutes(iso: string, ianaTimezone?: string): { date: string; minutesOfDay: number } {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return { date: iso.slice(0, 10), minutesOfDay: 720 };
  if (ianaTimezone) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: ianaTimezone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(new Date(ms));
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
      return {
        date: `${get('year')}-${get('month')}-${get('day')}`,
        minutesOfDay: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
      };
    } catch {
      const shifted = new Date(ms + (FALLBACK_TZ_OFFSETS_MIN[ianaTimezone] ?? 0) * 60_000);
      return { date: shifted.toISOString().slice(0, 10), minutesOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() };
    }
  }
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (m) return { date: m[1], minutesOfDay: Number(m[2]) * 60 + Number(m[3]) };
  const d = new Date(ms);
  return { date: d.toISOString().slice(0, 10), minutesOfDay: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

function addDays(dateStr: string, offsetDays: number): string {
  const base = Date.parse(`${dateStr.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(base) ? new Date(base + offsetDays * 86_400_000).toISOString().slice(0, 10) : dateStr.slice(0, 10);
}

function isIntlConnection(a: TripGraphSegmentInput, b: TripGraphSegmentInput): boolean {
  const countries = new Set<string>();
  for (const code of [a.originIata, a.destIata, b.originIata, b.destIata]) {
    const c = code ? IATA_COUNTRY[code.toUpperCase()] : undefined;
    if (c) countries.add(c);
  }
  if (countries.size > 1) return true;
  const cross = (x?: string, y?: string) => Boolean(x && y && x.split('/')[0] !== y.split('/')[0]);
  return cross(a.originTimezone, a.destTimezone) || cross(b.originTimezone, b.destTimezone);
}

export function validateTripGraph(
  segments: TripGraphSegmentInput[],
  options?: { icsBusyWindows?: IcsBusyWindow[]; homeTimezone?: string },
): TripGraphValidationResult {
  const issues: TripGraphIssue[] = [];
  let seq = 1;
  const push = (issue: Omit<TripGraphIssue, 'id'>) => issues.push({ id: `tg-issue-${seq++}`, ...issue });

  const ordered = [...segments].sort((a, b) =>
    (parseIsoMs(a.departIso, a.checkIn, a.checkInHour ?? 15) ?? a.pinnedAt) -
    (parseIsoMs(b.departIso, b.checkIn, b.checkInHour ?? 15) ?? b.pinnedAt),
  );
  const flights = ordered.filter(isFlight);
  const lodgings = ordered.filter(isLodging);

  for (let i = 0; i < flights.length - 1; i++) {
    const prev = flights[i];
    const next = flights[i + 1];
    const prevArrMs = parseIsoMs(prev.arriveIso, prev.checkOut);
    const nextDepMs = parseIsoMs(next.departIso, next.checkIn);
    if (prevArrMs === null || nextDepMs === null) continue;
    const layoverMin = Math.round((nextDepMs - prevArrMs) / 60_000);
    if (layoverMin > 1440) continue;

    const fromCode = prev.destIata?.toUpperCase() ?? '';
    const toCode = next.originIata?.toUpperCase() ?? '';
    const coterminal = Boolean(fromCode && toCode && COTERMINAL_PAIRS.has(`${fromCode}::${toCode}`));

    if (coterminal && layoverMin < 180) {
      push({
        kind: 'coterminal_transfer', severity: 'critical', segmentIds: [prev.id, next.id],
        title: `Co-terminal transfer ${fromCode} -> ${toCode} too tight (${layoverMin}m)`,
        detail: `Requires >= 180m ground transit & re-security between ${fromCode} and ${toCode}.`,
        suggestedFix: `Shift ${next.title} by >= ${180 - layoverMin}m or connect at same airport.`,
        gapMinutes: layoverMin,
      });
    } else if (!coterminal && (!fromCode || !toCode || fromCode === toCode)) {
      const intl = isIntlConnection(prev, next);
      const minMct = intl ? 90 : 45;
      if (layoverMin < minMct) {
        push({
          kind: 'mct_violation', severity: 'critical', segmentIds: [prev.id, next.id],
          title: `MCT violation (${layoverMin}m < ${minMct}m ${intl ? 'international' : 'domestic'})`,
          detail: `Connection ${prev.title} -> ${next.title} leaves only ${layoverMin}m (needs >= ${minMct}m).`,
          suggestedFix: `Select a later onward flight with >= ${minMct}m buffer.`,
          gapMinutes: layoverMin,
        });
      }
    }

    const splitPnr = Boolean(prev.pnrLocator && next.pnrLocator && prev.pnrLocator !== next.pnrLocator);
    if ((next.isSelfTransfer || splitPnr) && layoverMin < 150) {
      push({
        kind: 'self_transfer_baggage_risk', severity: layoverMin < 120 ? 'critical' : 'warning',
        segmentIds: [prev.id, next.id],
        title: `Self-transfer baggage/customs risk (${layoverMin}m)`,
        detail: `Unprotected self-transfer between ${prev.title} and ${next.title} needs >= 150m.`,
        suggestedFix: 'Increase layover to >= 150m or consolidate onto one PNR.',
        gapMinutes: layoverMin,
      });
    }
  }

  for (const flight of flights) {
    const departDate = flight.departIso
      ? getLocalDateAndMinutes(flight.departIso, flight.originTimezone).date
      : flight.checkIn.slice(0, 10);
    const arrLocal = flight.arriveIso
      ? getLocalDateAndMinutes(flight.arriveIso, flight.destTimezone)
      : { date: addDays(departDate, flight.arrivalDayOffset ?? 0), minutesOfDay: 600 };
    const offsetDate = flight.arrivalDayOffset && flight.arrivalDayOffset > 0
      ? addDays(departDate, flight.arrivalDayOffset)
      : arrLocal.date;
    const arrivalDate = offsetDate > arrLocal.date ? offsetDate : arrLocal.date;

    for (const stay of lodgings) {
      const checkInDate = stay.checkIn.slice(0, 10);
      const checkOutDate = stay.checkOut.slice(0, 10);
      if (arrivalDate > checkInDate && departDate <= checkInDate) {
        push({
          kind: 'dateline_arrival_mismatch', severity: 'critical', segmentIds: [flight.id, stay.id],
          title: `Overnight/dateline arrival (${arrivalDate}) misses ${stay.title} check-in (${checkInDate})`,
          detail: `${flight.title} lands locally on ${arrivalDate}, after ${stay.title} check-in (${checkInDate}).`,
          suggestedFix: `Shift ${stay.title} check-in to ${arrivalDate}.`,
        });
      }
      if (arrivalDate === checkInDate && flight.arriveIso) {
        const gapMin = (stay.checkInHour ?? 15) * 60 - arrLocal.minutesOfDay;
        if (gapMin > 180) {
          push({
            kind: 'luggage_checkin_gap', severity: gapMin > 240 ? 'warning' : 'info', segmentIds: [flight.id, stay.id],
            title: `${Math.round(gapMin / 6) / 10}h luggage gap before ${stay.title} check-in`,
            detail: `Arrival leaves ${gapMin}m before ${stay.checkInHour ?? 15}:00 check-in.`,
            suggestedFix: 'Request Elite early check-in or stage bell-desk luggage drop.', gapMinutes: gapMin,
          });
        }
      }
      if (departDate === checkOutDate && flight.departIso) {
        const depLocal = getLocalDateAndMinutes(flight.departIso, flight.originTimezone);
        const gapMin = depLocal.minutesOfDay - (stay.checkOutHour ?? 11) * 60;
        if (gapMin > 180) {
          push({
            kind: 'luggage_checkin_gap', severity: gapMin > 300 ? 'warning' : 'info', segmentIds: [stay.id, flight.id],
            title: `${Math.round(gapMin / 6) / 10}h post-checkout gap before ${flight.title}`,
            detail: `${stay.title} checkout (${stay.checkOutHour ?? 11}:00) leaves ${gapMin}m before departure.`,
            suggestedFix: 'Request 4pm Elite late checkout or store luggage.', gapMinutes: gapMin,
          });
        }
      }
    }
  }

  for (let i = 0; i < lodgings.length - 1; i++) {
    const curr = lodgings[i];
    const next = lodgings[i + 1];
    if (curr.checkOut.slice(0, 10) === next.checkIn.slice(0, 10)) {
      const gapMin = ((next.checkInHour ?? 15) - (curr.checkOutHour ?? 11)) * 60;
      if (gapMin > 180) {
        push({
          kind: 'luggage_checkin_gap', severity: 'info', segmentIds: [curr.id, next.id],
          title: `${Math.round(gapMin / 6) / 10}h split-stay luggage gap`,
          detail: `${curr.title} checkout to ${next.title} check-in leaves ${gapMin}m.`,
          suggestedFix: 'Request room continuity or bell-desk luggage transfer.', gapMinutes: gapMin,
        });
      }
    }
  }

  for (const busy of options?.icsBusyWindows ?? []) {
    const bStart = Date.parse(busy.startIso);
    const bEnd = Date.parse(busy.endIso);
    if (!Number.isFinite(bStart) || !Number.isFinite(bEnd) || bEnd <= bStart) continue;
    for (const seg of ordered) {
      const sStart = parseIsoMs(seg.departIso, seg.checkIn, seg.checkInHour ?? 15);
      const sEnd = parseIsoMs(seg.arriveIso, seg.checkOut, seg.checkOutHour ?? 11);
      if (sStart !== null && sEnd !== null && sStart < bEnd && bStart < sEnd) {
        const overlapMin = Math.round((Math.min(sEnd, bEnd) - Math.max(sStart, bStart)) / 60_000);
        push({
          kind: 'ics_busy_overlap', severity: isFlight(seg) ? 'critical' : 'warning', segmentIds: [seg.id],
          title: `Calendar conflict: "${busy.title}" overlaps ${seg.title}`,
          detail: `ICS busy window overlaps ${seg.title} by ${overlapMin}m.`,
          suggestedFix: 'Reschedule segment outside blocked calendar window.', gapMinutes: overlapMin,
        });
      }
    }
  }

  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const seg of ordered) {
    const s = parseIsoMs(seg.departIso, seg.checkIn, seg.checkInHour ?? 15);
    const e = parseIsoMs(seg.arriveIso, seg.checkOut, seg.checkOutHour ?? 11);
    if (s !== null && s < minMs) minMs = s;
    if (e !== null && e > maxMs) maxMs = e;
  }

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  return {
    valid: criticalCount === 0,
    issues, criticalCount, warningCount,
    infoCount: issues.length - criticalCount - warningCount,
    totalMinutesSpan: Number.isFinite(minMs) && Number.isFinite(maxMs) && maxMs > minMs ? Math.round((maxMs - minMs) / 60_000) : 0,
    checkedSegments: ordered.length,
  };
}

export function compareScenarioBranchGraphs(
  branchA: ScenarioBranchRecord,
  branchB: ScenarioBranchRecord,
  options?: { icsBusyWindows?: IcsBusyWindow[]; homeTimezone?: string },
): BranchGraphComparison {
  const valA = validateTripGraph(branchA.segments as TripGraphSegmentInput[], options);
  const valB = validateTripGraph(branchB.segments as TripGraphSegmentInput[], options);
  const costA = Math.round(branchA.segments.reduce((s, seg) => s + seg.effectiveCost, 0) * 100) / 100;
  const costB = Math.round(branchB.segments.reduce((s, seg) => s + seg.effectiveCost, 0) * 100) / 100;
  const costDeltaUsd = Math.round((costB - costA) * 100) / 100;

  let recommendedBranchId = branchA.branchId;
  let recommendationReason = `${branchA.name} and ${branchB.name} tie on safety and cost.`;
  if (valA.criticalCount !== valB.criticalCount) {
    const aWins = valA.criticalCount < valB.criticalCount;
    recommendedBranchId = aWins ? branchA.branchId : branchB.branchId;
    recommendationReason = `${aWins ? branchA.name : branchB.name} has fewer critical conflicts (${Math.min(valA.criticalCount, valB.criticalCount)} vs ${Math.max(valA.criticalCount, valB.criticalCount)}).`;
  } else if (valA.warningCount !== valB.warningCount) {
    const aWins = valA.warningCount < valB.warningCount;
    recommendedBranchId = aWins ? branchA.branchId : branchB.branchId;
    recommendationReason = `${aWins ? branchA.name : branchB.name} has fewer schedule warnings (${Math.min(valA.warningCount, valB.warningCount)} vs ${Math.max(valA.warningCount, valB.warningCount)}).`;
  } else if (costA !== costB) {
    const aWins = costA < costB;
    recommendedBranchId = aWins ? branchA.branchId : branchB.branchId;
    recommendationReason = `${aWins ? branchA.name : branchB.name} saves $${Math.abs(costDeltaUsd).toLocaleString()} in net effective cost.`;
  }

  return {
    branchAId: branchA.branchId, branchBId: branchB.branchId,
    branchAName: branchA.name, branchBName: branchB.name,
    branchAValidation: valA, branchBValidation: valB,
    branchANetCost: costA, branchBNetCost: costB, costDeltaUsd,
    recommendedBranchId, recommendationReason,
  };
}
