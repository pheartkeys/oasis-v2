import { create } from 'zustand';
import {
  commandBus,
  getArchetypeProfile,
  type CrdtActor,
  type MosaicItem,
  type ScenarioBranchRecord,
  type UserArchetypeId,
  type ViewMode,
} from '@oasis/shared';
import { useSpatialStore } from '../state/useSpatialStore';
import { parseTripDates } from './tripDates';
import { tripLayoutLruCache } from './lruLayoutCache';
import { telemetryQueue } from './telemetryQueue';
import {
  buildInitialRuntimes,
  createSegmentForItem,
  diffScenarioBranches,
  projectRuntime,
  saveActiveSpatialState,
} from './tripRegistryHelpers';
import {
  TripRuntime,
  type ScenarioBranchComparison,
  type TripWatcherAlert,
} from './tripRuntime';
import {
  buildStarterTripsForUser,
  DEMO_USER_ACCOUNTS,
  type UserAccount,
} from './tripSeeds';

export { TripRuntime, type ScenarioBranchComparison, type TripWatcherAlert } from './tripRuntime';

export interface TripRegistryStoreState {
  users: readonly UserAccount[];
  activeUserId: string;
  activeArchetype: UserArchetypeId;
  activeTripId: string;
  runtimes: Map<string, TripRuntime>;
  viewMode: ViewMode;
  routeMapMode: boolean;
  partnerScope: 'open_market_plus_member' | 'member_portfolio_only';
  offlineSimMode: boolean;
  followingPeerId: string | null;
  deletedTripUndo: { runtime: TripRuntime; prevActiveTripId: string } | null;
  registryRevision: number;

  getActiveUser: () => UserAccount;
  getActiveRuntime: () => TripRuntime;
  getTripsForActiveUser: () => TripRuntime[];
  switchUser: (userId: string) => void;
  setActiveArchetype: (archetype: UserArchetypeId) => void;
  createTrip: (input: { title: string; destination: string; dates?: string }) => TripRuntime;
  switchTrip: (tripId: string) => { switched: boolean; fromCache: boolean; durationMs: number };
  updateTripMeta: (tripId: string, patch: Partial<{ title: string; destination: string; dates: string }>) => void;
  duplicateTrip: (tripId: string) => TripRuntime | null;
  deleteTrip: (tripId: string) => boolean;
  undoDeleteTrip: () => boolean;
  createBranch: (tripId: string, name: string, fromBranchId?: string) => ScenarioBranchRecord | null;
  switchBranch: (tripId: string, branchId: string) => boolean;
  compareBranches: (tripId: string, branchAId: string, branchBId: string) => ScenarioBranchComparison | null;
  mergeBranch: (tripId: string, sourceBranchId: string, targetBranchId?: string) => boolean;
  pinSegmentOnTrip: (tripId: string, item: MosaicItem, branchId?: string) => void;
  pushBackgroundWatcherAlert: (tripId: string, alert: Omit<TripWatcherAlert, 'id' | 'tripId' | 'createdAt'>) => void;
  setViewMode: (mode: ViewMode) => void;
  toggleRouteMapMode: () => void;
  togglePartnerScope: () => void;
  setOfflineSimMode: (enabled: boolean) => void;
  setFollowingPeerId: (peerId: string | null) => void;
  toggleSimulateCoPlanners: () => void;
  resetForTesting: () => void;
}

const boot = buildInitialRuntimes();
projectRuntime(boot.runtimes.get(boot.firstTripId)!);

