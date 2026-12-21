import { runZeroToolExtractionSandbox, sanitizeUntrustedPayload } from '../governance/untrustedSandbox';
import type { InventoryRing, TripSegment, Vertical } from '../types';

export interface DecodedPnrAirLeg {
  lineNumber: number; carrier: string; flightNumber: string; bookingClass: string;
  date: string; originIata: string; destIata: string; status: string; partySize: number;
  departTime: string; arriveTime: string; arrivalDayOffset: number; rawLine: string;
}

export interface DecodedPnrHotelLeg {
  chainCode: string; status: string; cityIata: string; checkIn: string; checkOut: string;
  nights: number; propertyName: string; nightlyRateUsd: number; currency: string; rawLine: string;
}

export interface DecodedPnrTourLeg {
  vendorCode: string; status: string; cityIata: string; date: string;
  title: string; priceUsd: number; rawLine: string;
}

export interface DecodedGdsPnrResult {
  tripId: string; recordLocator: string | null; gdsSystem: 'sabre' | 'amadeus' | 'travelport' | 'unknown';
  passengers: string[]; airLegs: DecodedPnrAirLeg[]; hotelLegs: DecodedPnrHotelLeg[];
  tourLegs: DecodedPnrTourLeg[]; segments: TripSegment[];
  injectionDetected: boolean; sandboxConflictSummary: string | null; warnings: string[];
}

const MONTHS: Record<string, string> = {
  JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
  JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
};

const PASSENGER_RE = /(?:^|\s)\d+(?:\.\d+)?\s*([A-Z][A-Z'-]{1,24})\/([A-Z][A-Z'\s-]{1,30}?)(?=\s+\d+\.\d|\s+\(|\s*$)/g;
const AIR_LINE_RE = /^(?:(\d+)[.)]?\s+)?([A-Z0-9]{2})\s?(\d{1,4})\s+([A-Z])\s+(\d{1,2}[A-Z]{3})\s+(?:\d\s+)?([A-Z]{3})\s?([A-Z]{3})\s+([A-Z]{2})(\d+)\s+(\d{2}:?\d{2})\s+(\d{2}:?\d{2})([+-]\d)?\b/i;
const HOTEL_LINE_RE = /^(?:\d+[.)]?\s+)?(?:HHL|HTL)\s+([A-Z0-9]{2})\s+([A-Z]{2}\d*)\s+([A-Z]{3})\s+(\d{1,2}[A-Z]{3})(?:-(\d{1,2}[A-Z]{3}))?\s+(?:(\d+)\s*N(?:T|TS)?\s+)?(.+?)(?:\s+\/(?:RATE|RT)-?(\d+(?:\.\d+)?)\s*([A-Z]{3})?|$)/i;
const TOUR_LINE_RE = /^(?:\d+[.)]?\s+)?(?:TUR|TOU|ACT|SVC)\s+([A-Z0-9]{2})\s+([A-Z]{2}\d*)\s+([A-Z]{3})\s+(\d{1,2}[A-Z]{3})\s+(.+?)(?:\s+\/(?:RATE|RT|PRICE)-?(\d+(?:\.\d+)?)\s*([A-Z]{3})?|$)/i;

const formatTime = (raw: string): string => {
  const d = raw.replace(':', '');
  return `${d.slice(0, 2)}:${d.slice(2, 4)}`;
};

function gdsDateToIso(ddMmm: string, offsetDays = 0, year = 2026): string {
  const m = ddMmm.toUpperCase().match(/^(\d{1,2})([A-Z]{3})$/);
  if (!m) return `${year}-06-01`;
  const iso = `${year}-${MONTHS[m[2]] ?? '06'}-${m[1].padStart(2, '0')}`;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(ms) ? new Date(ms + offsetDays * 86_400_000).toISOString().slice(0, 10) : iso;
}

function estimateAirRate(cls: string): number {
  const c = cls.toUpperCase();
  return c === 'F' || c === 'A' ? 4200 : c === 'J' || c === 'C' || c === 'D' ? 2650 : c === 'W' || c === 'P' ? 1180 : 620;
}

