import { describe, expect, it } from 'vitest';
import {
  CATALOG_ITEMS,
  computeVillaBedroomEquity,
  createSurprisePlan,
  CrossDayFairnessLedger,
  evaluateMultiOriginConvergence,
  evaluateRankedChoiceTieBreaker,
  filterVisibleForViewer,
  MultiDocTripRoom,
  resolveGroupDeadlock,
  revealSurprisePlan,
  submitShuttleDiplomacyWhisper,
  type CrdtActor,
} from '@oasis/shared';

describe('Layer 5 — Neutral Group Mediator, Multi-Origin Convergence & Villa Bedroom Equity', () => {
  it('routes Shuttle Diplomacy strictly through pairwiseDmDocs -> anonymousComfortCap with zero sender identity leakage in publicRoomDoc', () => {
    const room = new MultiDocTripRoom({
      tripId: 'trip-maui-mediation',
      title: 'Maui Mediation',
      destination: 'Maui, Hawaii',
      dates: '2027-07-12 to 2027-07-19',
      constitution: { goals: ['beach', 'culinary'], pace: 0.45 },
    });
    const sarah: CrdtActor = { peerId: 'peer-sarah-secret', displayName: 'Sarah Chen', role: 'Editor', archetype: 'solo_in_group' };
    const marcus: CrdtActor = { peerId: 'peer-marcus-id', displayName: 'Marcus Vance', role: 'Editor', archetype: 'solo_in_group' };

    const r1 = submitShuttleDiplomacyWhisper(room, sarah, { maxNightlyUsd: 550, body: 'Quietly keep nights under $550 please' });
    const r2 = submitShuttleDiplomacyWhisper(room, marcus, { maxNightlyUsd: 420, pacingNote: 'Need slower afternoons' });

    expect(r1.anonymousComfortCap).toBe(550);
    expect(r2.anonymousComfortCap).toBe(420); // Strictest intersection

    // Verify publicRoomDoc serialized snapshot contains ZERO sender peerId, displayName, or raw DM text
    const pubJson = JSON.stringify(room.getPublicSnapshot());
    expect(pubJson).not.toContain('peer-sarah-secret');
    expect(pubJson).not.toContain('Sarah Chen');
    expect(pubJson).not.toContain('peer-marcus-id');
    expect(pubJson).not.toContain('Marcus Vance');
    expect(pubJson).not.toContain('Quietly keep nights');
    expect(pubJson).toContain('420');

    // Verify private DM is still readable only by Sarah <-> @oasis
    const sarahDms = room.readDirectMessages(sarah, sarah.peerId, '@oasis');
    expect(sarahDms).toHaveLength(1);
    expect(sarahDms[0].whisperCapUsd).toBe(550);
    room.destroy();
  });

  it('masks +surprise_element items from hidden recipients until reveal unlock', () => {
    const sunsetSail = CATALOG_ITEMS[0];
    const surprise = createSurprisePlan({
      itemId: sunsetSail.id,
      title: 'Anniversary Private Yacht Proposal',
      organizerId: 'user-maya',
      hiddenFromUserIds: ['user-alex'],
    });

    const visibleToAlex = filterVisibleForViewer(CATALOG_ITEMS.slice(0, 5), [surprise], 'user-alex');
    expect(visibleToAlex.some((i) => i.id === sunsetSail.id)).toBe(false);

    const visibleToMaya = filterVisibleForViewer(CATALOG_ITEMS.slice(0, 5), [surprise], 'user-maya');
    expect(visibleToMaya.some((i) => i.id === sunsetSail.id)).toBe(true);

    const revealed = revealSurprisePlan(surprise);
    const visibleToAlexAfterReveal = filterVisibleForViewer(CATALOG_ITEMS.slice(0, 5), [revealed], 'user-alex');
    expect(visibleToAlexAfterReveal.some((i) => i.id === sunsetSail.id)).toBe(true);
  });

  it('resolves group deadlocks via Cross-Day Fairness Ledger, Pareto Bridge, Split-and-Rejoin tracks, and Blind Ranked-Choice', () => {
    const ledger = new CrossDayFairnessLedger();
    ledger.recordDayOutcome(1, ['user-maya'], ['user-alex', 'peer-sarah']);
    const boosts = ledger.getTurnTakingBoosts();
    expect(boosts['user-alex']).toBeGreaterThan(0);
    expect(boosts['user-maya'] ?? 0).toBe(0);

    const resolution = resolveGroupDeadlock({
      campA: { label: 'Dawn Hikers', memberIds: ['user-maya', 'peer-marcus'], preferredTags: ['scenic', 'beach'] },
      campB: { label: 'Spa & Culinary', memberIds: ['user-alex', 'peer-sarah'], preferredTags: ['spa', 'luxury'] },
      catalog: CATALOG_ITEMS,
      fairnessBoosts: boosts,
    });

    expect(resolution.paretoBridgeItems.length).toBeGreaterThanOrEqual(1);
    expect(resolution.guideHighlightIds.length).toBe(resolution.paretoBridgeItems.length);
    expect(resolution.splitAndRejoin.trackA.channelId).toBe('#dawn-hike-crew');
    expect(resolution.splitAndRejoin.trackB.channelId).toBe('#spa-brunch-crew');
    expect(resolution.splitAndRejoin.durationHours).toBeGreaterThanOrEqual(2);
    expect(resolution.splitAndRejoin.durationHours).toBeLessThanOrEqual(4);
    expect(resolution.splitAndRejoin.reuniteAnchor.title.length).toBeGreaterThan(3);

    const candIds = resolution.rankedChoiceCandidateIds;
    expect(candIds.length).toBeGreaterThanOrEqual(2);
    const rc = evaluateRankedChoiceTieBreaker(
      {
        'user-maya': [candIds[0], candIds[1]],
        'user-alex': [candIds[1], candIds[0]],
        'peer-sarah': [candIds[1], candIds[0]],
      },
      candIds,
      boosts,
    );
    expect(rc.winnerId).toBe(candIds[1]);
  });

  it('converges multi-origin LAX/ORD/JFK/AUS legs within <=120m spread and computes exact 2BR/3BR Villa Bedroom Equity + Asymmetric Family Subsidies', () => {
    const conv = evaluateMultiOriginConvergence({
      destination: 'Maui, Hawaii',
      travelers: [
        { userId: 'maya', name: 'Maya', originIata: 'ORD' },
        { userId: 'alex', name: 'Alex', originIata: 'LAX' },
        { userId: 'sarah', name: 'Sarah', originIata: 'JFK' },
        { userId: 'marcus', name: 'Marcus', originIata: 'AUS' },
      ],
      maxSpreadMinutes: 120,
    });

    expect(conv.destIata).toBe('OGG');
    expect(conv.legs).toHaveLength(4);
    expect(conv.arrivalSpreadMinutes).toBeLessThanOrEqual(120);
    expect(conv.withinOptimalWindow).toBe(true);
    expect(conv.lod2bBadgeLabel).toMatch(/4\s*origins/i);

    const equity = computeVillaBedroomEquity({
      totalCostUsd: 4200,
      totalClubPoints: 5000,
      villaType: '3BR Villa',
      assignments: [
        { userId: 'parents', name: 'Parents (Sponsor)', roomTier: 'master_king', sponsorContributionUsd: 800 },
        { userId: 'couple-b', name: 'Couple B', roomTier: 'guest_queen' },
        { userId: 'student', name: 'Younger Sibling', roomTier: 'studio_lockoff', familySubsidyReceivedUsd: 250 },
      ],
    });

    expect(equity.sumPayableUsd).toBeCloseTo(4200, 2);
    expect(equity.sumClubPoints).toBe(5000);
    const parentShare = equity.shares.find((s) => s.userId === 'parents')!;
    const guestShare = equity.shares.find((s) => s.userId === 'couple-b')!;
    const studioShare = equity.shares.find((s) => s.userId === 'student')!;
    expect(parentShare.netPayableUsd).toBeGreaterThan(guestShare.netPayableUsd);
    expect(guestShare.netPayableUsd).toBeGreaterThan(studioShare.netPayableUsd);
  });
});
