import type { CrdtActor } from '../crdt/crdtTypes';
import type { MultiDocTripRoom } from '../crdt/multiDocTripRoom';
import type { LodStage } from '../spatial/lod';
import {
  markFrontstageSafe, mintOpaquePaymentToken, toFrontstageSafeItem,
  unwrapBackstageOnly, wrapBackstageOnly,
  type AdvisorFinancials, type AttributionChip, type BackstageOnly, type CameraState,
  type FrontstageSafe, type MosaicItem, type OpaquePaymentToken, type TripSegment,
} from '../types';

export const CONSORTIUM_PROGRAMS = [
  'Virtuoso', 'Marriott STARS & Luminous', 'Four Seasons Preferred Partner',
  'Belmond Bellini', 'MVC Specialist Referral',
] as const;

export type ConsortiumProgram = (typeof CONSORTIUM_PROGRAMS)[number];
export type AdvisorSurface = 'advisor_backstage' | 'client_frontstage';

export interface TripRoomBranding {
  agencyName: string; advisorName: string; advisorEmail: string;
  logoInitials: string; accentHex: string; tagline: string;
}

export const DEFAULT_AGENCY_BRANDING: TripRoomBranding = {
  agencyName: 'Meridian Private Travel Atelier', advisorName: 'Elena Sterling, CTA',
  advisorEmail: 'elena@meridianatelier.travel', logoInitials: 'MP', accentHex: '#C59B4E',
  tagline: 'Bespoke Journeys · Virtuoso & STARS Preferred Partner',
};

export interface ClosingRoomBookmark {
  id: string; name: string; camera: CameraState; lodStage: LodStage;
  compareItemIds: string[]; spotlightItemIds: string[]; clientNote: string; createdAt: number;
}

export interface AgencyCommissionLineItem {
  segmentId: string; itemId: string; segmentTitle: string; consortiumProgram: string;
  checkIn: string; grossRateUsd: number; commissionPercent: number; expectedCommissionUsd: number;
  hostSplitPercent: 80 | 90; advisorNetUsd: number; hostFeeUsd: number; status: 'received' | 'expected';
}

export interface AgencyCommissionLedger {
  tripId: string; hostSplitPercent: 80 | 90; planningFeeUsd: number; grossTripValueUsd: number;
  totalExpectedCommissionUsd: number; totalReceivedCommissionUsd: number; pendingCommissionUsd: number;
  advisorNetTakeHomeUsd: number; hostAgencyFeeUsd: number; totalAdvisorRevenueUsd: number;
  depositDueUsd: number; finalPaymentDueUsd: number; depositScheduleLabel: string;
  finalPaymentScheduleLabel: string; lineItems: AgencyCommissionLineItem[]; generatedAt: number;
}

export interface AdvisorCardAuthRequest {
  authId: string; tripId: string; clientName: string; supplierName: string;
  amountUsd: number; last4Hint: string; opaquePaymentToken: OpaquePaymentToken;
  tier3ApprovalToken: string; pciIsolated: true; createdAt: number;
}

const RAW_PAN_RE = /(?:\d[ -]*){13,19}/;
const BACKSTAGE_TERM_RE = /\b(commission|margin|net\s*rate|markup|host\s*split|gds|supplier|wholesale)\b/i;
const MARGIN_TERM_RE = /\b(margin|net\s*rate|markup)\b/i;
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  return h >>> 0;
}

function resolveConsortium(item: MosaicItem): ConsortiumProgram {
  if (item.ring === 1 || item.aboundVilla) return 'MVC Specialist Referral';
  if (item.ring === 2 || item.bonvoyBridge) return 'Marriott STARS & Luminous';
  const hay = `${item.title} ${item.location} ${item.specs.style}`.toLowerCase();
  if (hay.includes('four seasons')) return 'Four Seasons Preferred Partner';
  if (/belmond|amalfi|venice|como/.test(hay)) return 'Belmond Bellini';
  if ((item.vertical === 'hotel' || item.vertical === 'resort') && stableHash(item.id) % 5 === 0) {
    return 'Four Seasons Preferred Partner';
  }
  return 'Virtuoso';
}

