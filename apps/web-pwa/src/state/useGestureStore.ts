import { create } from 'zustand';
import {
  commandBus,
  type CommandSource,
  type ComposerTargetId,
  type CrdtActor,
  type MosaicItem,
} from '@oasis/shared';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { useSpatialStore } from './useSpatialStore';

export interface ThreadDockUiState {
  open: boolean;
  draggingItem: MosaicItem | null;
  pointerX: number;
  pointerY: number;
  hoveredTarget: ComposerTargetId | null;
  pulsedTarget: ComposerTargetId | null;
}

export interface GestureStoreState {
  shortlistByTrip: Record<string, string[]>;
  shortlistFilterOnlyByTrip: Record<string, boolean>;
  shortlistDrawerOpen: boolean;
  minimapOpen: boolean;
  comparePillFlash: boolean;
  threadDock: ThreadDockUiState;

  getShortlistIds: (tripId?: string) => string[];
  syncTripShortlistFromRuntime: (tripId: string, ids: readonly string[]) => void;
  addToShortlist: (item: MosaicItem, source?: CommandSource) => boolean;
  removeFromShortlist: (itemId: string, source?: CommandSource) => boolean;
  toggleShortlistFilter: (tripId?: string) => void;
  setShortlistDrawerOpen: (open: boolean) => void;
  setMinimapOpen: (open: boolean) => void;
  toggleMinimap: () => void;
  triggerComparePillFlash: () => void;
  setThreadDock: (patch: Partial<ThreadDockUiState>) => void;
  resetThreadDock: () => void;
  pulseThreadTarget: (target: ComposerTargetId) => void;
  resetForTesting: () => void;
}

const INITIAL_THREAD_DOCK: ThreadDockUiState = {
  open: false,
  draggingItem: null,
  pointerX: 0,
  pointerY: 0,
  hoveredTarget: null,
  pulsedTarget: null,
};

let compareFlashTimer: ReturnType<typeof setTimeout> | null = null;
let threadPulseTimer: ReturnType<typeof setTimeout> | null = null;

function persistShortlistAcrossLayers(tripId: string, nextIds: string[]): void {
  const reg = useTripRegistryStore.getState();
  const rt = reg.runtimes.get(tripId) ?? reg.getActiveRuntime();
  const user = reg.getActiveUser();
  const actor: CrdtActor = {
    peerId: user.id,
    displayName: user.name,
    role: user.role,
    archetype: reg.activeArchetype,
  };
  if (rt && rt.tripId === tripId) {
    rt.shortlistIds = [...nextIds];
    try {
      rt.multiDoc.setShortlistIds(actor, nextIds);
    } catch {
      // Viewer role cannot mutate publicRoomDoc; keep local shortlist state cleanly
    }
  }
  const desktopDb = (
    typeof window !== 'undefined'
      ? (window as unknown as {
          oasisDesktop?: {
            db?: { saveShortlist?: (req: { tripId: string; shortlistIds: string[] }) => Promise<unknown> };
          };
        }).oasisDesktop?.db
      : undefined
  );
  if (desktopDb?.saveShortlist) {
    void desktopDb.saveShortlist({ tripId, shortlistIds: nextIds });
  }
}

function getDefaultMinimapOpen(): boolean {
  return typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
}

