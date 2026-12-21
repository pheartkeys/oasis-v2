import type { AgentExecutionMode } from '../mcp/mcpTypes';
import type { SubTriggerId, TripDnaV2, TripSegment } from '../types';

export const TWO_PARTY_CONSENT_JURISDICTIONS: ReadonlySet<string> = new Set([
  'CA', 'FL', 'IL', 'MA', 'MD', 'MT', 'NH', 'PA', 'WA',
  'CT', 'DE', 'MI', 'NV', 'OR', 'EU', 'UK', 'JP', 'CH',
]);

export interface TelecomConsentPreamble {
  automatedCallerDisclosure: string; recordingConsentClause: string | null;
  fullOpeningScript: string; twoPartyConsentRequired: boolean;
}
export type CommChannel = 'voice' | 'sms_whatsapp' | 'email';
export type CommAutonomyTier = 1 | 2 | 3;
export type CommEntryStatus =
  | 'queued' | 'consent_preamble' | 'hold_queue_waiting' | 'human_agent_connected'
  | 'warm_transfer_active' | 'staged_tier2_1tap' | 'blocked_tier3_gate' | 'sent' | 'completed';
export interface MultilingualAllergyCard { allergens: string[]; languages: Record<'EN' | 'JA' | 'IT' | 'FR' | 'ES', string>; }
export interface OutboundCommEntry {
  id: string; tripId: string; segmentId?: string; channel: CommChannel; autonomyTier: CommAutonomyTier;
  category: string; recipientName: string; subject: string; body: string; consentPreamble?: TelecomConsentPreamble;
  status: CommEntryStatus; financialCommitmentUsd?: number; irreversiblePointAction?: boolean;
  cancelsPnr?: boolean; containsRawPii?: boolean; subTriggerSource?: SubTriggerId;
  multilingualCard?: MultilingualAllergyCard; holdDurationSec?: number; alertMessage?: string;
  createdAt: number; updatedAt: number;
}
export type OutboundCommInput = Omit<OutboundCommEntry, 'id' | 'status' | 'createdAt' | 'updatedAt'> & { id?: string; isHoldQueue?: boolean; };

export function buildTelecomConsentPreamble(params: {
  callerJurisdiction: string;
  calleeJurisdiction: string;
  travelerName: string;
  vendorName: string;
  recordingEnabled?: boolean;
}): TelecomConsentPreamble {
  const callerJur = params.callerJurisdiction.trim().toUpperCase();
  const calleeJur = params.calleeJurisdiction.trim().toUpperCase();
  const twoPartyConsentRequired = TWO_PARTY_CONSENT_JURISDICTIONS.has(callerJur) || TWO_PARTY_CONSENT_JURISDICTIONS.has(calleeJur);
  const automatedCallerDisclosure = `Hello ${params.vendorName}, this is @concierge, an automated AI travel assistant calling on behalf of ${params.travelerName}.`;
  const recordingConsentClause =
    twoPartyConsentRequired && params.recordingEnabled !== false
      ? 'Before we continue, this call may be recorded or transcribed for itinerary accuracy — do I have your consent to record?'
      : null;
  const fullOpeningScript = recordingConsentClause ? `${automatedCallerDisclosure} ${recordingConsentClause}` : automatedCallerDisclosure;
  return { automatedCallerDisclosure, recordingConsentClause, fullOpeningScript, twoPartyConsentRequired };
}

export function buildMvcRoomContinuityEmail(params: {
  tripId: string;
  resortName: string;
  travelerName: string;
  sunThuConfirmation: string;
  friSatCashConfirmation: string;
  checkIn: string;
  checkOut: string;
  villaLayout: string;
}): OutboundCommInput {
  return {
    tripId: params.tripId, channel: 'email', autonomyTier: 2, category: 'mvc_room_continuity',
    recipientName: `${params.resortName} Pre-Arrival Desk`,
    subject: `Room-Continuity Link Request (${params.villaLayout}) — ${params.travelerName} (${params.checkIn} to ${params.checkOut})`,
    body: `Dear ${params.resortName} Pre-Arrival Team,\n\nPlease link ${params.travelerName}'s back-to-back ${params.villaLayout} reservations ${params.sunThuConfirmation} (Sun–Thu points) and ${params.friSatCashConfirmation} (Fri–Sat cash/hybrid) for ${params.checkIn} to ${params.checkOut} to preserve zero room moves.\n\n— @concierge`,
  };
}