function perksForConsortium(program: ConsortiumProgram, item: MosaicItem): string[] {
  if (program === 'Marriott STARS & Luminous') return ['$100 STARS Credit', 'Complimentary Daily Breakfast', 'VIP Upgrade Priority', 'Late Check-Out'];
  if (program === 'Four Seasons Preferred Partner') return ['$100 Preferred Partner Credit', 'Complimentary Daily Breakfast', 'Top-Tier Upgrade Priority'];
  if (program === 'Belmond Bellini') return ['$200 Bellini Club Credit', 'Complimentary Daily Breakfast', 'VIP Welcome Amenity'];
  if (program === 'MVC Specialist Referral') return ['Dedicated Villa Specialist Desk', 'Priority High-Floor Request', 'Complimentary Resort Orientation'];
  const credit = item.vertical === 'cruise' || item.vertical === 'private_jet' ? '$250' : '$100';
  return [`${credit} Virtuoso Credit`, 'Complimentary Daily Breakfast', 'VIP Upgrade Priority'];
}

export function deriveAdvisorFinancialsForItem(
  item: MosaicItem,
  hostSplitPercent: 80 | 85 | 90 = 85,
): BackstageOnly<AdvisorFinancials> {
  const consortiumProgram = resolveConsortium(item);
  const hash = stableHash(item.id);
  const basePct =
    consortiumProgram === 'MVC Specialist Referral' ? 10
    : consortiumProgram === 'Marriott STARS & Luminous' ? 12
    : consortiumProgram === 'Belmond Bellini' ? 14
    : consortiumProgram === 'Four Seasons Preferred Partner' ? 12 + (hash % 3)
    : item.vertical === 'cruise' || item.vertical === 'private_jet' ? 14 + (hash % 3)
    : 10 + (hash % 5);
  const commissionPercent = Math.min(16, Math.max(10, basePct));
  const grossClientRate = Math.max(100, Math.round(item.price));
  const netRate = Math.round(grossClientRate * (1 - commissionPercent / 100));
  const agencyMarkup = item.vertical === 'private_jet' ? Math.round(grossClientRate * 0.04) : item.vertical === 'cruise' ? 150 : 75;
  const gdsBookingClass =
    item.vertical === 'private_jet' ? 'JET-F1'
    : consortiumProgram === 'Marriott STARS & Luminous' ? 'STARS-S1'
    : consortiumProgram === 'Four Seasons Preferred Partner' ? 'FSPP-P1'
    : consortiumProgram === 'Belmond Bellini' ? 'BELL-C1'
    : consortiumProgram === 'MVC Specialist Referral' ? 'MVC-REF'
    : 'VIR-J1';

  return wrapBackstageOnly<AdvisorFinancials>({
    commissionPercent, grossClientRate, netRate, agencyMarkup, hostSplitPercent,
    gdsBookingClass, consortiumProgram,
    clientConsortiumPerks: perksForConsortium(consortiumProgram, item),
    internalSupplierNotes: `${consortiumProgram} preferred desk; confirm VIP amenity code 48h prior. Commissionable ${commissionPercent}% on base rate.`,
  });
}

export function syncCatalogFinancialsToBackstageDoc(
  room: MultiDocTripRoom,
  actor: CrdtActor,
  items: readonly MosaicItem[],
  hostSplitPercent: 80 | 85 | 90 = 85,
): number {
  let written = 0;
  for (const item of items) {
    room.setBackstageFinancials(actor, item.id, deriveAdvisorFinancialsForItem(item, hostSplitPercent));
    written += 1;
  }
  return written;
}

export function readItemBackstageFinancials(
  room: MultiDocTripRoom | null,
  actor: CrdtActor,
  item: MosaicItem,
  targetSurface: AdvisorSurface,
): AdvisorFinancials | null {
  if (targetSurface !== 'advisor_backstage' || actor.archetype !== 'travel_agent' || actor.role !== 'Organizer') {
    return null;
  }
  const boxed = room?.getBackstageFinancials(actor, item.id) ?? item.advisorBackstage ?? deriveAdvisorFinancialsForItem(item);
  return unwrapBackstageOnly(boxed, 'advisor_backstage');
}

