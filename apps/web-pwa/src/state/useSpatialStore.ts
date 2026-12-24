import { create } from 'zustand';
import {
  buildMicroQuantileTreemap,
  CATALOG_ITEMS,
  commandBus,
  createDefaultSaliencePolicy,
  createDefaultTripDnaV2,
  sealEnclaveSanitizedPolicy,
  type AxisKey,
  type CameraState,
  type CommandSource,
  type EnclaveSanitizedPolicy,
  type LodStage,
  type MosaicDensity,
  type MosaicItem,
  type SalienceDimensionKey,
  type SearchFilters,
  type SearchMode,
  type TreemapLayoutResult,
  type TripDnaV2,
  type TripSegment,
  type ViewportSize,
  type VillaLayoutType,
} from '@oasis/shared';

export interface ZoomDetentUiState {
  progress: number;
  label: string | null;
  cursorX: number;
  cursorY: number;
}
const DEFAULT_FILTERS: SearchFilters = {
  query: '',
  verticals: [],
  rings: [],
  maxPrice: null,
  onlyStepFree: false,
  onlyCabinPetOk: false,
  onlyFastWifi: false,
  onlyRefundable: false,
};

const initialDna = createDefaultTripDnaV2();
const initialPolicy = createDefaultSaliencePolicy();
const initialLayout = buildMicroQuantileTreemap({
  requestId: 1,
  items: CATALOG_ITEMS,
  xAxis: 'price',
  yAxis: 'rating',
  effectiveCostMode: true,
  searchMode: 'reflow', constitution: initialDna.tripConstitution,
  attention: { velocityMode: initialDna.velocityMode, scarcityAnchor: initialDna.scarcityAnchor, signals: [] },
  saliencePolicy: initialPolicy,
});

export interface SpatialStoreState {
  activeTripId: string;
  items: readonly MosaicItem[];
  tripDna: TripDnaV2;
  saliencePolicy: EnclaveSanitizedPolicy;
  layout: TreemapLayoutResult;
  layoutRequestSeq: number;
  xAxis: AxisKey;
  yAxis: AxisKey;
  effectiveCostMode: boolean;
  searchMode: SearchMode;
  density: MosaicDensity;
  filters: SearchFilters;
  eliminatedIds: string[];
  camera: CameraState;
  committedScale: number;
  maxGridScale: number;
  lodStage: LodStage;
  viewport: ViewportSize;
  compareTrayIds: string[];
  compareOverlayOpen: boolean;
  compareItemIds: string[];
  focusedItemId: string | null;
  focusedLod: 3 | 4 | null;
  zoomDetent: ZoomDetentUiState;
  tripSegments: TripSegment[];
  tripDates: { checkIn: string; checkOut: string };
  sidePanel: 'trips' | 'trip' | 'shortlist' | 'tools' | null;
  historyRevision: number;
  lastToast: string | null;