export const useGestureStore = create<GestureStoreState>((set, get) => ({
  shortlistByTrip: {},
  shortlistFilterOnlyByTrip: {},
  shortlistDrawerOpen: false,
  minimapOpen: getDefaultMinimapOpen(),
  comparePillFlash: false,
  threadDock: { ...INITIAL_THREAD_DOCK },

  getShortlistIds: (tripId) => {
    const id = tripId ?? useSpatialStore.getState().activeTripId;
    return get().shortlistByTrip[id] ?? [];
  },

  syncTripShortlistFromRuntime: (tripId, ids) =>
    set((s) => ({
      shortlistByTrip: { ...s.shortlistByTrip, [tripId]: [...ids] },
    })),

  addToShortlist: (item, source = 'human') => {
    const sp = useSpatialStore.getState();
    const tripId = sp.activeTripId;
    const prev = [...(get().shortlistByTrip[tripId] ?? [])];
    if (prev.includes(item.id)) {
      sp.setToast(`★ "${item.title}" is already in Shortlist`);
      return false;
    }
    const next = [...prev, item.id];
    const decision = commandBus.dispatchTransaction({
      tripId,
      source,
      kind: 'shortlist_mutation',
      label: `Shortlist ${item.title}`,
      apply: () => {
        persistShortlistAcrossLayers(tripId, next);
        set((s) => ({ shortlistByTrip: { ...s.shortlistByTrip, [tripId]: next } }));
        useSpatialStore.setState((s) => ({
          historyRevision: s.historyRevision + 1,
          lastToast: `★ Shortlisted "${item.title}" (${next.length})`,
        }));
      },
      revert: () => {
        persistShortlistAcrossLayers(tripId, prev);
        set((s) => ({ shortlistByTrip: { ...s.shortlistByTrip, [tripId]: prev } }));
        useSpatialStore.setState((s) => ({
          historyRevision: s.historyRevision + 1,
          lastToast: `Removed "${item.title}" from Shortlist`,
        }));
      },
    });
    return decision.accepted;
  },

  removeFromShortlist: (itemId, source = 'human') => {
    const sp = useSpatialStore.getState();
    const tripId = sp.activeTripId;
    const prev = [...(get().shortlistByTrip[tripId] ?? [])];
    if (!prev.includes(itemId)) return false;
    const next = prev.filter((id) => id !== itemId);
    const title = sp.items.find((i) => i.id === itemId)?.title ?? itemId;
    const decision = commandBus.dispatchTransaction({
      tripId,
      source,
      kind: 'shortlist_mutation',
      label: `Unshortlist ${title}`,
      apply: () => {
        persistShortlistAcrossLayers(tripId, next);
        set((s) => ({
          shortlistByTrip: { ...s.shortlistByTrip, [tripId]: next },
          shortlistFilterOnlyByTrip:
            next.length === 0 ? { ...s.shortlistFilterOnlyByTrip, [tripId]: false } : s.shortlistFilterOnlyByTrip,
        }));
        useSpatialStore.setState((s) => ({
          historyRevision: s.historyRevision + 1,
          lastToast: `Removed "${title}" from Shortlist`,
        }));
      },
      revert: () => {
        persistShortlistAcrossLayers(tripId, prev);
        set((s) => ({ shortlistByTrip: { ...s.shortlistByTrip, [tripId]: prev } }));
        useSpatialStore.setState((s) => ({
          historyRevision: s.historyRevision + 1,
          lastToast: `Restored "${title}" to Shortlist`,
        }));
      },
    });
    return decision.accepted;
  },

  toggleShortlistFilter: (tripId) => {
    const id = tripId ?? useSpatialStore.getState().activeTripId;
    set((s) => {
      const next = !(s.shortlistFilterOnlyByTrip[id] ?? false);
      return {
        shortlistFilterOnlyByTrip: { ...s.shortlistFilterOnlyByTrip, [id]: next },
      };
    });
  },

  setShortlistDrawerOpen: (shortlistDrawerOpen) => set({ shortlistDrawerOpen }),
  setMinimapOpen: (minimapOpen) => set({ minimapOpen }),
  toggleMinimap: () => set((s) => ({ minimapOpen: !s.minimapOpen })),

  triggerComparePillFlash: () => {
    if (compareFlashTimer) clearTimeout(compareFlashTimer);
    set({ comparePillFlash: true });
    compareFlashTimer = setTimeout(() => {
      compareFlashTimer = null;
      set({ comparePillFlash: false });
    }, 1500);
  },

  setThreadDock: (patch) => set((s) => ({ threadDock: { ...s.threadDock, ...patch } })),

  resetThreadDock: () =>
    set((s) => ({
      threadDock: {
        ...INITIAL_THREAD_DOCK,
        pulsedTarget: s.threadDock.pulsedTarget,
      },
    })),

  pulseThreadTarget: (target) => {
    if (threadPulseTimer) clearTimeout(threadPulseTimer);
    set((s) => ({ threadDock: { ...s.threadDock, pulsedTarget: target } }));
    threadPulseTimer = setTimeout(() => {
      threadPulseTimer = null;
      set((s) => ({ threadDock: { ...s.threadDock, pulsedTarget: null } }));
    }, 950);
  },

  resetForTesting: () => {
    if (compareFlashTimer) { clearTimeout(compareFlashTimer); compareFlashTimer = null; }
    if (threadPulseTimer) { clearTimeout(threadPulseTimer); threadPulseTimer = null; }
    set({
      shortlistByTrip: {},
      shortlistFilterOnlyByTrip: {},
      shortlistDrawerOpen: false,
      minimapOpen: getDefaultMinimapOpen(),
      comparePillFlash: false,
      threadDock: { ...INITIAL_THREAD_DOCK },
    });
  },
}));
