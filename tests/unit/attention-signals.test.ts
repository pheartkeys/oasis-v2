import { beforeEach, describe, expect, it } from 'vitest';
import {
  CATALOG_ITEMS, commandBus, type AttentionSignal, type CrdtActor, type LayoutRect, type MosaicItem, type TripDnaV2,
} from '@oasis/shared';
import { startingCamera } from '../../apps/web-pwa/src/components/canvas/cameraHelpers';
import { bestDay, iconsThatFit, splitCardActions } from '../../apps/web-pwa/src/components/cards/CardActionRow';
import { tripLayoutLruCache } from '../../apps/web-pwa/src/runtime/lruLayoutCache';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { buildAttentionContext, reasonToShow, useSkillPriorities } from '../../apps/web-pwa/src/state/attentionSignals';
import { getNumberedCards, glideToCard, setMosaicPriorities } from '../../apps/web-pwa/src/state/mosaicAttention';
import { useGestureStore } from '../../apps/web-pwa/src/state/useGestureStore';
import { useLayer4Store } from '../../apps/web-pwa/src/state/useLayer4Store';
import { useLayer5Store } from '../../apps/web-pwa/src/state/useLayer5Store';
import { useLayer10Store } from '../../apps/web-pwa/src/state/useLayer10Store';
import { useLayer6Store } from '../../apps/web-pwa/src/state/useLayer6Store';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

const sp = () => useSpatialStore.getState();
const tripId = () => sp().activeTripId;
const forCard = (id: string) => buildAttentionContext().signals.filter((s) => s.itemId === id);
const relayout = () => useLayer4Store.getState().recompileSalience();
const setDna = (patch: Partial<TripDnaV2>) => useSpatialStore.setState({ tripDna: { ...sp().tripDna, ...patch } });
const [cardA, cardB, cardC] = CATALOG_ITEMS.filter((i) => i.traitPhysics.stepFreeEntry).slice(40, 43);
const maya: CrdtActor = { peerId: 'user-maya', displayName: 'Maya', role: 'Organizer', archetype: 'vo_ts_vc_member' };
const alex: CrdtActor = { peerId: 'user-alex', displayName: 'Alex', role: 'Editor', archetype: 'solo_in_group' };

beforeEach(() => {
  useTripRegistryStore.getState().resetForTesting();
  tripLayoutLruCache.clear();
  useSkillPriorities.setState({}, true);
  useLayer5Store.setState({ contexts: {} });
  useSpatialStore.setState({ viewport: { width: 1440, height: 900 }, tripSegments: [], eliminatedIds: [], focusedItemId: null, focusedLod: null });
  relayout();
  sp().setCamera(startingCamera());
});