  setLayout: (layout: TreemapLayoutResult) => void;
  setDensity: (density: MosaicDensity) => void;
  setCamera: (camera: CameraState) => void;
  setCommittedScale: (scale: number) => void;
  setMaxGridScale: (scale: number) => void;
  setLodStage: (stage: LodStage) => void;
  setViewport: (vp: ViewportSize) => void;
  setZoomDetent: (detent: ZoomDetentUiState) => void;
  setSidePanel: (panel: SpatialStoreState['sidePanel']) => void;
  setToast: (msg: string | null) => void;
  setAxes: (xAxis: AxisKey, yAxis: AxisKey, source?: CommandSource) => void;
  toggleEffectiveCostMode: (source?: CommandSource) => void;
  setSearchMode: (mode: SearchMode, source?: CommandSource) => void;
  updateFilters: (patch: Partial<SearchFilters>, source?: CommandSource) => void;
  resetFilters: (source?: CommandSource) => void;
  eliminateItem: (itemId: string, source?: CommandSource) => void;
  nudgeSalienceDimension: (dim: SalienceDimensionKey, delta: number, source?: CommandSource) => void;
  toggleCompareTrayItem: (itemId: string) => void;
  openCompareOverlay: (itemIds: string[]) => void;
  closeCompareOverlay: () => void;
  swapCompareItem: (slotIndex: number, nextItemId: string) => void;
  setFocusedItem: (itemId: string | null, lod: 3 | 4 | null) => void;
  pinTripSegment: (
    item: MosaicItem,
    opts?: {
      checkIn?: string;
      checkOut?: string;
      guests?: number;
      selectedTierName?: string;
      selectedVillaLayout?: VillaLayoutType;
      refundable?: boolean;
      price?: number;
    },
    source?: CommandSource,
  ) => void;
  unpinTripSegment: (segmentId: string, source?: CommandSource) => void;
  undoActiveTrip: () => void;
  redoActiveTrip: () => void;
}
export const useSpatialStore = create<SpatialStoreState>((set, get) => ({
  activeTripId: 'trip-maui-villa',
  items: CATALOG_ITEMS,
  tripDna: initialDna,
  saliencePolicy: initialPolicy,
  layout: initialLayout,
  layoutRequestSeq: 1,
  xAxis: 'price',
  yAxis: 'rating',
  effectiveCostMode: true,
  searchMode: 'reflow',
  density: 'balanced',
  filters: { ...DEFAULT_FILTERS },
  eliminatedIds: [],
  camera: { x: -1200, y: -900, scale: 0.92 },
  committedScale: 0.92,
  maxGridScale: 1.95,
  lodStage: 'LOD 1',
  viewport: {
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  },
  compareTrayIds: [],
  compareOverlayOpen: false,
  compareItemIds: [],
  focusedItemId: null,
  focusedLod: null,
  zoomDetent: { progress: 0, label: null, cursorX: 0, cursorY: 0 },
  tripSegments: [],
  tripDates: { checkIn: '2027-07-12', checkOut: '2027-07-19' },
  sidePanel: null,
  historyRevision: 0,
  lastToast: null,

  setLayout: (layout) => set({ layout }),
  setDensity: (density) => set({ density }),
  setCamera: (camera) => set({ camera }),
  setCommittedScale: (committedScale) => set({ committedScale }),
  setMaxGridScale: (maxGridScale) => set({ maxGridScale }),
  setLodStage: (lodStage) => set({ lodStage }),
  setViewport: (viewport) => set({ viewport }),
  setZoomDetent: (zoomDetent) => set({ zoomDetent }),
  setSidePanel: (sidePanel) => set({ sidePanel }),
  setToast: (lastToast) => set({ lastToast }),

  setAxes: (nextX, nextY, source = 'human') => {
    const { activeTripId, xAxis: prevX, yAxis: prevY } = get();
    if (prevX === nextX && prevY === nextY) return;
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'axis_swap',
      label: `Axes ${nextX} × ${nextY}`,
      apply: () => set((s) => ({ xAxis: nextX, yAxis: nextY, historyRevision: s.historyRevision + 1 })),
      revert: () => set((s) => ({ xAxis: prevX, yAxis: prevY, historyRevision: s.historyRevision + 1 })),
    });
  },

  toggleEffectiveCostMode: (source = 'human') => {
    const { activeTripId, effectiveCostMode: prev } = get();
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'axis_swap',
      label: prev ? 'Retail Price Axis' : 'Effective Cost Axis',
      apply: () => set((s) => ({ effectiveCostMode: !prev, historyRevision: s.historyRevision + 1 })),
      revert: () => set((s) => ({ effectiveCostMode: prev, historyRevision: s.historyRevision + 1 })),
    });
  },

  setSearchMode: (nextMode, source = 'human') => {
    const { activeTripId, searchMode: prev } = get();
    if (prev === nextMode) return;
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'filter_edit',
      label: `Search mode: ${nextMode}`,
      apply: () => set((s) => ({ searchMode: nextMode, historyRevision: s.historyRevision + 1 })),
      revert: () => set((s) => ({ searchMode: prev, historyRevision: s.historyRevision + 1 })),
    });
  },

  updateFilters: (patch, source = 'human') => {
    const { activeTripId, filters: prev } = get();
    const next: SearchFilters = { ...prev, ...patch };
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'filter_edit',
      label: 'Update filters',
      apply: () => set((s) => ({ filters: next, historyRevision: s.historyRevision + 1 })),
      revert: () => set((s) => ({ filters: prev, historyRevision: s.historyRevision + 1 })),
    });
  },

  resetFilters: (source = 'human') => {
    const { activeTripId, filters: prev, eliminatedIds: prevElim } = get();
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'filter_edit',
      label: 'Reset filters',
      apply: () =>
        set((s) => ({
          filters: { ...DEFAULT_FILTERS },
          eliminatedIds: [],
          historyRevision: s.historyRevision + 1,
        })),
      revert: () =>
        set((s) => ({
          filters: prev,
          eliminatedIds: prevElim,
          historyRevision: s.historyRevision + 1,
        })),
    });
  },

  eliminateItem: (itemId, source = 'human') => {
    const { activeTripId, eliminatedIds: prev } = get();
    if (prev.includes(itemId)) return;
    const next = [...prev, itemId];
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'card_elimination',
      label: 'Dismiss card',
      apply: () =>
        set((s) => ({
          eliminatedIds: next,
          compareTrayIds: s.compareTrayIds.filter((id) => id !== itemId),
          lastToast: 'Removed. Press ⌘Z to bring it back',
          historyRevision: s.historyRevision + 1,
        })),
      revert: () =>
        set((s) => ({
          eliminatedIds: prev,
          lastToast: 'It is back',
          historyRevision: s.historyRevision + 1,
        })),
    });
  },

  nudgeSalienceDimension: (dim, delta, source = 'human') => {
    const { activeTripId, saliencePolicy: prev } = get();
    const nextVal = Math.max(0.1, Math.min(2.2, Number((prev.featureWeights[dim] + delta).toFixed(3))));
    const next = sealEnclaveSanitizedPolicy({
      ...prev,
      version: prev.version + 1,
      featureWeights: { ...prev.featureWeights, [dim]: nextVal },
    });
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'salience_nudge',
      label: `${delta > 0 ? 'Boost' : 'Lower'} ${dim}`,
      apply: () => set((s) => ({ saliencePolicy: next, historyRevision: s.historyRevision + 1 })),
      revert: () => set((s) => ({ saliencePolicy: prev, historyRevision: s.historyRevision + 1 })),
    });
  },

  toggleCompareTrayItem: (itemId) =>
    set((s) => {
      if (s.compareTrayIds.includes(itemId)) {
        return { compareTrayIds: s.compareTrayIds.filter((id) => id !== itemId) };
      }
      return { compareTrayIds: [...s.compareTrayIds.slice(-2), itemId] };
    }),

  openCompareOverlay: (itemIds) => {
    const unique = Array.from(new Set(itemIds)).slice(0, 3);
    if (unique.length < 2) return;
    set({
      compareItemIds: unique,
      compareOverlayOpen: true,
      focusedItemId: null,
      focusedLod: null,
      lodStage: 'LOD 3',
      zoomDetent: { progress: 0, label: null, cursorX: 0, cursorY: 0 },
    });
  },

  closeCompareOverlay: () =>
    set({
      compareOverlayOpen: false,
      lodStage: 'LOD 2B',
      zoomDetent: { progress: 0, label: null, cursorX: 0, cursorY: 0 },
    }),

  swapCompareItem: (slotIndex, nextItemId) =>
    set((s) => {
      const next = [...s.compareItemIds];
      if (slotIndex >= 0 && slotIndex < next.length && !next.includes(nextItemId)) {
        next[slotIndex] = nextItemId;
      }
      return { compareItemIds: next };
    }),

  setFocusedItem: (itemId, lod) =>
    set((s) => ({
      focusedItemId: itemId,
      focusedLod: itemId ? lod : null,
      compareOverlayOpen: itemId ? false : s.compareOverlayOpen,
      lodStage: itemId ? (lod === 4 ? 'LOD 4' : 'LOD 3') : 'LOD 2B',
      zoomDetent: { progress: 0, label: null, cursorX: 0, cursorY: 0 },
    })),

  pinTripSegment: (item, opts, source = 'human') => {
    const { activeTripId, tripSegments: prev } = get();
    // Already in the trip, and nothing new was chosen: nothing to do, so nothing to undo.
    if (prev.some((s) => s.itemId === item.id) && Object.values(opts ?? {}).every((v) => v === undefined)) return set({ lastToast: `${item.title} is already in your trip` });
    const segment: TripSegment = {
      id: `seg-${item.id}-${Date.now()}`,
      tripId: activeTripId,
      itemId: item.id,
      title: item.title,
      vertical: item.vertical,
      ring: item.ring,
      location: item.location,
      checkIn: opts?.checkIn ?? get().tripDates.checkIn,
      checkOut: opts?.checkOut ?? get().tripDates.checkOut,
      guests: opts?.guests ?? Math.min(4, item.specs.maxGuests),
      price: opts?.price ?? item.price,
      effectiveCost: item.effectiveCost,
      selectedTierName: opts?.selectedTierName ?? item.specs.tiers[0]?.name ?? 'Standard Rate',
      selectedVillaLayout: opts?.selectedVillaLayout,
      refundable: opts?.refundable ?? item.specs.refundable,
      pinnedAt: Date.now(),
    };
    const next = [...prev.filter((s) => s.itemId !== item.id), segment];
    commandBus.dispatchTransaction({
      tripId: activeTripId, source, kind: 'trip_dock_pin',
      label: `Pin ${item.title}`,
      apply: () =>
        set((s) => ({
          tripSegments: next,
          sidePanel: 'trip',
          lastToast: `Added ${item.title} to your trip`,
          historyRevision: s.historyRevision + 1,
        })),
      revert: () =>
        set((s) => ({
          tripSegments: prev,
          lastToast: `Removed ${item.title} from your trip`,
          historyRevision: s.historyRevision + 1,
        })),
    });
  },

  unpinTripSegment: (segmentId, source = 'human') => {
    const { activeTripId, tripSegments: prev } = get();
    const removed = prev.find((s) => s.id === segmentId);
    if (!removed) return;
    const next = prev.filter((s) => s.id !== segmentId);
    commandBus.dispatchTransaction({
      tripId: activeTripId,
      source,
      kind: 'trip_dock_unpin',
      label: `Unpin ${removed.title}`,
      apply: () => set((s) => ({ tripSegments: next, historyRevision: s.historyRevision + 1 })),
      revert: () => set((s) => ({ tripSegments: prev, historyRevision: s.historyRevision + 1 })),
    });
  },

  undoActiveTrip: () => {
    const tx = commandBus.undo(get().activeTripId);
    if (tx) set({ lastToast: `Undid: ${tx.label}` });
  },

  redoActiveTrip: () => {
    const tx = commandBus.redo(get().activeTripId);
    if (tx) set({ lastToast: `Redid: ${tx.label}` });
  },
}));
