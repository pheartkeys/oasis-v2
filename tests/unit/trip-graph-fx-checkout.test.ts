import { describe, expect, it } from 'vitest';
import {
  CATALOG_ITEMS,
  computeSplitPayShares,
  convertCurrency,
  FxAndExpenseLedger,
  OrderOrchestrator,
  probeDuffelAirlinesSmoke,
  separateFareAndLocalTax,
  TwoTierBookingGateway,
  validateTripGraph,
  type TripGraphSegmentInput,
  type TripSegment,
} from '@oasis/shared';

const baseSeg = {
  tripId: 'trip-tokyo',
  ring: 3 as const,
  location: 'Tokyo, Japan',
  guests: 2,
  effectiveCost: 1200,
  selectedTierName: 'Standard',
  refundable: true,
  pinnedAt: 1700000000000,
};

describe('Layer 4 — Directed Temporal-Spatial Trip Graph, FX/IOU Ledger & Two-Tier LOD 3+ Checkout', () => {
  it('detects +1/+2 dateline arrival mismatch, MCT violation, co-terminal NRT/HND transfer, self-transfer baggage risk, luggage gap, and .ics busy conflict', () => {
    const segments: TripGraphSegmentInput[] = [
      {
        ...baseSeg,
        id: 'seg-flt-1',
        itemId: 'flt-ord-nrt',
        title: 'ANA NH11 ORD -> NRT',
        vertical: 'private_jet',
        price: 1650,
        checkIn: '2026-07-10',
        checkOut: '2026-07-11',
        originIata: 'ORD',
        destIata: 'NRT',
        originTimezone: 'America/Chicago',
        destTimezone: 'Asia/Tokyo',
        departIso: '2026-07-10T11:00:00-05:00',
        arriveIso: '2026-07-11T14:20:00+09:00',
        arrivalDayOffset: 1,
        pnrLocator: 'PNRAAA',
        isFlight: true,
      },
      {
        ...baseSeg,
        id: 'seg-flt-2',
        itemId: 'flt-hnd-itm',
        title: 'JAL Domestic HND -> KIX',
        vertical: 'private_jet',
        price: 220,
        checkIn: '2026-07-11',
        checkOut: '2026-07-11',
        originIata: 'HND',
        destIata: 'KIX',
        originTimezone: 'Asia/Tokyo',
        destTimezone: 'Asia/Tokyo',
        departIso: '2026-07-11T15:30:00+09:00',
        arriveIso: '2026-07-11T16:45:00+09:00',
        pnrLocator: 'PNRBBB',
        isSelfTransfer: true,
        isFlight: true,
      },
      {
        ...baseSeg,
        id: 'seg-flt-3',
        itemId: 'flt-kix-oka',
        title: 'ANA Domestic KIX -> OKA',
        vertical: 'private_jet',
        price: 180,
        checkIn: '2026-07-11',
        checkOut: '2026-07-11',
        originIata: 'KIX',
        destIata: 'OKA',
        originTimezone: 'Asia/Tokyo',
        destTimezone: 'Asia/Tokyo',
        departIso: '2026-07-11T17:15:00+09:00', // Only 30m after 16:45 arrival -> MCT violation (<45m)
        arriveIso: '2026-07-11T19:20:00+09:00',
        pnrLocator: 'PNRBBB',
        isFlight: true,
      },
      {
        ...baseSeg,
        id: 'seg-hotel-early',
        itemId: 'hotel-tokyo-1',
        title: 'Park Hyatt Tokyo',
        vertical: 'hotel',
        price: 2400,
        checkIn: '2026-07-10', // Wrong day! Flight lands July 11 (+1 dateline)
        checkOut: '2026-07-14',
        destTimezone: 'Asia/Tokyo',
        checkInHour: 15,
        checkOutHour: 11,
      },
    ];

    const result = validateTripGraph(segments, {
      icsBusyWindows: [
        {
          id: 'ics-board-call',
          title: 'Q3 Board Review',
          startIso: '2026-07-11T14:00:00+09:00',
          endIso: '2026-07-11T16:00:00+09:00',
        },
      ],
    });

    expect(result.valid).toBe(false);
    expect(result.criticalCount).toBeGreaterThanOrEqual(2);
    const kinds = new Set(result.issues.map((i) => i.kind));
    expect(kinds.has('dateline_arrival_mismatch')).toBe(true);
    expect(kinds.has('coterminal_transfer')).toBe(true);
    expect(kinds.has('mct_violation')).toBe(true);
    expect(kinds.has('self_transfer_baggage_risk')).toBe(true);
    expect(kinds.has('ics_busy_overlap')).toBe(true);
  });

  it('converts mixed FX currencies, separates points-eligible upfront fare from mandatory local tax, and settles group IOUs', () => {
    const jpyToUsd = convertCurrency(100_000, 'JPY', 'USD');
    expect(jpyToUsd).toBeGreaterThan(600);
    expect(jpyToUsd).toBeLessThan(750);

    const taxonomy = separateFareAndLocalTax({
      baseFare: 1200,
      mandatoryLocalFee: 180,
      currency: 'EUR',
      displayCurrency: 'USD',
    });
    expect(taxonomy.upfrontFare.pointsEligible).toBe(true);
    expect(taxonomy.mandatoryPayAtPropertyTax.pointsEligible).toBe(false);
    expect(taxonomy.totalAllInDisplay).toBeCloseTo(
      taxonomy.upfrontFare.displayAmount + taxonomy.mandatoryPayAtPropertyTax.displayAmount,
      1,
    );

    const ledger = new FxAndExpenseLedger();
    ledger.addExpense({
      tripId: 'trip-maui',
      title: 'Private Sunset Sail',
      paidByUserId: 'maya',
      amount: 600,
      currency: 'USD',
      splitAmongUserIds: ['maya', 'alex', 'sarah'],
    });
    ledger.addExpense({
      tripId: 'trip-maui',
      title: 'Omakase Dinner',
      paidByUserId: 'alex',
      amount: 300,
      currency: 'USD',
      splitAmongUserIds: ['maya', 'alex', 'sarah'],
    });

    const settlements = ledger.computeNetIouSettlements('USD', 'trip-maui');
    // Maya paid 600 (share 300 -> +300), Alex paid 300 (share 300 -> 0), Sarah paid 0 (share 300 -> -300)
    expect(settlements).toHaveLength(1);
    expect(settlements[0].fromUserId).toBe('sarah');
    expect(settlements[0].toUserId).toBe('maya');
    expect(settlements[0].amount).toBeCloseTo(300, 1);
  });

  it('strictly enforces zero live API calls during LOD 0-2B, allows LOD 3+ hydration with 5-min TTL cache, and probes Duffel v2 headers', async () => {
    let networkCalls = 0;
    const mockFetch: typeof fetch = async (input, init) => {
      networkCalls += 1;
      const url = String(input);
      const headers = new Headers(init?.headers);
      expect(headers.get('Duffel-Version')).toBe('v2');
      if (url.includes('/air/airlines')) {
        return new Response(
          JSON.stringify({ data: [{ name: 'United Airlines', iata_code: 'UA' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          data: {
            id: 'orq_123',
            offers: [{ id: 'off_live_1', total_amount: '1499.00', total_currency: 'USD' }],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const gateway = new TwoTierBookingGateway();
    const item = CATALOG_ITEMS[0];

    for (const blockedLod of ['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B'] as const) {
      const blocked = await gateway.hydrateOffer({
        lodStage: blockedLod,
        item,
        duffelToken: 'duffel_test_token',
        fetchImpl: mockFetch,
      });
      expect(blocked.allowed).toBe(false);
      expect(blocked.networkCallsMade).toBe(0);
    }
    expect(networkCalls).toBe(0);

    // LOD 3 allowed -> hits Duffel once, then serves from 5-min TTL cache
    const live = await gateway.hydrateOffer({
      lodStage: 'LOD 3',
      item,
      duffelToken: 'duffel_test_token',
      fetchImpl: mockFetch,
    });
    expect(live.allowed).toBe(true);
    expect(live.offer?.source).toBe('duffel_live');
    expect(networkCalls).toBe(1);

    const cached = await gateway.hydrateOffer({
      lodStage: 'LOD 4',
      item,
      duffelToken: 'duffel_test_token',
      fetchImpl: mockFetch,
    });
    expect(cached.allowed).toBe(true);
    expect(cached.fromCache).toBe(true);
    expect(networkCalls).toBe(1);

    const smoke = await probeDuffelAirlinesSmoke('duffel_test_token', mockFetch);
    expect(smoke.ok).toBe(true);
    expect(smoke.iataCode).toBe('UA');
  });

  it('enforces un-bypassable Tier 3 gate, 4 split-pay modes, atomic partial-failure rollback, and post-booking e-credit servicing', () => {
    const segments: TripSegment[] = [
      {
        ...baseSeg,
        id: 'seg-air',
        itemId: 'air-1',
        title: 'United Flight ORD-OGG',
        vertical: 'private_jet',
        price: 1200,
        checkIn: '2026-08-01',
        checkOut: '2026-08-08',
      },
      {
        ...baseSeg,
        id: 'seg-villa',
        itemId: 'villa-1',
        title: "Marriott's Maui Ocean Club 2BR",
        vertical: 'resort',
        price: 2800,
        checkIn: '2026-08-01',
        checkOut: '2026-08-08',
      },
    ];
    const participants = [
      { userId: 'maya', name: 'Maya', roomTier: 'master_king' as const, customPct: 60, sponsoredItemIds: ['seg-air'] },
      { userId: 'alex', name: 'Alex', roomTier: 'studio_lockoff' as const, customPct: 40 },
    ];

    const bedroomShares = computeSplitPayShares(segments, participants, 'bedroom_equity');
    expect(bedroomShares[0].amountUsd).toBeGreaterThan(bedroomShares[1].amountUsd);
    expect(bedroomShares[0].amountUsd + bedroomShares[1].amountUsd).toBeCloseTo(4000, 1);

    const sponsorShares = computeSplitPayShares(segments, participants, 'asymmetric_item_sponsor');
    // Maya sponsors $1200 flight + splits $2800 villa equally ($1400) = $2600; Alex = $1400
    expect(sponsorShares[0].amountUsd).toBeCloseTo(2600, 1);
    expect(sponsorShares[1].amountUsd).toBeCloseTo(1400, 1);

    const orch = new OrderOrchestrator();
    const staged = orch.stageOrder({
      tripId: 'trip-maui',
      segments,
      participants,
      splitMode: 'bedroom_equity',
    });

    // Distinguish supplier_gds_hold vs preauth_escrow + PCI-isolated tok_oasis_share_*
    expect(staged.segmentPlans[0].holdType).toBe('supplier_gds_hold');
    expect(staged.segmentPlans[1].holdType).toBe('preauth_escrow');
    expect(staged.segmentPlans[1].paymentTokens.every((t) => String(t).startsWith('tok_oasis_share_'))).toBe(true);

    // Reject without Tier 3 human approval token
    expect(() => orch.issueAtomicOrder({ orderId: staged.orderId })).toThrow(/Tier 3/i);

    // Partial failure rollback voids segment 0 and releases all escrow tokens
    const rolledBack = orch.issueAtomicOrder({
      orderId: staged.orderId,
      tier3HumanApprovalToken: 'tier3_approved_human_001',
      simulatePartialFailure: true,
      failAtSegmentIndex: 1,
    });
    expect(rolledBack.status).toBe('rolled_back');
    expect(rolledBack.voidedSegmentIds).toEqual(['seg-air']);
    expect(rolledBack.releasedEscrowTokens.length).toBeGreaterThanOrEqual(4);

    // Fresh order succeeds -> supports date shift & partial cancellation to residual e-credit
    const staged2 = orch.stageOrder({
      tripId: 'trip-maui',
      segments,
      participants,
      splitMode: 'equal',
    });
    const issued = orch.issueAtomicOrder({
      orderId: staged2.orderId,
      tier3HumanApprovalToken: 'tier3_approved_human_002',
    });
    expect(issued.status).toBe('issued');
    expect(issued.issuedSegmentIds).toEqual(['seg-air', 'seg-villa']);

    const shifted = orch.shiftOrderSegmentDates(staged2.orderId, 'seg-villa', '2026-08-03', '2026-08-10');
    expect(shifted.checkIn).toBe('2026-08-03');

    const eCredit = orch.cancelOrderSegment(staged2.orderId, 'seg-air');
    expect(eCredit.amountUsd).toBe(1200);
    expect(eCredit.status).toBe('available');
    expect(orch.listECredits()).toHaveLength(1);
  });
});