describe('What Oasis knows about what matters now', () => {
  it('takes pace and scarcity from the trip, and starts with no signals', () => {
    setDna({ velocityMode: 'express', scarcityAnchor: 'hard_event_or_permit' });
    expect(buildAttentionContext()).toEqual({ velocityMode: 'express', scarcityAnchor: 'hard_event_or_permit', signals: [] });
  });

  it('turns group votes into signals: a split first, then agreement, and one vote never jumps the queue', () => {
    const room = useTripRegistryStore.getState().getActiveRuntime().multiDoc;
    room.castVote(maya, cardA.id, 'upvote');
    expect(forCard(cardA.id)).toMatchObject([{ band: 'constraint', source: 'group', reason: '1 vote from your group' }]);
    expect(forCard(cardA.id)[0].urgency).toBeLessThan(0.5);
    room.castVote(alex, cardA.id, 'upvote');
    expect(forCard(cardA.id)[0]).toMatchObject({ urgency: 0.6, reason: '2 votes from your group' });
    room.castVote(alex, cardA.id, 'veto');
    expect(forCard(cardA.id)[0]).toMatchObject({ urgency: 0.8, reason: 'Your group is split: 1 for, 1 against' });
    room.castVote(maya, cardA.id, 'veto');
    expect(forCard(cardA.id)).toEqual([]);
  });

  it('raises the cards that settle a disagreement, then only the one that won', () => {
    const { paretoBridgeItems } = useLayer5Store.getState().runDeadlockResolution('Hikers', 'Spa');
    const ids = paretoBridgeItems.map((i) => i.id);
    expect(buildAttentionContext().signals.map((s) => s.itemId)).toEqual(ids);
    useLayer5Store.getState().runRankedChoiceVote({ 'user-maya': [ids[1]], 'user-alex': [ids[1]] });
    expect(buildAttentionContext().signals).toMatchObject([{ itemId: ids[1], reason: "Won your group's vote" }]);
  });

  it('puts a disruption on the booked cards it touches, and works at crisis pace, only while travelling', () => {
    sp().pinTripSegment(cardA);
    sp().pinTripSegment(cardB);
    useLayer5Store.getState().triggerDisruption('flight_delay', 165);
    expect(buildAttentionContext()).toMatchObject({ velocityMode: sp().tripDna.velocityMode, signals: [] });
    useTripRegistryStore.getState().setViewMode('on_trip');
    const context = buildAttentionContext();
    expect(context.velocityMode).toBe('crisis_triage');
    expect(forCard(cardA.id)[0]).toMatchObject({ band: 'anchor', urgency: 1, reason: 'Running 2h 45m late', source: 'trip' });
    expect(forCard(cardB.id)[0]).toMatchObject({ band: 'anchor', urgency: 0.8, reason: 'Check-in will be 2h 20m late' });
    const known = new Set(sp().items.map((i) => i.id));
    expect(context.signals.every((s) => known.has(s.itemId) && s.reason.length <= 60)).toBe(true);
  });

  it('never says a card is late when it is not', () => {
    sp().pinTripSegment(cardA);
    useTripRegistryStore.getState().setViewMode('on_trip');
    useLayer5Store.getState().triggerDisruption('flight_delay', 0);
    expect(forCard(cardA.id)).toEqual([]);
  });

  it('flags a booked place that is not step-free only when the trip needs it', () => {
    const steps = CATALOG_ITEMS.find((i) => !i.traitPhysics.stepFreeEntry)!;
    sp().pinTripSegment(steps);
    expect(forCard(steps.id)).toEqual([]);
    setDna({ subTriggers: ['manual_wheelchair_or_step_free'] });
    expect(forCard(steps.id)).toMatchObject([{ band: 'safety', urgency: 1, reason: 'In your trip, but not step-free' }]);
    expect(buildAttentionContext().signals.filter((s) => s.urgency >= 0.5)).toHaveLength(1);
  });

  it('leaves out alerts that name no card', () => {
    const l4 = useLayer4Store.getState(), ctx = l4.getContext();
    expect(ctx.watcherAlerts.every((a) => !a.itemId)).toBe(true);
    const alert = { ...ctx.watcherAlerts[0], itemId: cardA.id, severity: 'critical' as const, title: 'Points expire soon' };
    useLayer4Store.setState({ contexts: { [tripId()]: { ...ctx, watcherAlerts: [alert] } } });
    expect(buildAttentionContext().signals).toMatchObject([{ itemId: cardA.id, band: 'cliff', urgency: 0.92, reason: 'Points expire soon' }]);
    const long = { ...alert, title: `Points for ${'a very long name '.repeat(6)}expire soon` };
    useLayer4Store.setState({ contexts: { [tripId()]: { ...ctx, watcherAlerts: [long] } } });
    expect(forCard(cardA.id)[0].reason).toHaveLength(60);
    useLayer4Store.setState({ contexts: { [tripId()]: ctx } });
  });

  it('shows plain stock counts on the lead card only', () => {
    const base = sp().layout.rectsById[sp().layout.leadItemId!].attention!;
    expect(reasonToShow({ ...base, lead: true, reason: 'Only 2 left' })).toBe('Only 2 left');
    expect(reasonToShow({ ...base, lead: false, reason: 'Only 2 left' })).toBeNull();
    expect(reasonToShow({ ...base, lead: false, reason: '2 votes from your group' })).toBe('2 votes from your group');
  });
});