export const useTripRegistryStore = create<TripRegistryStoreState>((set, get) => ({
  users: DEMO_USER_ACCOUNTS,
  activeUserId: DEMO_USER_ACCOUNTS[0].id,
  activeArchetype: DEMO_USER_ACCOUNTS[0].archetype,
  activeTripId: boot.firstTripId,
  runtimes: boot.runtimes,
  viewMode: 'planning',
  routeMapMode: false,
  partnerScope: 'open_market_plus_member',
  offlineSimMode: false,
  followingPeerId: null,
  deletedTripUndo: null,
  registryRevision: 0,

  getActiveUser: () => get().users.find((u) => u.id === get().activeUserId) ?? get().users[0],
  getActiveRuntime: () => get().runtimes.get(get().activeTripId) ?? Array.from(get().runtimes.values())[0],
  getTripsForActiveUser: () => Array.from(get().runtimes.values()).filter((rt) => rt.ownerUserId === get().activeUserId),

  switchUser: (userId) => {
    const s = get();
    const targetUser = s.users.find((u) => u.id === userId);
    if (!targetUser) return;
    saveActiveSpatialState(s.runtimes.get(s.activeTripId));
    const nextTrip = Array.from(s.runtimes.values()).find((rt) => rt.ownerUserId === userId);
    // Layouts leave out what the person at the screen may not see, so they are built for the new one from here on.
    set({ activeUserId: targetUser.id });
    tripLayoutLruCache.clear();
    if (nextTrip) projectRuntime(nextTrip);
    telemetryQueue.record('user_switched', { userId, archetype: targetUser.archetype });
    set({
      activeArchetype: targetUser.archetype,
      activeTripId: nextTrip?.tripId ?? s.activeTripId,
      viewMode: nextTrip?.viewMode ?? 'planning',
      followingPeerId: null,
      registryRevision: s.registryRevision + 1,
    });
  },

  setActiveArchetype: (archetype) => {
    const s = get();
    const profile = getArchetypeProfile(archetype);
    const rt = s.runtimes.get(s.activeTripId);
    if (rt) {
      rt.tripDna = { ...rt.tripDna, userArchetype: archetype, velocityMode: profile.defaultVelocityMode };
      rt.xAxis = profile.defaultXAxis;
      rt.yAxis = profile.defaultYAxis;
      rt.effectiveCostMode = profile.defaultEffectiveCostMode;
      rt.viewMode = archetype === 'travel_agent' ? 'advisor_pro' : 'planning';
      tripLayoutLruCache.delete(rt.tripId);
      projectRuntime(rt);
    }
    telemetryQueue.record('archetype_switched', { archetype });
    set({ activeArchetype: archetype, viewMode: rt?.viewMode ?? s.viewMode, registryRevision: s.registryRevision + 1 });
  },

  createTrip: ({ title, destination, dates = 'Nov 10 – Nov 16, 2027' }) => {
    const s = get();
    const user = s.getActiveUser();
    saveActiveSpatialState(s.runtimes.get(s.activeTripId));
    const tripId = `trip-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const actor: CrdtActor = { peerId: user.id, displayName: user.name, role: user.role, archetype: s.activeArchetype };
    const starter = buildStarterTripsForUser(user)[0];
    const rt = new TripRuntime(
      { tripId, title, destination, dates, queryFilter: '', tripDna: { ...starter.tripDna, userArchetype: s.activeArchetype }, initialSegments: [] },
      actor,
    );
    const nextMap = new Map(s.runtimes);
    nextMap.set(tripId, rt);
    projectRuntime(rt);
    telemetryQueue.record('trip_created', { tripId, destination });
    set({ runtimes: nextMap, activeTripId: tripId, registryRevision: s.registryRevision + 1 });
    return rt;
  },

  switchTrip: (tripId) => {
    const t0 = performance.now();
    const s = get();
    const target = s.runtimes.get(tripId);
    if (!target) return { switched: false, fromCache: false, durationMs: 0 };
    if (tripId === s.activeTripId) return { switched: true, fromCache: true, durationMs: 0 };

    saveActiveSpatialState(s.runtimes.get(s.activeTripId));
    const { fromCache } = projectRuntime(target);
    const durationMs = Number((performance.now() - t0).toFixed(3));
    telemetryQueue.record('trip_switched', { tripId, fromCache, durationMs });
    set({
      activeTripId: tripId,
      viewMode: target.viewMode,
      routeMapMode: target.routeMapMode,
      partnerScope: target.partnerScope,
      followingPeerId: null,
      registryRevision: s.registryRevision + 1,
    });
    return { switched: true, fromCache, durationMs };
  },

  updateTripMeta: (tripId, patch) => {
    const s = get();
    const rt = s.runtimes.get(tripId);
    if (!rt) return;
    const user = s.getActiveUser();
    if (patch.title !== undefined) rt.title = patch.title;
    if (patch.destination !== undefined) rt.destination = patch.destination;
    if (patch.dates !== undefined) {
      rt.dates = patch.dates;
      if (useSpatialStore.getState().activeTripId === tripId) useSpatialStore.setState({ tripDates: parseTripDates(patch.dates) });
    }
    rt.multiDoc.updatePublicMeta({ peerId: user.id, displayName: user.name, role: user.role, archetype: s.activeArchetype }, patch);
    set({ registryRevision: s.registryRevision + 1 });
  },

  duplicateTrip: (tripId) => {
    const s = get();
    const src = s.runtimes.get(tripId);
    if (!src) return null;
    const created = s.createTrip({ title: `${src.title} (Copy)`, destination: src.destination, dates: src.dates });
    const user = s.getActiveUser();
    const copied = src.getActiveBranch().segments.map((seg) => ({ ...seg, id: `${seg.id}-copy`, tripId: created.tripId }));
    created.multiDoc.upsertBranch({ peerId: user.id, role: user.role, archetype: s.activeArchetype }, { ...created.getActiveBranch(), segments: copied });
    projectRuntime(created);
    return created;
  },

  deleteTrip: (tripId) => {
    const s = get();
    const rt = s.runtimes.get(tripId);
    const userTrips = s.getTripsForActiveUser();
    if (!rt || userTrips.length <= 1) return false;
    const nextMap = new Map(s.runtimes);
    nextMap.delete(tripId);
    tripLayoutLruCache.delete(tripId);
    const fallback = userTrips.find((t) => t.tripId !== tripId)!;
    if (s.activeTripId === tripId) projectRuntime(fallback);
    useSpatialStore.getState().setToast(`Deleted "${rt.title}". You can undo this.`);
    set({
      runtimes: nextMap,
      activeTripId: s.activeTripId === tripId ? fallback.tripId : s.activeTripId,
      deletedTripUndo: { runtime: rt, prevActiveTripId: s.activeTripId },
      registryRevision: s.registryRevision + 1,
    });
    return true;
  },

  undoDeleteTrip: () => {
    const s = get();
    if (!s.deletedTripUndo) return false;
    const { runtime, prevActiveTripId } = s.deletedTripUndo;
    const nextMap = new Map(s.runtimes);
    nextMap.set(runtime.tripId, runtime);
    projectRuntime(runtime);
    useSpatialStore.getState().setToast(`Restored "${runtime.title}"`);
    set({
      runtimes: nextMap,
      activeTripId: prevActiveTripId === runtime.tripId ? runtime.tripId : s.activeTripId,
      deletedTripUndo: null,
      registryRevision: s.registryRevision + 1,
    });
    return true;
  },

  createBranch: (tripId, name, fromBranchId) => {
    const s = get();
    const rt = s.runtimes.get(tripId);
    if (!rt) return null;
    const user = s.getActiveUser();
    const parent = rt.multiDoc.getPublicSnapshot().branches[fromBranchId ?? rt.activeBranchId] ?? rt.getActiveBranch();
    const branchId = `br-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const branch: ScenarioBranchRecord = {
      branchId,
      name,
      parentBranchId: parent.branchId,
      createdAt: Date.now(),
      segments: parent.segments.map((seg) => ({ ...seg })),
    };
    const actor: CrdtActor = { peerId: user.id, role: user.role, archetype: s.activeArchetype };
    rt.multiDoc.upsertBranch(actor, branch);
    rt.activeBranchId = branchId;
    rt.multiDoc.updatePublicMeta(actor, { activeBranchId: branchId });
    if (s.activeTripId === tripId) useSpatialStore.setState({ tripSegments: [...branch.segments] });
    set({ registryRevision: s.registryRevision + 1 });
    return branch;
  },

  switchBranch: (tripId, branchId) => {
    const s = get();
    const rt = s.runtimes.get(tripId);
    const branch = rt?.multiDoc.getPublicSnapshot().branches[branchId];
    if (!rt || !branch) return false;
    const user = s.getActiveUser();
    rt.activeBranchId = branchId;
    rt.multiDoc.updatePublicMeta({ peerId: user.id, role: user.role, archetype: s.activeArchetype }, { activeBranchId: branchId });
    if (s.activeTripId === tripId) useSpatialStore.setState({ tripSegments: [...branch.segments] });
    set({ registryRevision: s.registryRevision + 1 });
    return true;
  },

  compareBranches: (tripId, branchAId, branchBId) => {
    const branches = get().runtimes.get(tripId)?.multiDoc.getPublicSnapshot().branches;
    const branchA = branches?.[branchAId];
    const branchB = branches?.[branchBId];
    if (!branchA || !branchB) return null;
    return diffScenarioBranches(branchA, branchB);
  },

  mergeBranch: (tripId, sourceBranchId, targetBranchId = 'main') => {
    const s = get();
    const rt = s.runtimes.get(tripId);
    const snap = rt?.multiDoc.getPublicSnapshot();
    const src = snap?.branches[sourceBranchId];
    const target = snap?.branches[targetBranchId];
    if (!rt || !src || !target) return false;

    const user = s.getActiveUser();
    const actor: CrdtActor = { peerId: user.id, role: user.role, archetype: s.activeArchetype };
    const prevSegs = target.segments.map((x) => ({ ...x }));
    const mergedSegs = src.segments.map((x) => ({ ...x }));

    commandBus.dispatchTransaction({
      tripId,
      source: 'human',
      kind: 'trip_dock_pin',
      label: `Merge "${src.name}" into "${target.name}"`,
      apply: () => {
        rt.multiDoc.upsertBranch(actor, { ...target, segments: mergedSegs });
        rt.activeBranchId = targetBranchId;
        if (get().activeTripId === tripId) useSpatialStore.setState({ tripSegments: [...mergedSegs] });
        set((st) => ({ registryRevision: st.registryRevision + 1 }));
      },
      revert: () => {
        rt.multiDoc.upsertBranch(actor, { ...target, segments: prevSegs });
        if (get().activeTripId === tripId) useSpatialStore.setState({ tripSegments: [...prevSegs] });
        set((st) => ({ registryRevision: st.registryRevision + 1 }));
      },
    });
    return true;
  },

  pinSegmentOnTrip: (tripId, item, branchId) => {
    const s = get();
    const rt = s.runtimes.get(tripId);
    if (!rt) return;
    const user = s.getActiveUser();
    const actor: CrdtActor = { peerId: user.id, role: user.role, archetype: s.activeArchetype };
    const targetBranchId = branchId ?? rt.activeBranchId;
    const branch = rt.multiDoc.getPublicSnapshot().branches[targetBranchId] ?? rt.getActiveBranch();
    const seg = createSegmentForItem(tripId, item);
    const nextSegs = [...branch.segments.filter((x) => x.itemId !== item.id), seg];
    rt.multiDoc.upsertBranch(actor, { ...branch, segments: nextSegs });
    if (s.activeTripId === tripId && rt.activeBranchId === targetBranchId) {
      useSpatialStore.setState({ tripSegments: nextSegs });
    }
    set({ registryRevision: s.registryRevision + 1 });
  },

  pushBackgroundWatcherAlert: (tripId, alert) => {
    const rt = get().runtimes.get(tripId);
    if (!rt) return;
    rt.watcherAlerts = [{ id: `watch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, tripId, ...alert, createdAt: Date.now() }, ...rt.watcherAlerts].slice(0, 20);
    set((s) => ({ registryRevision: s.registryRevision + 1 }));
  },

  setViewMode: (viewMode) => { get().getActiveRuntime().viewMode = viewMode; set((s) => ({ viewMode, registryRevision: s.registryRevision + 1 })); },
  toggleRouteMapMode: () => { const next = !get().routeMapMode; get().getActiveRuntime().routeMapMode = next; set((s) => ({ routeMapMode: next, registryRevision: s.registryRevision + 1 })); },
  togglePartnerScope: () => {
    const next = get().partnerScope === 'open_market_plus_member' ? 'member_portfolio_only' : 'open_market_plus_member';
    get().getActiveRuntime().partnerScope = next;
    useSpatialStore.getState().updateFilters({ rings: next === 'member_portfolio_only' ? [1, 2] : [] });
    set((s) => ({ partnerScope: next, registryRevision: s.registryRevision + 1 }));
  },
  setOfflineSimMode: (enabled) => {
    for (const rt of get().runtimes.values()) void rt.transport.setOffline(enabled);
    set((s) => ({ offlineSimMode: enabled, registryRevision: s.registryRevision + 1 }));
  },
  setFollowingPeerId: (followingPeerId) => set({ followingPeerId }),
  toggleSimulateCoPlanners: () => {
    const rt = get().getActiveRuntime();
    const sp = useSpatialStore.getState();
    rt.presence.setSimulateCoPlanners(!rt.presence.isSimulatingCoPlanners(), sp.layout.worldWidth, sp.layout.worldHeight);
    set((s) => ({ registryRevision: s.registryRevision + 1 }));
  },
  resetForTesting: () => {
    for (const rt of get().runtimes.values()) rt.dispose();
    tripLayoutLruCache.clear();
    commandBus.reset();
    const fresh = buildInitialRuntimes();
    projectRuntime(fresh.runtimes.get(fresh.firstTripId)!);
    set({
      activeUserId: DEMO_USER_ACCOUNTS[0].id,
      activeArchetype: DEMO_USER_ACCOUNTS[0].archetype,
      activeTripId: fresh.firstTripId,
      runtimes: fresh.runtimes,
      viewMode: 'planning',
      routeMapMode: false,
      partnerScope: 'open_market_plus_member',
      offlineSimMode: false,
      followingPeerId: null,
      deletedTripUndo: null,
      registryRevision: 0,
    });
  },
}));

// The saved version follows the screen, whoever changed it, so switching trips or versions never drops a card.
useSpatialStore.subscribe((now, before) => {
  if (now.tripSegments === before.tripSegments || now.activeTripId !== before.activeTripId) return;
  const reg = useTripRegistryStore.getState();
  const rt = reg.runtimes.get(now.activeTripId);
  const user = reg.getActiveUser();
  if (!rt || user.role === 'Viewer') return;
  const branch = rt.getActiveBranch();
  const saved = branch.segments;
  if (saved.length === now.tripSegments.length && saved.every((seg, i) => seg.id === now.tripSegments[i].id)) return;
  rt.multiDoc.upsertBranch({ peerId: user.id, role: user.role, archetype: reg.activeArchetype }, { ...branch, segments: now.tripSegments });
  useTripRegistryStore.setState({ registryRevision: reg.registryRevision + 1 });
});
