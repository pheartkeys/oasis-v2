import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_USER_ARCHETYPES,
  allocateCardWidgets,
  CATALOG_ITEMS,
  createDefaultSaliencePolicy,
  getArchetypeProfile,
} from '@oasis/shared';
import { tripLayoutLruCache } from '../../apps/web-pwa/src/runtime/lruLayoutCache';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

describe('Keyed Multi-Trip Concurrent Runtimes, 7 Archetypes, LRU Cache & Scenario Branches', () => {
  beforeEach(() => {
    useTripRegistryStore.getState().resetForTesting();
  });

  it('supports all 7 standardized UserArchetypeId profiles and knapsack boosts with zero overflow', () => {
    const mvcVilla = CATALOG_ITEMS.find((i) => i.ring === 1 && i.aboundVilla)!;
    const policy = createDefaultSaliencePolicy();

    expect(ALL_USER_ARCHETYPES.length).toBe(7);
    for (const archId of ALL_USER_ARCHETYPES) {
      useTripRegistryStore.getState().setActiveArchetype(archId);
      expect(useTripRegistryStore.getState().activeArchetype).toBe(archId);
      const profile = getArchetypeProfile(archId);
      expect(profile.id).toBe(archId);

      const alloc = allocateCardWidgets(420, 340, 'LOD 2B', mvcVilla, policy, { archetypeId: archId });
      expect(alloc.usedHeightPx).toBeLessThanOrEqual(alloc.usableHeightPx);
      expect(alloc.widgets.length).toBeGreaterThan(0);
    }

    // VO Member strongly surfaces MvcSplitStayPill on Ring 1 Villa
    const voAlloc = allocateCardWidgets(420, 340, 'LOD 2B', mvcVilla, policy, {
      archetypeId: 'vo_ts_vc_member',
    });
    expect(voAlloc.widgetIds.has('MvcSplitStayPill')).toBe(true);
    expect(getArchetypeProfile('travel_agent').permissions.canViewAdvisorBackstage).toBe(true);
    expect(getArchetypeProfile('travel_coordinator').permissions.canViewAdvisorBackstage).toBe(false);
    expect(getArchetypeProfile('travel_coordinator').permissions.suppressCommissionTerminology).toBe(true);
  });

  it('seeds 2 starter trips per user and isolates concurrent mutations on Trip B from active Trip A', () => {
    const reg = useTripRegistryStore.getState();
    const trips = reg.getTripsForActiveUser();
    expect(trips.length).toBe(2);
    expect(trips.map((t) => t.title)).toEqual([
      'Maui Villa & Island Hop',
      'Tokyo Bleisure Sprint',
    ]);

    const tripA = trips[0];
    const tripB = trips[1];
    expect(useTripRegistryStore.getState().activeTripId).toBe(tripA.tripId);

    const tripASegmentsBefore = useSpatialStore.getState().tripSegments.length;
    const bonusItem = CATALOG_ITEMS.find((i) => i.id === 'bonvoy-ritz-carlton-maui')!;

    // Mutate Trip B in the background (watcher alert + segment pin) while viewing Trip A
    reg.pushBackgroundWatcherAlert(tripB.tripId, {
      kind: 'price_drop',
      message: 'Tokyo suite dropped by $140/nt',
    });
    reg.pinSegmentOnTrip(tripB.tripId, bonusItem);

    // Trip A active view & runtime remain completely untouched
    expect(useTripRegistryStore.getState().activeTripId).toBe(tripA.tripId);
    expect(tripA.watcherAlerts.length).toBe(0);
    expect(useSpatialStore.getState().tripSegments.length).toBe(tripASegmentsBefore);

    // Trip B retained both live background mutations
    expect(tripB.watcherAlerts.length).toBe(1);
    expect(tripB.getActiveBranch().segments.some((s) => s.itemId === bonusItem.id)).toBe(true);

    // Switching to Trip B projects its updated state cleanly
    const sw = useTripRegistryStore.getState().switchTrip(tripB.tripId);
    expect(sw.switched).toBe(true);
    expect(useSpatialStore.getState().tripSegments.some((s) => s.itemId === bonusItem.id)).toBe(true);
  });

  it('enforces 3-trip hot LRU layout cache capacity, multi-trip CRUD, and reversible Delete Undo', () => {
    const reg = useTripRegistryStore.getState();
    const [t1, t2] = reg.getTripsForActiveUser();
    const t3 = reg.createTrip({ title: 'Zermatt Alpine Escape', destination: 'Zermatt, Switzerland' });
    const t4 = reg.createTrip({ title: 'Amalfi Yacht Charter', destination: 'Positano, Italy' });

    // Switch through all 4 trips -> LRU stays strictly capped at 3 entries
    reg.switchTrip(t1.tripId);
    reg.switchTrip(t2.tripId);
    reg.switchTrip(t3.tripId);
    reg.switchTrip(t4.tripId);

    const cachedIds = tripLayoutLruCache.keys();
    expect(cachedIds.length).toBe(3);
    expect(cachedIds).not.toContain(t1.tripId);
    expect(cachedIds).toContain(t4.tripId);

    // Switching back to cached t3 is a fast cache hit (< 16ms)
    const fastSwitch = useTripRegistryStore.getState().switchTrip(t3.tripId);
    expect(fastSwitch.switched).toBe(true);
    expect(fastSwitch.fromCache).toBe(true);
    expect(fastSwitch.durationMs).toBeLessThan(16);

    // Rename, duplicate, delete, and undo delete
    useTripRegistryStore.getState().updateTripMeta(t3.tripId, { title: 'Zermatt Ski Week' });
    expect(useTripRegistryStore.getState().runtimes.get(t3.tripId)?.title).toBe('Zermatt Ski Week');

    const dup = useTripRegistryStore.getState().duplicateTrip(t3.tripId);
    expect(dup?.title).toBe('Zermatt Ski Week (Copy)');

    expect(useTripRegistryStore.getState().deleteTrip(dup!.tripId)).toBe(true);
    expect(useTripRegistryStore.getState().runtimes.has(dup!.tripId)).toBe(false);

    expect(useTripRegistryStore.getState().undoDeleteTrip()).toBe(true);
    expect(useTripRegistryStore.getState().runtimes.has(dup!.tripId)).toBe(true);
  });

  it('supports itinerary Scenario Branch fork, compare, and reversible merge', () => {
    const reg = useTripRegistryStore.getState();
    const trip = reg.getActiveRuntime();
    const bridgeHotel = CATALOG_ITEMS.find((i) => i.id === 'bonvoy-ritz-carlton-maui')!;

    const branchB = reg.createBranch(trip.tripId, 'Branch B — Kapalua Bridge');
    expect(branchB).not.toBeNull();
    reg.pinSegmentOnTrip(trip.tripId, bridgeHotel, branchB!.branchId);

    const diff = useTripRegistryStore.getState().compareBranches(trip.tripId, 'main', branchB!.branchId);
    expect(diff).not.toBeNull();
    expect(diff!.onlyInB.some((s) => s.itemId === bridgeHotel.id)).toBe(true);
    expect(diff!.costDelta).toBe(bridgeHotel.effectiveCost);

    // Merge winning Branch B into main
    expect(useTripRegistryStore.getState().mergeBranch(trip.tripId, branchB!.branchId, 'main')).toBe(true);
    const mainAfter = trip.multiDoc.getPublicSnapshot().branches.main;
    expect(mainAfter.segments.some((s) => s.itemId === bridgeHotel.id)).toBe(true);

    // Reversible via per-trip Cmd+Z
    useSpatialStore.getState().undoActiveTrip();
    const mainReverted = trip.multiDoc.getPublicSnapshot().branches.main;
    expect(mainReverted.segments.some((s) => s.itemId === bridgeHotel.id)).toBe(false);
  });

  it('keeps cards added from the screen when you switch versions or trips', () => {
    const [maui, tokyo] = useTripRegistryStore.getState().getTripsForActiveUser();
    const hotel = CATALOG_ITEMS.find((i) => i.id === 'bonvoy-ritz-carlton-maui')!;
    const onScreen = () => useSpatialStore.getState().tripSegments.map((s) => s.itemId);
    const before = onScreen();

    useSpatialStore.getState().pinTripSegment(hotel);
    expect(maui.getActiveBranch().segments.map((s) => s.itemId)).toEqual([...before, hotel.id]);

    // A new version starts from what's on screen, and changing it leaves the main plan alone.
    const version = useTripRegistryStore.getState().createBranch(maui.tripId, 'Version B')!;
    expect(onScreen()).toEqual([...before, hotel.id]);
    useSpatialStore.getState().unpinTripSegment(useSpatialStore.getState().tripSegments.at(-1)!.id);
    useTripRegistryStore.getState().switchBranch(maui.tripId, 'main');
    expect(onScreen()).toEqual([...before, hotel.id]);
    useTripRegistryStore.getState().switchBranch(maui.tripId, version.branchId);
    expect(onScreen()).toEqual(before);

    useTripRegistryStore.getState().switchBranch(maui.tripId, 'main');
    useTripRegistryStore.getState().switchTrip(tokyo.tripId);
    expect(tokyo.getActiveBranch().segments.some((s) => s.itemId === hotel.id)).toBe(false);
    useTripRegistryStore.getState().switchTrip(maui.tripId);
    expect(onScreen()).toEqual([...before, hotel.id]);
  });
});
