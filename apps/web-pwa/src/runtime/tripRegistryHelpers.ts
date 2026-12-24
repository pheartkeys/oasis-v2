import {
  buildMicroQuantileTreemap,
  CATALOG_ITEMS,
  type CrdtActor,
  type MosaicItem,
  type ScenarioBranchRecord,
  type TreemapLayoutResult,
  type TripSegment,
} from '@oasis/shared';
import { buildAttentionContext } from '../state/attentionSignals';
import { useGestureStore } from '../state/useGestureStore';
import { useSpatialStore } from '../state/useSpatialStore';
import { isHorizonItem, listHorizonBatches, withHorizon, type LayoutSettings } from '../hooks/horizonLayout';
import { tripLayoutLruCache } from './lruLayoutCache';
import { parseTripDates } from './tripDates';
import { TripRuntime, type ScenarioBranchComparison } from './tripRuntime';
import { buildStarterTripsForUser, DEMO_USER_ACCOUNTS } from './tripSeeds';

export function buildInitialRuntimes(): { runtimes: Map<string, TripRuntime>; firstTripId: string } {
  const runtimes = new Map<string, TripRuntime>();
  let firstTripId = '';
  for (const user of DEMO_USER_ACCOUNTS) {
    const actor: CrdtActor = { peerId: user.id, displayName: user.name, role: user.role, archetype: user.archetype };
    for (const seed of buildStarterTripsForUser(user)) {
      const rt = new TripRuntime(seed, actor);
      runtimes.set(rt.tripId, rt);
      if (!firstTripId && user.id === DEMO_USER_ACCOUNTS[0].id) firstTripId = rt.tripId;
    }
  }
  return { runtimes, firstTripId };
}

export function saveActiveSpatialState(rt: TripRuntime | undefined): void {
  if (!rt) return;
  const sp = useSpatialStore.getState();
  rt.xAxis = sp.xAxis;
  rt.yAxis = sp.yAxis;
  rt.effectiveCostMode = sp.effectiveCostMode;
  rt.searchMode = sp.searchMode;
  rt.filters = { ...sp.filters };
  rt.eliminatedIds = [...sp.eliminatedIds];
  rt.camera = { ...sp.camera };
  rt.committedScale = sp.committedScale;
  rt.lodStage = sp.lodStage;
  rt.saliencePolicy = sp.saliencePolicy;
  rt.horizonItems = sp.items.filter(isHorizonItem);
  rt.shortlistIds = [...useGestureStore.getState().getShortlistIds(rt.tripId)];
  tripLayoutLruCache.set(rt.tripId, sp.layout);
}

export function projectRuntime(rt: TripRuntime): { fromCache: boolean } {
  const cached = tripLayoutLruCache.get(rt.tripId);
  const { items, density } = useSpatialStore.getState();
  const settings: LayoutSettings = {
    xAxis: rt.xAxis,
    yAxis: rt.yAxis,
    effectiveCostMode: rt.effectiveCostMode,
    searchMode: rt.searchMode,
    filters: rt.partnerScope === 'member_portfolio_only' ? { ...rt.filters, rings: [1, 2] } : rt.filters,
    eliminatedIds: rt.eliminatedIds,
    constitution: rt.tripDna.tripConstitution,
    saliencePolicy: rt.saliencePolicy,
    attention: buildAttentionContext({ activeTripId: rt.tripId, tripDna: rt.tripDna, items, tripSegments: rt.getActiveBranch().segments }),
    density,
  };
  const layout: TreemapLayoutResult =
    cached ??
    withHorizon(
      buildMicroQuantileTreemap({ ...settings, requestId: Date.now(), items: CATALOG_ITEMS }),
      listHorizonBatches(rt.horizonItems),
      settings,
    );
  if (!cached) tripLayoutLruCache.set(rt.tripId, layout);

  useSpatialStore.setState({
    activeTripId: rt.tripId,
    // Cards loaded past the edge belong to one trip; everything else in the catalog is shared.
    items: rt.horizonItems.length > 0 || items.some(isHorizonItem)
      ? [...items.filter((i) => !isHorizonItem(i)), ...rt.horizonItems]
      : items,
    tripDates: parseTripDates(rt.dates),
    tripDna: rt.tripDna,
    saliencePolicy: rt.saliencePolicy,
    layout,
    xAxis: rt.xAxis,
    yAxis: rt.yAxis,
    effectiveCostMode: rt.effectiveCostMode,
    searchMode: rt.searchMode,
    filters: { ...rt.filters },
    eliminatedIds: [...rt.eliminatedIds],
    camera: { ...rt.camera },
    committedScale: rt.committedScale,
    lodStage: rt.lodStage,
    tripSegments: [...rt.getActiveBranch().segments],
    focusedItemId: null,
    focusedLod: null,
    compareOverlayOpen: false,
  });
  const pubShortlist = rt.multiDoc.getPublicSnapshot().shortlistIds;
  const mergedShortlist = rt.shortlistIds.length > 0 ? rt.shortlistIds : pubShortlist;
  useGestureStore.getState().syncTripShortlistFromRuntime(rt.tripId, mergedShortlist);
  return { fromCache: Boolean(cached) };
}

export function diffScenarioBranches(
  branchA: ScenarioBranchRecord,
  branchB: ScenarioBranchRecord,
): ScenarioBranchComparison {
  const aIds = new Set(branchA.segments.map((x) => x.itemId));
  const bIds = new Set(branchB.segments.map((x) => x.itemId));
  const netCostA = branchA.segments.reduce((sum, x) => sum + x.effectiveCost, 0);
  const netCostB = branchB.segments.reduce((sum, x) => sum + x.effectiveCost, 0);
  return {
    branchA,
    branchB,
    sharedItemIds: [...aIds].filter((id) => bIds.has(id)),
    onlyInA: branchA.segments.filter((x) => !bIds.has(x.itemId)),
    onlyInB: branchB.segments.filter((x) => !aIds.has(x.itemId)),
    netCostA,
    netCostB,
    costDelta: netCostB - netCostA,
  };
}

export function createSegmentForItem(tripId: string, item: MosaicItem): TripSegment {
  return {
    id: `seg-${tripId}-${item.id}-${Date.now()}`,
    tripId,
    itemId: item.id,
    title: item.title,
    vertical: item.vertical,
    ring: item.ring,
    location: item.location,
    checkIn: '2027-07-12',
    checkOut: '2027-07-17',
    guests: Math.min(4, item.specs.maxGuests),
    price: item.price,
    effectiveCost: item.effectiveCost,
    selectedTierName: item.specs.tiers[0]?.name ?? 'Standard Rate',
    selectedVillaLayout: item.aboundVilla ? '1BR' : undefined,
    refundable: item.specs.refundable,
    pinnedAt: Date.now(),
  };
}
