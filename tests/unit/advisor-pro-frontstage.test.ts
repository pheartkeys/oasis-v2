import { describe, expect, it } from 'vitest';
import {
  buildColumnarCatalog,
  CATALOG_ITEMS,
  compileSaliencePolicy,
  computeAgencyCommissionLedger,
  createDefaultTripDnaV2,
  decodeGdsPnrText,
  deriveAdvisorFinancialsForItem,
  evaluateColumnarCatalog,
  exportLedgerQuickBooksCsv,
  exportLedgerXeroJson,
  exportPrintableTripBriefHtml,
  exportReadOnlyWebShareSnapshot,
  mintAdvisorCardAuthRequest,
  MultiDocTripRoom,
  readItemBackstageFinancials,
  sanitizeAttributionChipsForFrontstage,
  sanitizeItemForSurface,
  syncCatalogFinancialsToBackstageDoc,
  unwrapBackstageOnly,
  type CrdtActor,
  type TripSegment,
} from '@oasis/shared';

describe('Layer 6 — Travel Advisor Pro Backstage/Frontstage Partitioning, GDS PNR Decoder & Agency Ledger', () => {
  it('isolates BackstageOnly<AdvisorFinancials> in advisorBackstageDoc and leaks zero margins to Client Frontstage, chips, or exports', () => {
    const room = new MultiDocTripRoom({
      tripId: 'trip-advisor-maui',
      title: 'Chen Family Maui',
      destination: 'Maui, Hawaii',
      dates: '2027-07-12 to 2027-07-19',
      constitution: { goals: ['beach', 'luxury'], pace: 0.4 },
    });
    const advisor: CrdtActor = { peerId: 'adv-elena', displayName: 'Elena Vance', role: 'Organizer', archetype: 'travel_agent' };
    const clientViewer: CrdtActor = { peerId: 'client-chen', displayName: 'Dr. Chen', role: 'Viewer', archetype: 'solo_in_group' };

    const sampleItems = CATALOG_ITEMS.slice(0, 6);
    const syncedCount = syncCatalogFinancialsToBackstageDoc(room, advisor, sampleItems, 80);
    expect(syncedCount).toBe(6);

    // Advisor on advisor_backstage reads full commission/margin financials
    const backstageFin = readItemBackstageFinancials(room, advisor, sampleItems[0], 'advisor_backstage');
    expect(backstageFin).not.toBeNull();
    expect(backstageFin!.commissionPercent).toBeGreaterThanOrEqual(10);
    expect(backstageFin!.clientConsortiumPerks.length).toBeGreaterThanOrEqual(2);

    // Client Frontstage preview OR Viewer role gets null financials & stripped FrontstageSafe item
    expect(readItemBackstageFinancials(room, advisor, sampleItems[0], 'client_frontstage')).toBeNull();
    expect(readItemBackstageFinancials(room, clientViewer, sampleItems[0], 'advisor_backstage')).toBeNull();

    const frontstageItem = sanitizeItemForSurface(sampleItems[0], 'client_frontstage');
    expect('advisorBackstage' in frontstageItem).toBe(false);
    const frontstageJson = JSON.stringify(frontstageItem);
    expect(frontstageJson).not.toContain('commissionPercent');
    expect(frontstageJson).not.toContain('agencyMarkup');
    expect(frontstageJson).not.toContain('internalSupplierNotes');

    // Sanitized AttributionChips rewrite any internal margin phrasing into client-benefit terms
    const chips = sanitizeAttributionChipsForFrontstage([
      { key: 'perkValue', label: 'High Commission Margin', dimension: 'perkValue', weightShare: 0.5 },
      { key: 'rating', label: 'Top Rating', dimension: 'rating', weightShare: 0.5 },
    ]);
    expect(chips[0].label).not.toMatch(/commission|margin/i);

    // Public room snapshot & exports leak zero Backstage fields
    const pubJson = JSON.stringify(room.getPublicSnapshot());
    expect(pubJson).not.toContain('commissionPercent');
    expect(pubJson).not.toContain('hostSplitPercent');

    const html = exportPrintableTripBriefHtml({
      tripId: 'trip-advisor-maui',
      title: 'Chen Family Maui',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12–19, 2027',
      segments: [],
      items: sampleItems,
    });
    expect(html).not.toContain('commissionPercent');
    expect(html).not.toContain('internalSupplierNotes');

    const snap = exportReadOnlyWebShareSnapshot({
      tripId: 'trip-advisor-maui',
      title: 'Chen Family Maui',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12–19, 2027',
      segments: [],
      items: sampleItems,
    });
    expect(JSON.stringify(snap.snapshot)).not.toContain('commissionPercent');
    room.destroy();
  });

  it('applies configurable 1.15x–1.60x Agency Curated Salience Boost on CURATED_PREFERRED tiles', () => {
    const dna = createDefaultTripDnaV2({ userArchetype: 'travel_agent' });
    const items = CATALOG_ITEMS.slice(0, 60);
    const curatedItem = items.find((i) => !i.isHero && i.ring === 3) ?? items[25];
    const curatedId = curatedItem.id;
    const col = buildColumnarCatalog(items, [curatedId]);

    const basePolicy = compileSaliencePolicy({ tripDna: dna }).policy;
    const boostedPolicy = compileSaliencePolicy({ tripDna: dna, agencyCuratedBoost: 1.55 }).policy;
    expect(boostedPolicy.agencyCuratedBoost).toBe(1.55);

    const baseEval = evaluateColumnarCatalog(col, basePolicy, { items });
    const boostedEval = evaluateColumnarCatalog(col, boostedPolicy, { items });
    const baseScore = baseEval.evaluations.find((e) => e.id === curatedId)!.score;
    const boostedScore = boostedEval.evaluations.find((e) => e.id === curatedId)!.score;
    expect(boostedScore).toBeGreaterThan(baseScore);
  });

  it('decodes raw Sabre/Amadeus GDS PNRs into TripDock segments and exports QuickBooks CSV / Xero JSON with Tier-3 tok_oasis_auth_*', () => {
    const rawPnr = [
      'RLOC/OAS88K',
      '1.1SMITH/JOHN',
      '1.2SMITH/EMMA',
      'AA 104 J 14MAY JFKFCO HK2 1730 0815+1',
      'HHL MC HK1 HNL 15MAY-20MAY 5NT MARRIOTT KO OLINA /RATE-685USD',
    ].join('\n');

    const decoded = decodeGdsPnrText(rawPnr, 'trip-advisor-maui');
    expect(decoded.recordLocator).toBe('OAS88K');
    expect(decoded.passengers).toContain('JOHN SMITH');
    expect(decoded.airLegs.length).toBeGreaterThanOrEqual(1);
    expect(decoded.airLegs[0].arrivalDayOffset).toBe(1);
    expect(decoded.hotelLegs.length).toBeGreaterThanOrEqual(1);
    expect(decoded.segments.length).toBeGreaterThanOrEqual(2);

    const segs: TripSegment[] = decoded.segments;
    const financialsByItemId: Record<string, ReturnType<typeof unwrapBackstageOnly<ReturnType<typeof deriveAdvisorFinancialsForItem>['value']>>> = {};
    for (const seg of segs) {
      const wrapped = deriveAdvisorFinancialsForItem(CATALOG_ITEMS[0], 80);
      financialsByItemId[seg.itemId] = unwrapBackstageOnly(wrapped, 'advisor_backstage');
    }

    const ledger80 = computeAgencyCommissionLedger({
      tripId: 'trip-advisor-maui',
      segments: segs,
      financialsByItemId,
      hostSplitPercent: 80,
      planningFeeUsd: 500,
    });
    expect(ledger80.totalExpectedCommissionUsd).toBeGreaterThan(0);
    expect(ledger80.advisorNetTakeHomeUsd).toBeCloseTo(ledger80.totalExpectedCommissionUsd * 0.8, 1);
    expect(ledger80.totalAdvisorRevenueUsd).toBeCloseTo(ledger80.advisorNetTakeHomeUsd + 500, 1);

    const qbCsv = exportLedgerQuickBooksCsv(ledger80);
    expect(qbCsv).toContain('Date,TripId,Segment,Consortium');
    const xero = JSON.parse(exportLedgerXeroJson(ledger80));
    expect(xero.Type).toBe('ACCREC');
    expect(xero.LineItems?.length).toBeGreaterThanOrEqual(2);

    // Tier-3 PCI card authorization rejects missing token or raw PAN
    expect(() =>
      mintAdvisorCardAuthRequest({
        tripId: 'trip-advisor-maui',
        clientName: 'John Smith',
        amountUsd: 3425,
        supplierName: 'Marriott Ko Olina',
        last4Hint: '4242',
      }),
    ).toThrow(/tier3_approved_/i);

    const auth = mintAdvisorCardAuthRequest({
      tripId: 'trip-advisor-maui',
      clientName: 'John Smith',
      amountUsd: 3425,
      supplierName: 'Marriott Ko Olina',
      last4Hint: '4242',
      tier3ApprovalToken: 'tier3_approved_advisor_auth_1',
    });
    expect(String(auth.opaquePaymentToken).startsWith('tok_oasis_auth_')).toBe(true);
  });
});