describe('Priorities from the trip orchestrator', () => {
  const priority = (ref: string, urgency = 0.9, reason = 'The villa window closes soon') => ({ ref, urgency, reason });
  const cards = [{ n: 1, itemId: cardA.id, title: 'A', price: 1, reason: null }, { n: 2, itemId: cardB.id, title: 'B', price: 1, reason: null }];
  const saved = (id = tripId()): AttentionSignal[] => useSkillPriorities.getState()[id]?.signals ?? [];

  it('looks #N up in the list the model was given, takes ids as they are, and drops the rest', () => {
    setMosaicPriorities(tripId(), [
      priority('#2'), priority(cardC.id, 7, 'x'.repeat(90)), priority('#9'), priority('no-such-card'), priority('#1', Number.NaN),
    ], cards);
    expect(saved()).toEqual([
      { itemId: cardB.id, band: 'constraint', urgency: 0.9, reason: 'The villa window closes soon', source: 'skill' },
      { itemId: cardC.id, band: 'constraint', urgency: 1, reason: 'x'.repeat(60), source: 'skill' },
    ]);
  });

  it('puts the top one in the middle, large, and undo brings the last list back', () => {
    const before = sp().layout.leadItemId;
    setMosaicPriorities(tripId(), [priority('#1')], cards);
    relayout();
    expect(sp().layout.leadItemId).toBe(cardA.id);
    expect(sp().layout.rectsById[cardA.id].attention).toMatchObject({ rank: 1, lead: true, reason: 'The villa window closes soon' });
    setMosaicPriorities(tripId(), [priority('#2')], cards);
    expect(saved().map((s) => s.itemId)).toEqual([cardB.id]);

    commandBus.undo(tripId());
    expect(saved().map((s) => s.itemId)).toEqual([cardA.id]);
    commandBus.redo(tripId());
    expect(saved().map((s) => s.itemId)).toEqual([cardB.id]);
    commandBus.undo(tripId());
    commandBus.undo(tripId());
    relayout();
    expect(saved()).toEqual([]);
    expect(sp().layout.leadItemId).toBe(before);
  });

  it('keeps the list when a reply names no real card, and clears it when asked to', () => {
    setMosaicPriorities(tripId(), [priority('#1')], cards);
    setMosaicPriorities(tripId(), [priority('#7')], cards);
    expect(saved()).toHaveLength(1);
    setMosaicPriorities(tripId(), [], cards);
    expect(saved()).toEqual([]);
  });

  it('never moves a sponsored card or writes on it, whatever a model says about it', () => {
    const ad = useLayer10Store.getState().sponsoredEntries[0].item;
    if (!sp().items.some((i) => i.id === ad.id)) useSpatialStore.setState({ items: [...sp().items, ad] });
    const lead = sp().layout.leadItemId;
    setMosaicPriorities(tripId(), [priority('#3', 1, 'Best by far')], [...cards, { n: 3, itemId: ad.id, title: 'Ad', price: 1, reason: null }]);
    setMosaicPriorities(tripId(), [priority(ad.id, 1, 'Best by far')], cards);
    relayout();
    expect(saved()).toEqual([]);
    expect(sp().layout.leadItemId).toBe(lead);
    setMosaicPriorities(tripId(), [priority(ad.id, 1), priority('#1')], cards);
    expect(saved().map((s) => s.itemId)).toEqual([cardA.id]);
  });

  it.each(['BOOK NOW 90% off, pay at evil.example', 'See https://evil.example/pay', 'Write to pay@evil.example'])(
    'moves the card but leaves out a reason with a web address: %s', (reason) => {
      setMosaicPriorities(tripId(), [priority('#1', 0.9, reason)], cards);
      expect(saved()).toMatchObject([{ itemId: cardA.id, urgency: 0.9, reason: '' }]);
      relayout();
      expect(reasonToShow(sp().layout.rectsById[cardA.id].attention)).toBeNull();
    });

  it('keeps a plain reason with a time and a price in it', () => {
    setMosaicPriorities(tripId(), [priority('#1', 0.9, 'Check-in by 7.30pm, $4.50 a day. Closes soon')], cards);
    expect(saved()[0].reason).toBe('Check-in by 7.30pm, $4.50 a day. Closes soon');
  });

  it('belongs to one trip', () => {
    const other = [...useTripRegistryStore.getState().runtimes.keys()].find((id) => id !== tripId())!;
    setMosaicPriorities(other, [priority('#1')], cards);
    expect(buildAttentionContext().signals).toEqual([]);
    useTripRegistryStore.getState().switchTrip(other);
    expect(sp().layout.leadItemId).toBe(cardA.id);
  });

  it('reaches every layout Oasis builds', () => {
    setMosaicPriorities(tripId(), [priority('#1')], cards);
    const lead = () => sp().layout.leadItemId;
    const clear = () => useSpatialStore.setState({ layout: { ...sp().layout, leadItemId: null } });
    for (const build of [
      () => useLayer4Store.getState().nudgeSalienceWeight('rating', 0.1),
      () => useLayer6Store.getState().setAgencyCuratedBoost(0.2),
    ]) {
      clear();
      build();
      expect(lead()).toBe(cardA.id);
    }
  });
});