export function buildSevereAllergyChefBrief(params: {
  tripId: string;
  venueName: string;
  travelerName: string;
  allergens: string[];
  segmentId?: string;
}): OutboundCommInput {
  const clean = params.allergens.map((a) => a.trim()).filter(Boolean);
  const allergens = clean.length > 0 ? clean : ['peanuts', 'tree nuts', 'shellfish'];
  const list = allergens.join(', ');
  const multilingualCard: MultilingualAllergyCard = {
    allergens,
    languages: {
      EN: `SEVERE ALLERGY (${list}): Life-threatening anaphylaxis risk. Use dedicated clean utensils and zero cross-contact.`,
      JA: `重度の食物アレルギー（${list}）：アナフィラキシーの危険があります。専用調理器具を使用し、交差接触を完全に避けてください。`,
      IT: `ALLERGIA GRAVE (${list}): Rischio di anafilassi. Preparare con utensili dedicati senza contaminazione crociata.`,
      FR: `ALLERGIE SÉVÈRE (${list}) : Risque d'anaphylaxie. Utiliser des ustensiles dédiés sans contamination croisée.`,
      ES: `ALERGIA GRAVE (${list}): Riesgo de anafilaxia. Preparar con utensilios limpios dedicados y cero contaminación cruzada.`,
    },
  };
  return {
    tripId: params.tripId, segmentId: params.segmentId, channel: 'email', autonomyTier: 2,
    category: 'severe_allergy_chef_brief', recipientName: `${params.venueName} Executive Chef & Maître d'`,
    subject: `Advance Severe Food Allergy Chef Brief (${list}) — ${params.travelerName}`,
    body: `Hello ${params.venueName} Culinary Team,\n\nAhead of ${params.travelerName}'s visit, please confirm dedicated prep surfaces and safe menu handling for severe allergies (${list}). A 5-language offline kitchen card is included.\n\n— @concierge`,
    subTriggerSource: 'severe_food_allergy',
    multilingualCard,
  };
}

export function buildStatutoryDelayClaimDraft(params: {
  tripId: string;
  carrier: string;
  flightNumber: string;
  delayMinutes: number;
  regime: 'EU261' | 'UK261' | 'US_DOT';
  passengerName: string;
  pnrLocator?: string;
}): OutboundCommInput {
  const hours = Math.round((params.delayMinutes / 60) * 10) / 10;
  const clause =
    params.regime === 'EU261'
      ? 'under EU Regulation (EC) No 261/2004 (up to EUR 600 statutory compensation + duty-of-care reimbursement)'
      : params.regime === 'UK261'
        ? 'under UK261 Air Passenger Rights (up to GBP 520 statutory compensation + duty-of-care reimbursement)'
        : 'under US DOT 14 CFR Parts 259/260 (automatic cash refund & controllable-delay meal/lodging reimbursement)';
  const pnr = params.pnrLocator ? ` (PNR: ${params.pnrLocator})` : '';
  return {
    tripId: params.tripId, channel: 'email', autonomyTier: 2, category: 'statutory_delay_claim',
    recipientName: `${params.carrier} Passenger Relations`,
    subject: `${params.regime} Statutory Delay Claim — ${params.carrier} ${params.flightNumber} (${hours}h delay)`,
    body: `To ${params.carrier} Customer Relations,\n\nOn behalf of ${params.passengerName}${pnr}, we submit a formal statutory claim ${clause} for flight ${params.flightNumber}, delayed ${params.delayMinutes} minutes (${hours}h).\n\nPrepared via @concierge (requires traveler 1-tap approval).`,
  };
}

/**
 * Granular sub-trigger outbound comms generator with ZERO false positives:
 * inspects ONLY explicit `tripDna.subTriggers` (`infant_car_seat_or_nap` and
 * `oversized_sports_gear` NEVER trigger wheelchair Wh, roll-in shower, allergy, or cabin-pet checks).
 */
