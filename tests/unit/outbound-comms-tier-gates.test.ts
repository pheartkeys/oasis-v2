import { describe, expect, it } from 'vitest';
import {
  buildSubTriggerCommsQueue,
  buildTelecomConsentPreamble,
  createDefaultTripDnaV2,
  OutboundCommsService,
  type TripSegment,
} from '@oasis/shared';

const SAMPLE_SEGMENTS: TripSegment[] = [
  {
    id: 'seg-1',
    tripId: 'trip-maui',
    itemId: 'mvc-maui-ocean-club',
    title: "Marriott's Maui Ocean Club",
    vertical: 'resort',
    ring: 1,
    location: 'Maui, Hawaii',
    checkIn: '2027-07-12',
    checkOut: '2027-07-19',
    guests: 4,
    price: 3850,
    effectiveCost: 2950,
    selectedTierName: '2BR Lock-Off',
    refundable: true,
    pinnedAt: 1700000000000,
  },
];

describe('Layer 5 — Tier 1–3 Outbound Comms, Jurisdiction Consent & Granular subTriggers[] Queues', () => {
  it('enforces granular subTriggers[] precision with zero false-positive wheelchair Wh, allergy, or pet checks for toddlers/sports gear', () => {
    const familySportsDna = createDefaultTripDnaV2({
      activeTraits: ['accessibility_care_family', 'pets_cargo_gear'],
      subTriggers: ['infant_car_seat_or_nap', 'oversized_sports_gear'],
    });
    const falsePositiveCheck = buildSubTriggerCommsQueue(familySportsDna, SAMPLE_SEGMENTS, 'trip-maui');
    expect(falsePositiveCheck.some((q) => /wheelchair|wh|roll-in|step-free/i.test(`${q.subject} ${q.body}`))).toBe(false);
    expect(falsePositiveCheck.some((q) => /allergy|anaphylaxis/i.test(`${q.subject} ${q.body}`))).toBe(false);
    expect(falsePositiveCheck.some((q) => /cabin pet|pet quota/i.test(`${q.subject} ${q.body}`))).toBe(false);

    // Exact subTriggers queue their exact verifications + multilingual allergy card
    const exactDna = createDefaultTripDnaV2({
      activeTraits: ['accessibility_care_family', 'pets_cargo_gear'],
      subTriggers: ['powered_mobility_aid', 'severe_food_allergy', 'in_cabin_pet'],
    });
    const queue = buildSubTriggerCommsQueue(exactDna, SAMPLE_SEGMENTS, 'trip-maui');
    expect(queue.some((q) => q.subTriggerSource === 'powered_mobility_aid' && /Wh|battery/i.test(`${q.subject} ${q.body}`))).toBe(true);
    const allergy = queue.find((q) => q.subTriggerSource === 'severe_food_allergy');
    expect(allergy).toBeDefined();
    expect(allergy?.multilingualCard?.languages.JA).toBeTruthy();
    expect(allergy?.multilingualCard?.languages.IT).toBeTruthy();
    expect(queue.some((q) => q.subTriggerSource === 'in_cabin_pet')).toBe(true);
  });

  it('injects automated-caller disclosure and two-party recording consent preamble on CA/EU/UK calls and supports 1-tap Take Over Call warm transfer', () => {
    const caPreamble = buildTelecomConsentPreamble({
      callerJurisdiction: 'CA',
      calleeJurisdiction: 'HI',
      travelerName: 'Maya Lin',
      vendorName: 'United Airlines',
      recordingEnabled: true,
    });
    expect(caPreamble.twoPartyConsentRequired).toBe(true);
    expect(caPreamble.automatedCallerDisclosure).toMatch(/automated AI/i);
    expect(caPreamble.recordingConsentClause).toMatch(/consent to record/i);

    const txToNy = buildTelecomConsentPreamble({
      callerJurisdiction: 'TX',
      calleeJurisdiction: 'NY',
      travelerName: 'Maya Lin',
      vendorName: 'Delta Air Lines',
      recordingEnabled: true,
    });
    expect(txToNy.twoPartyConsentRequired).toBe(false);
    expect(txToNy.recordingConsentClause).toBeNull();

    const svc = new OutboundCommsService();
    const call = svc.startHoldQueueSandboxCall({
      tripId: 'trip-maui',
      scenario: 'airline_irops_hold',
      vendorName: 'United Airlines',
      travelerName: 'Maya Lin',
      callerJurisdiction: 'CA',
      calleeJurisdiction: 'IL',
    });
    expect(call.status).toBe('hold_queue_waiting');
    expect(call.consentPreamble?.twoPartyConsentRequired).toBe(true);

    const answered = svc.simulateHumanAgentAnswered(call.id);
    expect(answered.status).toBe('human_agent_connected');

    const transferred = svc.takeOverCall(call.id, 'Maya Lin');
    expect(transferred.status).toBe('warm_transfer_active');
  });

  it('blocks Tier 3 financial/PNR/PII outbound comms even in Drive Mode or Voice until a valid tier3_approved_* token is provided', () => {
    const svc = new OutboundCommsService();
    const blocked = svc.dispatchOrStage(
      {
        tripId: 'trip-maui',
        channel: 'email',
        autonomyTier: 1, // Even if caller tries to label as Tier 1, financialCommitmentUsd forces Tier 3!
        category: 'paid_pnr_change',
        recipientName: 'Airline Desk',
        subject: 'Cancel PNR & Charge $320 Delta',
        body: 'Confirm $320 fare delta and cancel old ticket.',
        financialCommitmentUsd: 320,
        cancelsPnr: true,
      },
      { executionMode: 'drive', source: 'voice' },
    );

    expect(blocked.autonomyTier).toBe(3);
    expect(blocked.status).toBe('blocked_tier3_gate');

    expect(() => svc.approveTier3Comm(blocked.id, 'fake_token')).toThrow(/tier3_approved_/i);
    const approved = svc.approveTier3Comm(blocked.id, 'tier3_approved_human_901');
    expect(approved.status).toBe('sent');
  });
});
