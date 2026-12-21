import { describe, expect, it } from 'vitest';
import {
  allocateCardWidgets,
  AttentionGovernor,
  audibleToVirtualMosaicItem,
  buildLocalLanguageTaxiCard,
  buildMultilingualAllergyCard,
  CATALOG_ITEMS,
  computeOnTripTimelineState,
  createDefaultSaliencePolicy,
  createDefaultTripDnaV2,
  detectScheduleGapsAndFillers,
  executeAudibleCascade,
  generateDeterministicQrSvg,
  MultiDocTripRoom,
  slotFillerIntoGap,
  synthesizeDisruptionAudibles,
  type CrdtActor,
  type TripSegment,
} from '@oasis/shared';
import { OfflineMobileVault } from '../../apps/web-pwa/src/pwa/offlineVault';

const ON_TRIP_SEGMENTS: TripSegment[] = [
  {
    id: 'seg-flt-maui',
    tripId: 'trip-maui-live',
    itemId: CATALOG_ITEMS[0].id,
    title: 'United Flight UA219 ORD -> OGG',
    vertical: 'private_jet',
    ring: 3,
    location: 'Maui, Hawaii',
    checkIn: '2027-07-12T09:00:00Z',
    checkOut: '2027-07-12T12:00:00Z',
    guests: 4,
    price: 1450,
    effectiveCost: 1320,
    selectedTierName: 'First Class',
    refundable: true,
    pinnedAt: 1700000000000,
  },
  {
    id: 'seg-villa-checkin',
    tripId: 'trip-maui-live',
    itemId: CATALOG_ITEMS[1].id,
    title: "Marriott's Maui Ocean Club Check-In",
    vertical: 'resort',
    ring: 1,
    location: 'Ka’anapali, Maui, Hawaii',
    checkIn: '2027-07-12T15:00:00Z',
    checkOut: '2027-07-17T11:00:00Z',
    guests: 4,
    price: 3850,
    effectiveCost: 2950,
    selectedTierName: '2BR Lock-Off',
    refundable: true,
    pinnedAt: 1700000001000,
  },
  {
    id: 'seg-dinner-maui',
    tripId: 'trip-maui-live',
    itemId: CATALOG_ITEMS[2].id,
    title: 'Sunset Oceanfront Tasting Dinner',
    vertical: 'experience',
    ring: 3,
    location: 'Maui, Hawaii',
    checkIn: '2027-07-12T18:30:00Z',
    checkOut: '2027-07-12T20:30:00Z',
    guests: 4,
    price: 620,
    effectiveCost: 590,
    selectedTierName: 'Oceanfront Table',
    refundable: true,
    pinnedAt: 1700000002000,
  },
];