export function buildSubTriggerCommsQueue(
  tripDna: TripDnaV2,
  segments: readonly TripSegment[],
  tripId: string,
): OutboundCommInput[] {
  const triggers = new Set<SubTriggerId>(tripDna.subTriggers);
  const primary = segments.find((s) => s.vertical === 'resort' || s.vertical === 'hotel' || s.vertical === 'airbnb_cabin') ?? segments[0];
  const venueName = primary?.title ?? 'Primary Property';
  const queue: OutboundCommInput[] = [];
  const defaultPreamble = () =>
    buildTelecomConsentPreamble({ callerJurisdiction: 'CA', calleeJurisdiction: 'US', travelerName: 'Traveler Party', vendorName: venueName });

  if (triggers.has('powered_mobility_aid')) {
    queue.push({
      tripId, segmentId: primary?.id, channel: 'voice', autonomyTier: 1,
      category: 'wheelchair_wh_and_step_free_check', recipientName: `${venueName} Accessibility Desk`,
      subject: 'Powered Mobility Aid Lithium Battery (Wh) & Step-Free Roll-In Clearance Check',
      body: 'Confirm lithium wheelchair battery Wh clearance (<=300Wh single / 2x160Wh) plus >=32" step-free doorway & roll-in shower clearance.',
      consentPreamble: defaultPreamble(), subTriggerSource: 'powered_mobility_aid',
    });
  }
  if (triggers.has('manual_wheelchair_or_step_free')) {
    queue.push({
      tripId, segmentId: primary?.id, channel: 'voice', autonomyTier: 1,
      category: 'step_free_roll_in_shower_check', recipientName: `${venueName} Guest Services`,
      subject: 'Step-Free Doorway (>=32") & Roll-In Shower Verification',
      body: 'Verify zero-threshold step-free entry (>=32" doorway width) and roll-in shower clearance in assigned unit.',
      consentPreamble: defaultPreamble(), subTriggerSource: 'manual_wheelchair_or_step_free',
    });
  }
  if (triggers.has('severe_food_allergy')) {
    queue.push(buildSevereAllergyChefBrief({ tripId, venueName, travelerName: 'Traveler Party', allergens: ['peanuts', 'tree nuts', 'shellfish'], segmentId: primary?.id }));
  }
  if (triggers.has('in_cabin_pet')) {
    queue.push({
      tripId, segmentId: primary?.id, channel: 'voice', autonomyTier: 1,
      category: 'cabin_pet_quota_check', recipientName: `${venueName} / Carrier Reservations`,
      subject: 'Live In-Cabin Pet Quota & Carrier Weight Limit Check',
      body: 'Verify open in-cabin pet manifest slots and carrier/property pet weight policy prior to ticketing.',
      consentPreamble: defaultPreamble(), subTriggerSource: 'in_cabin_pet',
    });
  }
  return queue;
}

const SCENARIO_META = {
  airline_irops_hold: { subject: 'Airline IROPS Rebooking Hold Queue', body: 'Holding in carrier IROPS queue to protect rebooked seats; warm-transfer when human agent answers.' },
  trattoria_booking: { subject: 'Local Trattoria Table Confirmation Call', body: 'Holding for host desk to confirm seating and dietary notes.' },
  roll_in_shower_check: { subject: 'Roll-In Shower & Step-Free Measurement Call', body: 'Confirming >=32" step-free doorway and roll-in shower specs.' },
  cabin_pet_quota_check: { subject: 'In-Cabin Pet Manifest Quota Verification Call', body: 'Verifying open in-cabin pet quota and under-seat carrier dimensions.' },
} as const;

export class OutboundCommsService {
  private readonly entries = new Map<string, OutboundCommEntry>();
  private seq = 1;

  dispatchOrStage(
    input: OutboundCommInput,
    _opts?: { executionMode?: AgentExecutionMode; source?: 'human' | 'voice' | 'mcp' },
  ): OutboundCommEntry {
    const requiresTier3 =
      (typeof input.financialCommitmentUsd === 'number' && input.financialCommitmentUsd > 0) ||
      Boolean(input.irreversiblePointAction) || Boolean(input.cancelsPnr) || Boolean(input.containsRawPii);
    const effectiveTier: CommAutonomyTier = requiresTier3 ? 3 : input.autonomyTier;
    const now = Date.now();
    const id = input.id ?? `comm-${this.seq++}`;

    let status: CommEntryStatus;
    let consentPreamble = input.consentPreamble;
    let holdDurationSec = input.holdDurationSec;

    if (effectiveTier === 3) {
      status = 'blocked_tier3_gate';
    } else if (effectiveTier === 2) {
      status = 'staged_tier2_1tap';
    } else {
      if (input.channel === 'voice' && !consentPreamble) {
        consentPreamble = buildTelecomConsentPreamble({
          callerJurisdiction: 'CA', calleeJurisdiction: 'US', travelerName: 'Traveler', vendorName: input.recipientName,
        });
      }
      const isHoldVoice = input.channel === 'voice' && (Boolean(input.isHoldQueue) || /hold|irops|queue/i.test(input.category));
      status = isHoldVoice ? 'hold_queue_waiting' : 'completed';
      if (isHoldVoice && holdDurationSec === undefined) holdDurationSec = 0;
    }

    const { isHoldQueue: _flag, ...rest } = input;
    const entry: OutboundCommEntry = { ...rest, id, autonomyTier: effectiveTier, consentPreamble, status, holdDurationSec, createdAt: now, updatedAt: now };
    this.entries.set(id, entry);
    return entry;
  }