export function sanitizeItemForSurface(item: MosaicItem, targetSurface: 'client_frontstage'): FrontstageSafe<Omit<MosaicItem, 'advisorBackstage'>>;
export function sanitizeItemForSurface(item: MosaicItem, targetSurface: 'advisor_backstage'): MosaicItem;
export function sanitizeItemForSurface(item: MosaicItem, targetSurface: AdvisorSurface): FrontstageSafe<Omit<MosaicItem, 'advisorBackstage'>> | MosaicItem;
export function sanitizeItemForSurface(item: MosaicItem, targetSurface: AdvisorSurface) {
  return targetSurface === 'client_frontstage' ? toFrontstageSafeItem(item) : item;
}

export function sanitizeAttributionChipsForFrontstage(chips: readonly AttributionChip[]): FrontstageSafe<AttributionChip[]> {
  return markFrontstageSafe(
    chips.map((chip) => ({
      key: chip.key,
      label: BACKSTAGE_TERM_RE.test(chip.label) ? (MARGIN_TERM_RE.test(chip.label) ? 'Net Client Value' : 'Consortium Perks') : chip.label,
      dimension: chip.dimension,
      weightShare: chip.weightShare,
    })),
  );
}

export function computeAgencyCommissionLedger(params: {
  tripId: string;
  segments: readonly TripSegment[];
  financialsByItemId: Record<string, AdvisorFinancials>;
  hostSplitPercent: 80 | 90;
  planningFeeUsd: number;
  receivedSegmentIds?: readonly string[];
}): AgencyCommissionLedger {
  const receivedSet = new Set(params.receivedSegmentIds ?? []);
  const lineItems: AgencyCommissionLineItem[] = params.segments.map((seg) => {
    const fin = params.financialsByItemId[seg.itemId];
    const grossRateUsd = round2(seg.price > 0 ? seg.price : (fin?.grossClientRate ?? 0));
    const commissionPercent = fin?.commissionPercent ?? 10;
    const expectedCommissionUsd = round2(grossRateUsd * (commissionPercent / 100));
    const advisorNetUsd = round2(expectedCommissionUsd * (params.hostSplitPercent / 100));
    return {
      segmentId: seg.id, itemId: seg.itemId, segmentTitle: seg.title,
      consortiumProgram: fin?.consortiumProgram ?? 'Virtuoso', checkIn: seg.checkIn.slice(0, 10),
      grossRateUsd, commissionPercent, expectedCommissionUsd, hostSplitPercent: params.hostSplitPercent,
      advisorNetUsd, hostFeeUsd: round2(expectedCommissionUsd - advisorNetUsd),
      status: receivedSet.has(seg.id) ? 'received' : 'expected',
    };
  });
  const grossTripValueUsd = round2(lineItems.reduce((s, li) => s + li.grossRateUsd, 0));
  const totalExpectedCommissionUsd = round2(lineItems.reduce((s, li) => s + li.expectedCommissionUsd, 0));
  const totalReceivedCommissionUsd = round2(lineItems.filter((li) => li.status === 'received').reduce((s, li) => s + li.expectedCommissionUsd, 0));
  const advisorNetTakeHomeUsd = round2(lineItems.reduce((s, li) => s + li.advisorNetUsd, 0));
  const hostAgencyFeeUsd = round2(lineItems.reduce((s, li) => s + li.hostFeeUsd, 0));
  const depositDueUsd = round2(grossTripValueUsd * 0.25);

  return {
    tripId: params.tripId, hostSplitPercent: params.hostSplitPercent, planningFeeUsd: round2(params.planningFeeUsd),
    grossTripValueUsd, totalExpectedCommissionUsd, totalReceivedCommissionUsd,
    pendingCommissionUsd: round2(totalExpectedCommissionUsd - totalReceivedCommissionUsd),
    advisorNetTakeHomeUsd, hostAgencyFeeUsd, totalAdvisorRevenueUsd: round2(advisorNetTakeHomeUsd + params.planningFeeUsd),
    depositDueUsd, finalPaymentDueUsd: round2(grossTripValueUsd - depositDueUsd),
    depositScheduleLabel: '25% Initial Deposit Due Upon Confirmation',
    finalPaymentScheduleLabel: '75% Final Balance Due 60 Days Prior to Departure',
    lineItems, generatedAt: Date.now(),
  };
}