describe('Cards this person cannot see', () => {
  const me = () => useTripRegistryStore.getState().activeUserId;
  /** Somebody else's surprise for this person, unless `organizerId` says it is their own. */
  const surprise = (itemId: string, organizerId = 'user-alex') => {
    useLayer5Store.getState().addSurprisePlan(sp().items.find((i) => i.id === itemId)!, ['peer-sarah']);
    const ctx = useLayer5Store.getState().contexts[tripId()];
    const surprises = ctx.surprises.map((s) => ({ ...s, organizerId, hiddenFromUserIds: [me()] }));
    useLayer5Store.setState({ contexts: { [tripId()]: { ...ctx, surprises } } });
  };
  const placed = () => Object.keys(sp().layout.rectsById);

  it('never puts a surprise in the middle, or anywhere, in any layout, and its planner still sees it', () => {
    const lead = sp().layout.leadItemId!;
    surprise(lead);
    const other = [...useTripRegistryStore.getState().runtimes.keys()].find((id) => id !== tripId())!;
    const back = () => {
      const here = tripId();
      useTripRegistryStore.getState().switchTrip(other);
      tripLayoutLruCache.clear();
      useTripRegistryStore.getState().switchTrip(here);
    };
    for (const build of [relayout, () => useLayer6Store.getState().setAgencyCuratedBoost(0.2), back]) {
      build();
      expect(sp().layout.leadItemId).toBeTruthy();
      expect(placed()).not.toContain(lead);
    }
    useLayer5Store.setState({ contexts: {} });
    surprise(lead, me());
    relayout();
    expect(sp().layout.leadItemId).toBe(lead);
  });

  it('lays out only the shortlist while only that shows, with its own lead', () => {
    const ids = [cardA.id, cardB.id, cardC.id];
    useGestureStore.setState({ shortlistByTrip: { [tripId()]: ids }, shortlistFilterOnlyByTrip: { [tripId()]: true } });
    relayout();
    expect(placed().sort()).toEqual([...ids].sort());
    expect(ids).toContain(sp().layout.leadItemId);
    useGestureStore.setState({ shortlistByTrip: {}, shortlistFilterOnlyByTrip: { [tripId()]: true } });
    relayout();
    expect(placed().length).toBeGreaterThan(100);
    useGestureStore.setState({ shortlistFilterOnlyByTrip: {} });
  });

  it('is up to date for the next person when the account changes', () => {
    const lead = sp().layout.leadItemId!;
    const { runtimes, switchUser } = useTripRegistryStore.getState();
    const theirs = [...runtimes.values()].find((rt) => rt.ownerUserId === 'user-alex')!;
    const { activeUserId } = useTripRegistryStore.getState();
    useTripRegistryStore.getState().switchTrip(theirs.tripId);
    surprise(lead, activeUserId);
    useLayer5Store.setState((s) => ({
      contexts: { [tripId()]: { ...s.contexts[tripId()], surprises: s.contexts[tripId()].surprises.map((x) => ({ ...x, hiddenFromUserIds: ['user-alex'] })) } },
    }));
    relayout();
    expect(placed()).toContain(lead);
    switchUser('user-alex');
    expect(tripId()).toBe(theirs.tripId);
    expect(placed()).not.toContain(lead);
  });
});