  startHoldQueueSandboxCall(params: {
    tripId: string;
    scenario: keyof typeof SCENARIO_META;
    vendorName: string;
    travelerName: string;
    callerJurisdiction: string;
    calleeJurisdiction: string;
    segmentId?: string;
  }): OutboundCommEntry {
    const meta = SCENARIO_META[params.scenario];
    return this.dispatchOrStage({
      tripId: params.tripId, segmentId: params.segmentId, channel: 'voice', autonomyTier: 1,
      category: `hold_queue_${params.scenario}`, recipientName: params.vendorName,
      subject: meta.subject, body: meta.body, isHoldQueue: true, holdDurationSec: 0,
      consentPreamble: buildTelecomConsentPreamble({
        callerJurisdiction: params.callerJurisdiction, calleeJurisdiction: params.calleeJurisdiction,
        travelerName: params.travelerName, vendorName: params.vendorName,
      }),
    });
  }

  simulateHumanAgentAnswered(entryId: string, holdDurationSec = 145): OutboundCommEntry {
    const entry = this.requireEntry(entryId);
    const updated: OutboundCommEntry = {
      ...entry, status: 'human_agent_connected', holdDurationSec, updatedAt: Date.now(),
      alertMessage: `Human agent connected at ${entry.recipientName} — tap "Take Over Call" for instant warm transfer.`,
    };
    this.entries.set(entryId, updated);
    return updated;
  }

  takeOverCall(entryId: string, travelerName: string): OutboundCommEntry {
    const entry = this.requireEntry(entryId);
    const updated: OutboundCommEntry = {
      ...entry, status: 'warm_transfer_active', updatedAt: Date.now(),
      alertMessage: `Warm transfer active: ${travelerName} connected live with ${entry.recipientName}.`,
    };
    this.entries.set(entryId, updated);
    return updated;
  }

  approveTier2Draft(entryId: string): OutboundCommEntry {
    const entry = this.requireEntry(entryId);
    if (entry.status !== 'staged_tier2_1tap') throw new Error(`Entry "${entryId}" is "${entry.status}", not staged_tier2_1tap`);
    const updated: OutboundCommEntry = { ...entry, status: 'sent', updatedAt: Date.now() };
    this.entries.set(entryId, updated);
    return updated;
  }

  approveTier3Comm(entryId: string, tier3ApprovalToken: string): OutboundCommEntry {
    const entry = this.requireEntry(entryId);
    if (typeof tier3ApprovalToken !== 'string' || !tier3ApprovalToken.startsWith('tier3_approved_') || tier3ApprovalToken.length <= 15) {
      throw new Error('Tier 3 hard human approval gate requires a valid tier3_approved_* token');
    }
    if (entry.status !== 'blocked_tier3_gate') throw new Error(`Entry "${entryId}" is "${entry.status}", not blocked_tier3_gate`);
    const updated: OutboundCommEntry = { ...entry, status: 'sent', updatedAt: Date.now() };
    this.entries.set(entryId, updated);
    return updated;
  }

  listEntries(tripId?: string): OutboundCommEntry[] {
    const all = Array.from(this.entries.values());
    return tripId ? all.filter((e) => e.tripId === tripId) : all;
  }

  hydrateEntries(entries: readonly OutboundCommEntry[]): void {
    this.entries.clear();
    for (const entry of entries) this.entries.set(entry.id, { ...entry });
  }

  private requireEntry(entryId: string): OutboundCommEntry {
    const entry = this.entries.get(entryId);
    if (!entry) throw new Error(`Outbound comm entry "${entryId}" not found`);
    return entry;
  }
}