export function mintAdvisorCardAuthRequest(params: {
  tripId: string;
  clientName: string;
  amountUsd: number;
  supplierName: string;
  last4Hint: string;
  tier3ApprovalToken?: string;
}): AdvisorCardAuthRequest {
  if (!params.tier3ApprovalToken?.startsWith('tier3_approved_')) {
    throw new Error('Tier 3 approval token (tier3_approved_*) is required before minting card auth');
  }
  const trimmedLast4 = params.last4Hint.trim();
  if (RAW_PAN_RE.test(trimmedLast4) || !/^\d{4}$/.test(trimmedLast4)) {
    throw new Error('PCI violation: last4Hint must contain exactly 4 digits and never a raw PAN');
  }
  if (!Number.isFinite(params.amountUsd) || params.amountUsd <= 0) {
    throw new Error('Card authorization amountUsd must be a positive finite number');
  }
  const hashHex = stableHash(`${params.tripId}:${params.supplierName}:${params.amountUsd}:${trimmedLast4}`).toString(16);
  const ts36 = Date.now().toString(36);
  return {
    authId: `auth-${hashHex}-${ts36}`, tripId: params.tripId, clientName: params.clientName,
    supplierName: params.supplierName, amountUsd: round2(params.amountUsd), last4Hint: trimmedLast4,
    opaquePaymentToken: mintOpaquePaymentToken(`tok_oasis_auth_${hashHex}_${ts36}`),
    tier3ApprovalToken: params.tier3ApprovalToken, pciIsolated: true, createdAt: Date.now(),
  };
}

const csvCell = (val: string | number): string => {
  const s = String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportLedgerQuickBooksCsv(ledger: AgencyCommissionLedger): string {
  const header = 'Date,TripId,Segment,Consortium,GrossRate,CommissionPct,ExpectedCommission,HostSplitPct,AdvisorNet,HostFee,Status';
  const rows = ledger.lineItems.map((li) =>
    [li.checkIn, ledger.tripId, li.segmentTitle, li.consortiumProgram, li.grossRateUsd.toFixed(2),
      li.commissionPercent, li.expectedCommissionUsd.toFixed(2), li.hostSplitPercent,
      li.advisorNetUsd.toFixed(2), li.hostFeeUsd.toFixed(2), li.status].map(csvCell).join(','),
  );
  return [header, ...rows].join('\n');
}

export function exportLedgerXeroJson(ledger: AgencyCommissionLedger): string {
  const lineItems = ledger.lineItems.map((li) => ({
    Description: `${li.segmentTitle} (${li.consortiumProgram} · ${li.commissionPercent}% comm, ${li.hostSplitPercent}/${100 - li.hostSplitPercent} split)`,
    Quantity: 1, UnitAmount: li.advisorNetUsd, AccountCode: '4010', TaxType: 'NONE',
    Tracking: [{ Name: 'TripId', Option: ledger.tripId }],
  }));
  if (ledger.planningFeeUsd > 0) {
    lineItems.push({
      Description: `Advisor Planning & Concierge Retainer (${ledger.tripId})`,
      Quantity: 1, UnitAmount: ledger.planningFeeUsd, AccountCode: '4020', TaxType: 'NONE',
      Tracking: [{ Name: 'TripId', Option: ledger.tripId }],
    });
  }
  return JSON.stringify({
    Type: 'ACCREC', Reference: ledger.tripId, CurrencyCode: 'USD', Status: 'AUTHORISED',
    LineAmountTypes: 'Exclusive', Date: new Date(ledger.generatedAt).toISOString().slice(0, 10),
    LineItems: lineItems,
    Summary: {
      grossTripValueUsd: ledger.grossTripValueUsd, totalExpectedCommissionUsd: ledger.totalExpectedCommissionUsd,
      totalReceivedCommissionUsd: ledger.totalReceivedCommissionUsd, advisorNetTakeHomeUsd: ledger.advisorNetTakeHomeUsd,
      hostAgencyFeeUsd: ledger.hostAgencyFeeUsd, planningFeeUsd: ledger.planningFeeUsd,
      totalAdvisorRevenueUsd: ledger.totalAdvisorRevenueUsd, depositDueUsd: ledger.depositDueUsd, finalPaymentDueUsd: ledger.finalPaymentDueUsd,
    },
  }, null, 2);
}