describe('Layer 5 — On-Trip 4D Execution, PWA Offline Vault & Ripple-Aware Disruption Audibles', () => {
  it('caches LOD 0-2B SVG QR passes, local-language taxi & multilingual allergy cards in OfflineMobileVault and reconciles queued Yjs updates on reconnect', async () => {
    const vault = new OfflineMobileVault('test-ontrip-vault');
    const qr = generateDeterministicQrSvg('OASIS-PASS-MAUI-001');
    expect(qr.matrix.length).toBe(21);
    expect(qr.svgMarkup).toContain('<svg');
    // Deterministic across invocations
    expect(generateDeterministicQrSvg('OASIS-PASS-MAUI-001').svgMarkup).toBe(qr.svgMarkup);

    const taxi = buildLocalLanguageTaxiCard('Tokyo, Japan', 'Park Hyatt Tokyo');
    expect(taxi.localeCode).toBe('JA');
    const allergy = buildMultilingualAllergyCard(['peanuts', 'shellfish']);
    expect(Object.keys(allergy.translations)).toEqual(['EN', 'JA', 'IT', 'FR', 'ES']);

    await vault.cacheOnTripBundle({
      tripId: 'trip-maui-live',
      cachedAt: Date.now(),
      qrPasses: [{ segmentId: 'seg-villa-checkin', title: "Marriott's Maui Ocean Club", qrCode: qr.code, svgMarkup: qr.svgMarkup }],
      taxiCards: [{ segmentId: 'seg-villa-checkin', card: taxi }],
      allergyCard: allergy,
      vectorRouteCoords: [{ segmentId: 'seg-villa-checkin', title: 'Maui Ocean Club', lat: 20.916, lng: -156.695 }],
    });

    const loaded = await vault.getOnTripBundle('trip-maui-live');
    expect(loaded).not.toBeNull();
    expect(loaded!.qrPasses[0].svgMarkup).toContain('<svg');
    expect(loaded!.allergyCard?.translations.JA.headline.length).toBeGreaterThan(2);

    // Offline Yjs CRDT mutation queuing + conflict-free reconnect reconciliation
    const offlineRoom = new MultiDocTripRoom({
      tripId: 'trip-maui-live', title: 'Maui', destination: 'Maui', dates: 'Jul 12', constitution: { goals: ['beach'], pace: 0.5 },
    });
    const onlineRoom = new MultiDocTripRoom({
      tripId: 'trip-maui-live', title: 'Maui', destination: 'Maui', dates: 'Jul 12', constitution: { goals: ['beach'], pace: 0.5 },
    });
    const actor: CrdtActor = { peerId: 'user-maya', displayName: 'Maya', role: 'Organizer', archetype: 'vo_ts_vc_member' };
    offlineRoom.castVote(actor, CATALOG_ITEMS[0].id, 'upvote');
    const updateBytes = offlineRoom.exportScopedUpdate('public_room', actor);

    await vault.enqueueMutation({
      tripId: 'trip-maui-live',
      docScope: 'public_room',
      docId: 'oasis-pub-trip-maui-live',
      updateBase64: Buffer.from(updateBytes).toString('base64'),
    });

    const reconciled = await vault.reconcileOfflineCrdtQueue(onlineRoom, actor, 'trip-maui-live');
    expect(reconciled.appliedCount).toBe(1);
    expect(reconciled.remainingCount).toBe(0);
    expect(onlineRoom.getPublicSnapshot().votes[CATALOG_ITEMS[0].id]?.upvotes).toContain('user-maya');
    offlineRoom.destroy();
    onlineRoom.destroy();
  });

  it('detects >=60m schedule gaps, slots gap-fillers cleanly, and packs On-Trip knapsack micro-widgets with zero vertical overflow', () => {
    const nowMs = Date.parse('2027-07-12T10:30:00Z');
    const timeline = computeOnTripTimelineState({ segments: ON_TRIP_SEGMENTS, catalog: CATALOG_ITEMS, nowMs });
    expect(timeline.activeSegmentId).toBe('seg-flt-maui');
    expect(timeline.nextUpSegmentId).toBe('seg-villa-checkin');

    const gaps = detectScheduleGapsAndFillers({ segments: ON_TRIP_SEGMENTS, catalog: CATALOG_ITEMS, nowMs, minGapMinutes: 60 });
    expect(gaps.length).toBeGreaterThanOrEqual(1);
    expect(gaps[0].gapMinutes).toBeGreaterThanOrEqual(60);
    expect(gaps[0].fillerCandidates.length).toBeGreaterThan(0);

    const slotted = slotFillerIntoGap(ON_TRIP_SEGMENTS, gaps[0], gaps[0].fillerCandidates[0].item, 'trip-maui-live');
    expect(slotted.length).toBe(ON_TRIP_SEGMENTS.length + 1);

    // Zero-overflow On-Trip knapsack packing
    const policy = createDefaultSaliencePolicy();
    const mvcVilla = CATALOG_ITEMS.find((i) => i.ring === 1) ?? CATALOG_ITEMS[0];
    const alloc2A = allocateCardWidgets(340, 290, 'LOD 2A', mvcVilla, policy, { viewMode: 'on_trip', subTriggers: ['severe_food_allergy'] });
    const alloc2B = allocateCardWidgets(420, 400, 'LOD 2B', mvcVilla, policy, { viewMode: 'on_trip', subTriggers: ['severe_food_allergy'] });
    expect(alloc2A.usedHeightPx).toBeLessThanOrEqual(alloc2A.usableHeightPx);
    expect(alloc2A.widgetIds.has('OnTripQrPass')).toBe(true);
    expect(alloc2B.usedHeightPx).toBeLessThanOrEqual(alloc2B.usableHeightPx);
    expect(alloc2B.widgetIds.has('LocalLanguageTaxiCard') || alloc2B.widgetIds.has('OnTripQrPass')).toBe(true);
  });

  it('synthesizes 3-segment ripple Audibles A & B on +2h45m flight delay, bypasses AttentionGovernor caps, stages statutory claim, and enforces Tier 3 gate', () => {
    const tripDna = createDefaultTripDnaV2({ velocityMode: 'campaign' });
    const bundle = synthesizeDisruptionAudibles({
      tripId: 'trip-maui-live',
      kind: 'flight_delay',
      delayMinutes: 165,
      segments: ON_TRIP_SEGMENTS,
      catalog: CATALOG_ITEMS,
      tripDna,
    });

    expect(bundle.rippleChain.length).toBeGreaterThanOrEqual(3);
    expect(bundle.audibleA.trackKind).toBe('continuity');
    expect(bundle.audibleB.trackKind).toBe('goal_aligned_pivot');
    expect(bundle.autoStagedStatutoryClaim).not.toBeNull();

    // Critical collision bypasses AttentionGovernor <= 2 ambient pill cap
    const gov = new AttentionGovernor();
    const surfaced = gov.selectVisiblePills([
      { id: 'amb-1', category: 'price_drop', title: 'Drop 1', detail: 'd1', expectedValue: 300, cliffUrgency: 0.9, focusFriction: 40, isCriticalCollision: false },
      { id: 'amb-2', category: 'reprice', title: 'Reprice 2', detail: 'd2', expectedValue: 280, cliffUrgency: 0.9, focusFriction: 40, isCriticalCollision: false },
      { id: 'amb-3', category: 'banking_cliff', title: 'Cliff 3', detail: 'd3', expectedValue: 260, cliffUrgency: 0.8, focusFriction: 40, isCriticalCollision: false },
      bundle.criticalAlertPill,
    ]);
    expect(surfaced.criticalAlerts.some((p) => p.id === bundle.criticalAlertPill.id)).toBe(true);
    expect(surfaced.ambientPills.length).toBeLessThanOrEqual(2);

    // Virtual MosaicItems for CompareWorkbenchOverlay head-to-head comparison
    const vA = audibleToVirtualMosaicItem(bundle.audibleA, CATALOG_ITEMS[0]);
    const vB = audibleToVirtualMosaicItem(bundle.audibleB, CATALOG_ITEMS[0]);
    expect(vA.id).not.toBe(vB.id);

    // Tier 3 gate blocks cascade execution without valid tier3_approved_* token
    expect(() => executeAudibleCascade({ audible: bundle.audibleA })).toThrow(/Tier 3 Human Approval Gate/i);
    const applied = executeAudibleCascade({
      audible: bundle.audibleA,
      tier3ApprovalToken: 'tier3_approved_human_audible_1',
    });
    expect(applied.applied).toBe(true);
    expect(applied.updatedSegments.length).toBeGreaterThanOrEqual(1);
  });
});