function detectGdsSystem(text: string): DecodedGdsPnrResult['gdsSystem'] {
  if (/\bRP\/[A-Z0-9]{6,}\b|\bFXP\b|\bRM\s/i.test(text)) return 'amadeus';
  if (/\b1\.1[A-Z]+\/[A-Z]+|\b5H-|\bRLOC\//i.test(text)) return 'sabre';
  if (/\bT\.T\*|\bNP\./i.test(text)) return 'travelport';
  return 'unknown';
}

function extractRecordLocator(lines: readonly string[]): string | null {
  for (const line of lines) {
    const m = line.match(/\b(?:RLOC|PNR|LOCATOR|RECORD)[/:\s#-]+([A-Z0-9]{6})\b/i);
    if (m) return m[1].toUpperCase();
  }
  for (const line of lines.slice(0, 3)) {
    const isSeg = AIR_LINE_RE.test(line) || HOTEL_LINE_RE.test(line) || PASSENGER_RE.test(line);
    PASSENGER_RE.lastIndex = 0;
    if (isSeg) continue;
    const m = line.match(/(?:^|\s)\*?([A-Z0-9]{6})(?:\s|$)/);
    if (m && /[A-Z]/.test(m[1])) return m[1].toUpperCase();
  }
  return null;
}

function inferHotelVerticalAndRing(chain: string, prop: string): { vertical: Vertical; ring: InventoryRing } {
  const hay = `${chain} ${prop}`.toLowerCase();
  if (/\bmvc\b|vacation club|ko olina|ocean club|villa/.test(hay)) return { vertical: 'resort', ring: 1 };
  if (chain.toUpperCase() === 'MC' || /marriott|ritz|st\.?\s*regis|westin|bonvoy/.test(hay)) {
    return { vertical: /resort/.test(hay) ? 'resort' : 'hotel', ring: 2 };
  }
  return { vertical: /resort/.test(hay) ? 'resort' : 'hotel', ring: 3 };
}

/**
 * Decodes Sabre / Amadeus / Travelport GDS PNR text via the Zero-Tool Tier X Sandbox,
 * stripping untrusted remark injections and compiling typed `TripSegment[]` for `TripDock`.
 */
export function decodeGdsPnrText(rawPnr: string, tripId: string): DecodedGdsPnrResult {
  const sandbox = runZeroToolExtractionSandbox({ sourceKind: 'gds_pnr', rawText: rawPnr });
  const { cleaned } = sanitizeUntrustedPayload(rawPnr);
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const passengers: string[] = [];
  const seenPax = new Set<string>();
  const airLegs: DecodedPnrAirLeg[] = [];
  const hotelLegs: DecodedPnrHotelLeg[] = [];
  const tourLegs: DecodedPnrTourLeg[] = [];
  const warnings = sandbox.injectionDetected ? [sandbox.conflictSummary ?? 'Untrusted prompt-injection stripped from GDS remarks.'] : [];

  for (const line of lines) {
    const airM = line.match(AIR_LINE_RE);
    if (airM) {
      const [, num, carrier, flightNumber, cls, dateStr, orig, dest, st, pax, dep, arr, off] = airM;
      airLegs.push({
        lineNumber: num ? Number(num) : airLegs.length + 1, carrier: carrier.toUpperCase(), flightNumber,
        bookingClass: cls.toUpperCase(), date: dateStr.toUpperCase(), originIata: orig.toUpperCase(),
        destIata: dest.toUpperCase(), status: `${st.toUpperCase()}${pax}`, partySize: Math.max(1, Number(pax)),
        departTime: formatTime(dep), arriveTime: formatTime(arr), arrivalDayOffset: off ? Number(off) : 0, rawLine: line,
      });
      continue;
    }
    const htlM = line.match(HOTEL_LINE_RE);
    if (htlM) {
      const [, chain, status, city, inRaw, outRaw, nStr, propRaw, rateStr, curr] = htlM;
      const nights = nStr ? Math.max(1, Number(nStr)) : 1;
      hotelLegs.push({
        chainCode: chain.toUpperCase(), status: status.toUpperCase(), cityIata: city.toUpperCase(),
        checkIn: gdsDateToIso(inRaw), checkOut: outRaw ? gdsDateToIso(outRaw) : gdsDateToIso(inRaw, nights), nights,
        propertyName: propRaw.replace(/\s+\/[A-Z0-9-]+.*$/i, '').trim(),
        nightlyRateUsd: rateStr ? Number(rateStr) : 450, currency: (curr ?? 'USD').toUpperCase(), rawLine: line,
      });
      continue;
    }
    const turM = line.match(TOUR_LINE_RE);
    if (turM) {
      const [, vendor, status, city, dateRaw, titleRaw, priceStr] = turM;
      tourLegs.push({
        vendorCode: vendor.toUpperCase(), status: status.toUpperCase(), cityIata: city.toUpperCase(),
        date: gdsDateToIso(dateRaw), title: titleRaw.replace(/\s+\/[A-Z0-9-]+.*$/i, '').trim(),
        priceUsd: priceStr ? Number(priceStr) : 320, rawLine: line,
      });
      continue;
    }
    PASSENGER_RE.lastIndex = 0;
    let pm: RegExpExecArray | null;
    while ((pm = PASSENGER_RE.exec(line)) !== null) {
      const first = pm[2].replace(/\b(MR|MRS|MS|MISS|DR|CHD|INF)\b/gi, '').trim().toUpperCase();
      const fullName = `${first} ${pm[1].trim().toUpperCase()}`.trim();
      if (first && !seenPax.has(fullName)) { seenPax.add(fullName); passengers.push(fullName); }
    }
  }

  const recordLocator = extractRecordLocator(lines);
  const baseTs = Date.now();
  const defaultGuests = Math.max(1, passengers.length);
  const segments: TripSegment[] = [
    ...airLegs.map((leg, idx): TripSegment => {
      const fare = estimateAirRate(leg.bookingClass);
      return {
        id: `pnr-air-${recordLocator ?? 'LOC'}-${idx + 1}`, tripId,
        itemId: `gds-air-${leg.carrier.toLowerCase()}${leg.flightNumber}-${leg.originIata.toLowerCase()}${leg.destIata.toLowerCase()}`,
        title: `Flight ${leg.carrier} ${leg.flightNumber} · ${leg.originIata} → ${leg.destIata} (${leg.bookingClass})`,
        vertical: 'private_jet', ring: 3, location: `${leg.originIata} → ${leg.destIata}`,
        checkIn: `${gdsDateToIso(leg.date)}T${leg.departTime}:00Z`,
        checkOut: `${gdsDateToIso(leg.date, leg.arrivalDayOffset)}T${leg.arriveTime}:00Z`,
        guests: Math.max(defaultGuests, leg.partySize), price: fare, effectiveCost: fare,
        selectedTierName: `Class ${leg.bookingClass} · ${leg.status}`,
        refundable: leg.bookingClass === 'F' || leg.bookingClass === 'J' || leg.bookingClass === 'Y',
        pinnedAt: baseTs + idx * 1000,
      };
    }),
    ...hotelLegs.map((leg, idx): TripSegment => {
      const { vertical, ring } = inferHotelVerticalAndRing(leg.chainCode, leg.propertyName);
      const total = Math.round(leg.nightlyRateUsd * leg.nights);
      return {
        id: `pnr-htl-${recordLocator ?? 'LOC'}-${idx + 1}`, tripId,
        itemId: `gds-htl-${leg.chainCode.toLowerCase()}-${leg.cityIata.toLowerCase()}-${idx + 1}`,
        title: leg.propertyName, vertical, ring, location: leg.cityIata, checkIn: leg.checkIn, checkOut: leg.checkOut,
        guests: defaultGuests, price: total, effectiveCost: total,
        selectedTierName: `${leg.nights}NT · ${leg.status} · $${leg.nightlyRateUsd}/nt`, refundable: true,
        pinnedAt: baseTs + (airLegs.length + idx) * 1000,
      };
    }),
    ...tourLegs.map((leg, idx): TripSegment => ({
      id: `pnr-tur-${recordLocator ?? 'LOC'}-${idx + 1}`, tripId,
      itemId: `gds-tur-${leg.vendorCode.toLowerCase()}-${leg.cityIata.toLowerCase()}-${idx + 1}`,
      title: leg.title, vertical: 'experience', ring: 3, location: leg.cityIata, checkIn: leg.date, checkOut: leg.date,
      guests: defaultGuests, price: leg.priceUsd, effectiveCost: leg.priceUsd,
      selectedTierName: `${leg.vendorCode} · ${leg.status}`, refundable: true,
      pinnedAt: baseTs + (airLegs.length + hotelLegs.length + idx) * 1000,
    })),
  ];

  return {
    tripId, recordLocator, gdsSystem: detectGdsSystem(cleaned), passengers,
    airLegs, hotelLegs, tourLegs, segments,
    injectionDetected: sandbox.injectionDetected, sandboxConflictSummary: sandbox.conflictSummary ?? null, warnings,
  };
}