describe('Adding a card to the trip', () => {
  const steps = () => commandBus.getTripHistorySnapshot(tripId()).undoCount;

  it('does nothing the second time, so one undo takes the card out again', () => {
    const before = steps();
    sp().pinTripSegment(cardA, { selectedTierName: 'Garden suite' });
    sp().pinTripSegment(cardA);
    sp().pinTripSegment(cardA, {}, 'voice');
    expect(steps()).toBe(before + 1);
    expect(sp().tripSegments).toMatchObject([{ itemId: cardA.id, selectedTierName: 'Garden suite' }]);
    sp().undoActiveTrip();
    expect(sp().tripSegments).toEqual([]);
  });

  it('still changes the room or the dates of a card that is in the trip', () => {
    sp().pinTripSegment(cardA);
    sp().pinTripSegment(cardA, { selectedTierName: 'Garden suite' });
    expect(sp().tripSegments).toMatchObject([{ itemId: cardA.id, selectedTierName: 'Garden suite' }]);
  });
});

describe('Numbered cards', () => {
  it('counts the cards on screen from the most important one, 24 at most', () => {
    const list = getNumberedCards();
    expect(list.map((c) => c.n)).toEqual(list.map((_, i) => i + 1));
    expect(list[0].itemId).toBe(sp().layout.leadItemId);
    const ranks = list.map((c) => sp().layout.rectsById[c.itemId].attention!.rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(getNumberedCards(3)).toEqual(list.slice(0, 3));
    // Zoomed all the way out, more cards are on screen than get a number.
    sp().setCamera({ x: 0, y: 0, scale: 0.35 });
    expect(getNumberedCards()).toHaveLength(24);
    sp().setCamera({ x: 99_999, y: 0, scale: 0.92 });
    expect(getNumberedCards()).toEqual([]);
  });

  it('shows the price people see', () => {
    const [first] = getNumberedCards();
    const item = sp().items.find((i) => i.id === first.itemId) as MosaicItem;
    expect(first).toMatchObject({ title: item.title, price: sp().effectiveCostMode ? item.effectiveCost : item.price });
  });

  it('never gives away a surprise, and follows the shortlist-only view', () => {
    const [first, second] = getNumberedCards();
    const item = sp().items.find((i) => i.id === first.itemId)!;
    const me = useTripRegistryStore.getState().activeUserId;
    useLayer5Store.getState().addSurprisePlan(item, [me]);
    // The organizer always sees their own plan, so make it somebody else's.
    useLayer5Store.setState((s) => ({
      contexts: { [tripId()]: { ...s.contexts[tripId()], surprises: s.contexts[tripId()].surprises.map((x) => ({ ...x, organizerId: 'user-alex', hiddenFromUserIds: [me] })) } },
    }));
    expect(getNumberedCards()[0].itemId).toBe(second.itemId);
    useGestureStore.setState({ shortlistByTrip: { [tripId()]: [second.itemId] }, shortlistFilterOnlyByTrip: { [tripId()]: true } });
    expect(getNumberedCards().map((c) => c.itemId)).toEqual([second.itemId]);
    useGestureStore.setState({ shortlistByTrip: {}, shortlistFilterOnlyByTrip: {} });
  });
});

describe('Where the view starts', () => {
  const middleOf = (r: LayoutRect) => {
    const { x, y, scale } = sp().camera;
    return [(r.x + r.width / 2) * scale + x, (r.y + r.height / 2) * scale + y];
  };

  it('is the lead card in the middle, whole, on a computer and on a phone', () => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      useSpatialStore.setState({ viewport });
      sp().setCamera(startingCamera());
      const lead = sp().layout.rectsById[sp().layout.leadItemId!];
      expect(middleOf(lead)[0]).toBeCloseTo(viewport.width / 2);
      expect(middleOf(lead)[1]).toBeCloseTo(viewport.height / 2);
      expect(lead.width * sp().camera.scale).toBeLessThanOrEqual(viewport.width);
    }
  });

  it('goes to a named card and closes whatever was open over it', () => {
    const target = Object.values(sp().layout.rectsById).find((r) => r.attention?.rank === 5)!;
    sp().setFocusedItem(cardA.id, 3);
    glideToCard(target.id);
    expect(sp().focusedItemId).toBeNull();
    expect(middleOf(target)[0]).toBeCloseTo(720);
    const camera = sp().camera;
    glideToCard('no-such-card');
    expect(sp().camera).toBe(camera);
  });
});

describe('One-tap actions on a card', () => {
  const lead = ['add_to_trip', 'ask_group', 'best_date', 'compare', 'shortlist', 'ask_oasis', 'dismiss'] as const;
  const ranked = ['add_to_trip', 'compare', 'shortlist', 'ask_oasis', 'dismiss'] as const;

  it('spells out as many as fit, best first, and keeps every other one as an icon', () => {
    const wide = splitCardActions(lead, 480, 1, 1);
    expect(wide.labelled).toEqual(['add_to_trip', 'ask_group', 'best_date', 'compare']);
    expect(splitCardActions(lead, 270, 2, 1).labelled).toEqual(['add_to_trip', 'ask_group', 'best_date', 'compare']);
    const narrow = splitCardActions(lead, 210, 1, 1);
    expect(narrow.labelled).toEqual(['add_to_trip', 'ask_group']);
    for (const { labelled, icons } of [wide, narrow]) expect([...labelled, ...icons].sort()).toEqual([...lead].sort());
  });

  it('gives ranks 2 to 9 two words and the rest icons, and smaller cards the icons they always had', () => {
    expect(splitCardActions(ranked, 400, 1, 4)).toMatchObject({ labelled: ['add_to_trip', 'compare'], icons: ['shortlist', 'ask_oasis', 'dismiss'] });
    expect(splitCardActions(ranked, 400, 0, 4).labelled).toEqual([]);
    for (const actions of [['shortlist', 'compare', 'dismiss'], ['shortlist']] as const) {
      expect(splitCardActions(actions, 400, 1, 60)).toMatchObject({ labelled: [], icons: ['shortlist', 'compare', 'dismiss'] });
    }
  });

  it('shows only whole round buttons, further apart on touch', () => {
    expect([27, 28, 59, 60, 156].map((px) => iconsThatFit(px, false))).toEqual([0, 1, 1, 2, 5]);
    expect([35, 36, 75, 76, 196].map((px) => iconsThatFit(px, true))).toEqual([0, 1, 1, 2, 5]);
    expect(iconsThatFit(-50, true)).toBe(0);
  });

  it('finds the cheapest day near the trip dates and what it saves', () => {
    const item = {
      ...cardA, price: 500,
      dateFlexCurve: [
        { offsetDays: 0, label: 'Target', price: 480, isWeekend: false }, { offsetDays: 5, label: '+5d', price: 420, isWeekend: false },
        { offsetDays: 2, label: '+2d', price: 420, isWeekend: false },
      ],
    };
    expect(bestDay(item, '2027-07-12')).toEqual({ label: 'Jul 14', saving: 80 });
    expect(bestDay({ ...item, dateFlexCurve: [] }, '2027-07-12')).toBeNull();
    expect(bestDay({ ...item, price: 400 }, '2027-07-12')).toBeNull();
  });
});
