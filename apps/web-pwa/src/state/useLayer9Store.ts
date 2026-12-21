import { create } from 'zustand';
import {
  applyOptInStopRating, buildForwardingWebhookAddress, buildTripMemoriesJournal,
  COMMERCIAL_GAZE_MODEL_ID, computeEdgeScrollVector, DwellStabilizer, EyeTraxSidecarBridge,
  KalmanEmaGazeSmoother, MediaPipeGazeEngine, pullCalendarBusyWindows, pushAudibleRescheduleToCalendar,
  requiresOverlaySafetyConfirmation, resolveLookAndSpeakCommand, resolveNumberedVoiceCommand, syncConnectedInbox,
  type CalendarBusyWindow, type CalendarSyncPushResult, type ConnectedCalendarAccount,
  type ConnectedInboxAccount, type DryRunGhostDiff, type DwellSnapshot, type EdgeScrollVector,
  type GazeCalibrationProfile, type GazeEngineBackend, type NumberedOverlayTarget,
  type NumberedVoiceCommand, type ParsedInboundConfirmation, type SmoothedGazePoint, type TripMemoriesJournal,
} from '@oasis/shared';
import { shareCardToTarget } from '../components/composer/cardChatBridge';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { useGestureStore } from './useGestureStore';
import { useGovernanceUiStore } from './useGovernanceUiStore';
import { useLayer4Store } from './useLayer4Store';
import { useSpatialStore } from './useSpatialStore';

export interface PendingSafetyConfirmation {
  target: NumberedOverlayTarget;
  verb: NonNullable<NumberedVoiceCommand['verb']>;
  message: string;
}
export interface TelecomLiveStatus { twilio: boolean; livekitSip: boolean; resend: boolean; postmark: boolean; }
interface DesktopLayer9Bridge {
  gaze?: { saveCalibration?: (r: unknown) => Promise<unknown>; loadCalibration?: (req?: string | { displayKey?: string }) => Promise<unknown> };
  telecom?: { hasLiveCredentials?: () => Promise<TelecomLiveStatus> };
  memories?: { saveJournal?: (record: unknown) => Promise<unknown> };
}
const getDesktop = (): DesktopLayer9Bridge | undefined =>
  typeof window !== 'undefined' ? (window as unknown as { oasisDesktop?: DesktopLayer9Bridge }).oasisDesktop : undefined;

const smoother = new KalmanEmaGazeSmoother({ mode: 'kalman_ema' });
const dwellStabilizer = new DwellStabilizer({ thresholdMs: 450 });
let gazeEngine: MediaPipeGazeEngine | null = null;
let eyetraxBridge: EyeTraxSidecarBridge | null = null;
const ZERO_EDGE: EdgeScrollVector = { dx: 0, dy: 0, activeEdge: null };

const seedInboxes = (tripId: string): ConnectedInboxAccount[] => {
  const fwd = buildForwardingWebhookAddress(tripId);
  return [
    { id: 'inbox-gmail', provider: 'gmail', emailAddress: 'maya@example.com', forwardingAddress: fwd, status: 'sandbox', lastSyncedAt: null, ingestedCount: 0 },
    { id: 'inbox-outlook', provider: 'outlook', emailAddress: 'maya.travel@outlook.example', forwardingAddress: fwd, status: 'sandbox', lastSyncedAt: null, ingestedCount: 0 },
  ];
};
const seedCalendars = (): ConnectedCalendarAccount[] => [
  { id: 'cal-google', provider: 'google_calendar', calendarName: 'Primary Travel', accountEmail: 'maya@example.com', status: 'sandbox', twoWayEnabled: true, lastSyncedAt: null },
  { id: 'cal-apple', provider: 'apple_caldav', calendarName: 'Family iCloud', accountEmail: 'maya@icloud.example', status: 'sandbox', twoWayEnabled: true, lastSyncedAt: null },
];

function getTargetCenter(itemId: string | null): { x: number; y: number } {
  if (itemId && typeof document !== 'undefined') {
    const el = document.querySelector<HTMLElement>(`[data-mosaic-card-id="${itemId}"], [data-item-id="${itemId}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }
  }
  const vp = useSpatialStore.getState().viewport;
  return { x: Math.round(vp.width * 0.5), y: Math.round(vp.height * 0.45) };
}

function addCompareItem(itemId: string): void {
  const sp = useSpatialStore.getState();
  sp.toggleCompareTrayItem(itemId);
  const ids = useSpatialStore.getState().compareTrayIds;
  if (ids.length >= 2) sp.openCompareOverlay(ids);
  else useGestureStore.getState().triggerComparePillFlash();
}

function execOverlayTarget(target: NumberedOverlayTarget, verb: NonNullable<NumberedVoiceCommand['verb']>): void {
  const sp = useSpatialStore.getState();
  if (target.kind === 'hud_button' || target.kind === 'control') {
    (typeof document !== 'undefined' ? document.querySelector<HTMLElement>(`[data-testid="${target.id}"]`) : null)?.click();
    sp.setToast(`Overlay ${verb}: ${target.label}`);
    return;
  }
  const item = sp.items.find((i) => i.id === target.id);
  if (!item) { sp.setToast(`Overlay target #${target.index} unavailable`); return; }
  if (verb === 'shortlist') useGestureStore.getState().addToShortlist(item, 'voice');
  else if (verb === 'throw_away') useLayer4Store.getState().eliminateItemScoped(item, 'just_this_one', 'voice');
  else if (verb === 'pin') sp.pinTripSegment(item, {}, 'voice');
  else if (verb === 'compare') addCompareItem(item.id);
  else { sp.setFocusedItem(item.id, 3); sp.setToast(`Overlay ${verb} #${target.index}: ${item.title}`); }
}

const calcEdge = (x: number, y: number): EdgeScrollVector => {
  const vp = useSpatialStore.getState().viewport;
  return computeEdgeScrollVector({ x, y, viewportWidth: vp.width, viewportHeight: vp.height });
};

export interface Layer9StoreState {
  gazeEnabled: boolean; gazeBackend: GazeEngineBackend; simulateGazePointer: boolean; eyetraxStatus: string;
  calibrationOpen: boolean; calibrationProfile: GazeCalibrationProfile | null; smoothedGaze: SmoothedGazePoint | null;
  gazeFocusedItemId: string | null; dwellSnapshot: DwellSnapshot; dwellThresholdMs: number;
  edgeScrollDelta: EdgeScrollVector; lastLookAndSpeakSummary: string | null;
  numberedOverlayOpen: boolean; numberedTargets: NumberedOverlayTarget[]; pendingSafetyConfirm: PendingSafetyConfirmation | null;
  dryRunGhostDiffs: DryRunGhostDiff[]; digitalLifeModalOpen: boolean;
  inboxAccounts: ConnectedInboxAccount[]; calendarAccounts: ConnectedCalendarAccount[];
  ingestedConfirmations: ParsedInboundConfirmation[]; calendarBusyWindows: CalendarBusyWindow[];
  calendarPushHistory: CalendarSyncPushResult[]; telecomLiveStatus: TelecomLiveStatus;
  memoriesJournal: TripMemoriesJournal | null; profileRefinementOptIn: boolean; settledIouIds: string[];
  setGazeEnabled: (enabled: boolean, backend?: GazeEngineBackend) => Promise<void>;
  setSimulateGazePointer: (enabled: boolean) => void;
  setCalibrationOpen: (open: boolean) => void;
  saveCalibrationProfile: (profile: GazeCalibrationProfile) => void;
  simulateGazeOnItem: (itemId: string | null, x?: number, y?: number, dwellMs?: number) => void;
  executeLookAndSpeak: (utterance: string) => boolean;
  openNumberedOverlay: () => void; closeNumberedOverlay: () => void; toggleNumberedOverlay: () => void;
  refreshNumberedTargets: (targets: NumberedOverlayTarget[]) => void;
  activateNumberedIndex: (index: number, verb?: NonNullable<NumberedVoiceCommand['verb']>) => boolean;
  resolveSafetyConfirmation: (allow: boolean) => void;
  runNumberedVoiceUtterance: (utterance: string) => boolean;
  recordDryRunDiff: (diff: DryRunGhostDiff) => void; clearDryRunDiffs: () => void;
  setDigitalLifeModalOpen: (open: boolean) => void; syncDigitalLifeFromDesktop: () => Promise<void>;
  runInboxSync: (accountId?: string) => Promise<number>; toggleCalendarTwoWay: (accountId: string) => void;
  runCalendarSync: () => Promise<number>; pushLatestAudibleToCalendar: () => Promise<CalendarSyncPushResult | null>;
  refreshMemoriesJournal: () => void; rateMemoryStop: (segmentId: string, rating: 1 | 2 | 3 | 4 | 5) => void;
  setProfileRefinementOptIn: (optIn: boolean) => void; markIouSettled: (iouId: string) => void;
}

export const useLayer9Store = create<Layer9StoreState>((set, get) => ({
  gazeEnabled: false, gazeBackend: 'mediapipe_m69', simulateGazePointer: false, eyetraxStatus: 'idle',
  calibrationOpen: false, calibrationProfile: null, smoothedGaze: null, gazeFocusedItemId: null,
  dwellSnapshot: dwellStabilizer.getState(), dwellThresholdMs: 450, edgeScrollDelta: ZERO_EDGE,
  lastLookAndSpeakSummary: null, numberedOverlayOpen: false, numberedTargets: [], pendingSafetyConfirm: null,
  dryRunGhostDiffs: [], digitalLifeModalOpen: false,
  inboxAccounts: seedInboxes(useSpatialStore.getState().activeTripId), calendarAccounts: seedCalendars(),
  ingestedConfirmations: [], calendarBusyWindows: [], calendarPushHistory: [],
  telecomLiveStatus: { twilio: false, livekitSip: false, resend: false, postmark: false },
  memoriesJournal: null, profileRefinementOptIn: false, settledIouIds: [],

  setGazeEnabled: async (enabled, backend) => {
    if (!enabled) {
      gazeEngine?.stop(); gazeEngine = null; eyetraxBridge?.disconnect(); eyetraxBridge = null;
      dwellStabilizer.reset(); smoother.reset();
      set({ gazeEnabled: false, simulateGazePointer: false, eyetraxStatus: 'idle', dwellSnapshot: dwellStabilizer.getState(), edgeScrollDelta: ZERO_EDGE });
      return;
    }
    const target = backend ?? get().gazeBackend;
    if (target === 'simulated') {
      set({ gazeEnabled: true, gazeBackend: 'simulated', simulateGazePointer: true });
      useSpatialStore.getState().setToast('Hands-Free Gaze active (Simulated local pointer)');
      return;
    }
    if (target === 'eyetrax_sidecar') {
      eyetraxBridge?.disconnect();
      eyetraxBridge = new EyeTraxSidecarBridge({
        onSample: (sample) => { const s = smoother.update(sample); set({ smoothedGaze: s, edgeScrollDelta: calcEdge(s.x, s.y) }); },
        onFallbackToMediaPipe: () => {
          set({ eyetraxStatus: 'offline_fallback', gazeBackend: 'simulated', simulateGazePointer: true });
          useSpatialStore.getState().setToast('EyeTrax offline — fell back to local simulated gaze');
        },
      });
      const status = await eyetraxBridge.connect();
      set({ gazeEnabled: true, eyetraxStatus: status, gazeBackend: status === 'connected' ? 'eyetrax_sidecar' : 'simulated' });
      return;
    }
    if (!gazeEngine) {
      gazeEngine = new MediaPipeGazeEngine({
        modelId: COMMERCIAL_GAZE_MODEL_ID, smoother,
        onSample: (_raw, s) => set({ smoothedGaze: s, edgeScrollDelta: calcEdge(s.x, s.y) }),
      });
    }
    if (get().calibrationProfile) gazeEngine.setCalibration(get().calibrationProfile);
    const res = await gazeEngine.start({ mode: 'webcam' });
    set({ gazeEnabled: true, gazeBackend: res.backend, simulateGazePointer: res.backend === 'simulated' });
    useSpatialStore.getState().setToast(res.fallbackReason ? 'Webcam unavailable — simulated local gaze active' : `Local gaze active (${res.modelId})`);
  },

  setSimulateGazePointer: (on) => set((s) => ({ simulateGazePointer: on, gazeEnabled: on ? true : s.gazeEnabled, gazeBackend: on ? 'simulated' : s.gazeBackend })),
  setCalibrationOpen: (calibrationOpen) => set({ calibrationOpen }),

  saveCalibrationProfile: (profile) => {
    gazeEngine?.setCalibration(profile);
    void getDesktop()?.gaze?.saveCalibration?.({
      profileId: profile.profileId, displayKey: profile.displayKey, modelId: profile.modelId,
      calibrationJson: JSON.stringify(profile), meanErrorPx: profile.meanErrorPx, updatedAt: profile.calibratedAt,
    });
    set({ calibrationProfile: profile });
    useSpatialStore.getState().setToast(`9-dot calibration saved (${profile.meanErrorPx.toFixed(1)}px err)`);
  },

  simulateGazeOnItem: (itemId, x, y, dwellMs = 450) => {
    const c = getTargetCenter(itemId), px = x ?? c.x, py = y ?? c.y, now = Date.now();
    const smoothed: SmoothedGazePoint = { x: px, y: py, vx: 0, vy: 0, confidence: 0.98, timestampMs: now, source: 'simulated' };
    dwellStabilizer.reset();
    let dwellSnapshot = dwellStabilizer.update(itemId, now);
    if (itemId && dwellMs > 0) dwellSnapshot = dwellStabilizer.update(itemId, now + dwellMs);
    set({ gazeEnabled: true, gazeBackend: 'simulated', simulateGazePointer: true, gazeFocusedItemId: itemId, smoothedGaze: smoothed, dwellSnapshot, edgeScrollDelta: calcEdge(px, py) });
  },

  executeLookAndSpeak: (utterance) => {
    const res = resolveLookAndSpeakCommand(utterance, get().gazeFocusedItemId);
    if (!res) return false;
    const sp = useSpatialStore.getState();
    const item = res.targetItemId ? sp.items.find((i) => i.id === res.targetItemId) : undefined;
    if (res.requiresTarget && !item) { sp.setToast(`Look at a card first before saying "${res.matchedPhrase}"`); return false; }
    if (res.action === 'shortlist' && item) useGestureStore.getState().addToShortlist(item, 'voice');
    else if (res.action === 'throw_away' && item) useLayer4Store.getState().eliminateItemScoped(item, 'just_this_one', 'voice');
    else if ((res.action === 'open' || res.action === 'zoom_in') && item) sp.setFocusedItem(item.id, 3);
    else if (res.action === 'compare' && item) addCompareItem(item.id);
    else if (res.action === 'drop_in_general_chat' && item) {
      const reg = useTripRegistryStore.getState(), u = reg.getActiveUser();
      shareCardToTarget(reg.getActiveRuntime(), { peerId: u.id, displayName: u.name, role: u.role, archetype: reg.activeArchetype }, item, '#trip-general');
      useGovernanceUiStore.getState().setThreadSheetOpen(true);
    } else if (res.action === 'pin_to_trip' && item) sp.pinTripSegment(item, {}, 'voice');
    else if (res.action === 'back') { sp.closeCompareOverlay(); sp.setFocusedItem(null, null); }
    const summary = `Look+Speak: "${res.matchedPhrase}" → ${item?.title ?? res.action}`;
    set({ lastLookAndSpeakSummary: summary });
    sp.setToast(summary);
    return true;
  },

  openNumberedOverlay: () => set({ numberedOverlayOpen: true, pendingSafetyConfirm: null }),
  closeNumberedOverlay: () => set({ numberedOverlayOpen: false, pendingSafetyConfirm: null }),
  toggleNumberedOverlay: () => set((s) => ({ numberedOverlayOpen: !s.numberedOverlayOpen, pendingSafetyConfirm: null })),
  refreshNumberedTargets: (numberedTargets) => set({ numberedTargets }),

  activateNumberedIndex: (index, verb = 'click') => {
    const target = get().numberedTargets.find((t) => t.index === index);
    if (!target) { useSpatialStore.getState().setToast(`No numbered control #${index} visible`); return false; }
    if (requiresOverlaySafetyConfirmation(target, verb)) {
      set({ pendingSafetyConfirm: { target, verb, message: `Confirm ${verb.replace('_', ' ')} on #${target.index} "${target.label}"?` } });
      return false;
    }
    execOverlayTarget(target, verb);
    return true;
  },

  resolveSafetyConfirmation: (allow) => {
    const pending = get().pendingSafetyConfirm;
    set({ pendingSafetyConfirm: null });
    if (!pending) return;
    if (!allow) { useSpatialStore.getState().setToast(`Cancelled #${pending.target.index} ${pending.verb}`); return; }
    execOverlayTarget(pending.target, pending.verb);
  },

  runNumberedVoiceUtterance: (utterance) => {
    const cmd = resolveNumberedVoiceCommand(utterance);
    if (!cmd) return false;
    if (cmd.kind === 'show_numbers') { get().openNumberedOverlay(); return true; }
    if (cmd.kind === 'hide_numbers') { get().closeNumberedOverlay(); return true; }
    if (cmd.kind === 'confirm_allow') { get().resolveSafetyConfirmation(true); return true; }
    if (cmd.kind === 'confirm_cancel') { get().resolveSafetyConfirmation(false); return true; }
    return cmd.kind === 'activate_number' && cmd.index !== undefined ? get().activateNumberedIndex(cmd.index, cmd.verb ?? 'click') : false;
  },

  recordDryRunDiff: (diff) => set((s) => ({ dryRunGhostDiffs: [diff, ...s.dryRunGhostDiffs].slice(0, 8) })),
  clearDryRunDiffs: () => set({ dryRunGhostDiffs: [] }),
  setDigitalLifeModalOpen: (digitalLifeModalOpen) => set({ digitalLifeModalOpen }),

  syncDigitalLifeFromDesktop: async () => {
    const status = await getDesktop()?.telecom?.hasLiveCredentials?.().catch(() => null);
    if (status) set({ telecomLiveStatus: status });
  },

  runInboxSync: async (accountId) => {
    const sp = useSpatialStore.getState();
    const acct = get().inboxAccounts.find((a) => a.id === accountId) ?? get().inboxAccounts[0];
    if (!acct) return 0;
    const res = await syncConnectedInbox({ tripId: sp.activeTripId, account: acct, existingCatalog: sp.items });
    const existing = new Set(sp.tripSegments.map((s) => s.itemId));
    const adds = res.confirmations.filter((c) => !existing.has(c.segment.itemId)).map((c) => c.segment);
    if (adds.length > 0) useSpatialStore.setState((s) => ({ tripSegments: [...s.tripSegments, ...adds], tripDockOpen: true }));
    set((s) => ({
      ingestedConfirmations: [...res.confirmations, ...s.ingestedConfirmations].slice(0, 20),
      inboxAccounts: s.inboxAccounts.map((a) => (a.id === acct.id ? { ...a, lastSyncedAt: Date.now(), ingestedCount: a.ingestedCount + res.confirmations.length } : a)),
    }));
    sp.setToast(`Inbox Sync (${res.mode}): ${res.confirmations.length} confirmation(s) parsed via Tier X sandbox`);
    return res.confirmations.length;
  },

  toggleCalendarTwoWay: (id) => set((s) => ({ calendarAccounts: s.calendarAccounts.map((c) => (c.id === id ? { ...c, twoWayEnabled: !c.twoWayEnabled } : c)) })),

  runCalendarSync: async () => {
    const acct = get().calendarAccounts[0];
    if (!acct) return 0;
    const res = await pullCalendarBusyWindows({ account: acct, tripStartIso: '2026-07-12T00:00:00Z', tripEndIso: '2026-07-18T00:00:00Z' });
    set((s) => ({ calendarBusyWindows: res.busyWindows, calendarAccounts: s.calendarAccounts.map((c) => (c.id === acct.id ? { ...c, lastSyncedAt: Date.now() } : c)) }));
    useSpatialStore.getState().setToast(`Calendar Sync: ${res.busyWindows.length} busy window(s) imported to tripGraph`);
    return res.busyWindows.length;
  },

  pushLatestAudibleToCalendar: async () => {
    const sp = useSpatialStore.getState();
    const acct = get().calendarAccounts.find((c) => c.twoWayEnabled) ?? get().calendarAccounts[0];
    if (!acct) return null;
    const seg = sp.tripSegments[0] ?? {
      id: 'seg-audible-preview', tripId: sp.activeTripId, itemId: sp.items[0]?.id ?? 'maui-01',
      title: sp.items[0]?.title ?? 'Maui Oceanfront Dinner', vertical: 'experience' as const, ring: 2 as const,
      location: sp.items[0]?.location ?? 'Wailea, Maui', checkIn: '2026-07-14', checkOut: '2026-07-14',
      guests: 2, price: 320, effectiveCost: 320, selectedTierName: 'Sunset Seating', refundable: true, pinnedAt: Date.now(),
    };
    const push = await pushAudibleRescheduleToCalendar({
      account: acct, segment: seg, newStartIso: '2026-07-14T20:00:00Z', newEndIso: '2026-07-14T22:00:00Z',
      audibleId: 'audible_a', reason: 'Flight arrival shifted +165m',
    });
    set((s) => ({ calendarPushHistory: [push, ...s.calendarPushHistory].slice(0, 10) }));
    sp.setToast(`Pushed Audible reschedule to ${acct.calendarName} (${push.eventId})`);
    return push;
  },

  refreshMemoriesJournal: () => {
    const sp = useSpatialStore.getState(), rt = useTripRegistryStore.getState().getActiveRuntime();
    const l4 = useLayer4Store.getState().getContext(sp.activeTripId), prev = get().memoriesJournal;
    const segs = sp.tripSegments.length > 0 ? sp.tripSegments : sp.items.slice(0, 3).map((it, idx) => ({
      id: `mem-preview-${it.id}`, tripId: sp.activeTripId, itemId: it.id, title: it.title, vertical: it.vertical,
      ring: it.ring, location: it.location, checkIn: `2026-07-${12 + idx}`, checkOut: `2026-07-${13 + idx}`,
      guests: 2, price: it.price, effectiveCost: it.effectiveCost, selectedTierName: it.specs.tiers[0]?.name ?? 'Confirmed',
      refundable: it.specs.refundable, pinnedAt: Date.now() - idx * 86_400_000,
    }));
    const j = buildTripMemoriesJournal({ tripId: sp.activeTripId, tripTitle: rt.title, destination: rt.destination, completedDates: rt.dates, segments: segs, catalog: sp.items, expenses: l4.sharedExpenses, eCredits: l4.eCredits });
    const settled = new Set(get().settledIouIds), optIn = get().profileRefinementOptIn;
    const ratings = new Map(prev?.tripId === sp.activeTripId ? prev.stops.map((st) => [st.segmentId, st.userRating]) : []);
    set({
      memoriesJournal: {
        ...j, stops: j.stops.map((st) => ({ ...st, userRating: ratings.get(st.segmentId) })),
        iouLinks: j.iouLinks.map((lnk) => ({ ...lnk, settled: settled.has(lnk.id) })),
        profileRefinementOptIn: optIn, ratingDeltas: optIn && prev?.tripId === sp.activeTripId ? prev.ratingDeltas : {},
      },
    });
  },

  rateMemoryStop: (segmentId, rating) => {
    if (!get().memoriesJournal) get().refreshMemoriesJournal();
    const cur = get().memoriesJournal;
    if (!cur) return;
    const { journal } = applyOptInStopRating(cur, { segmentId, rating, optInProfileRefinement: get().profileRefinementOptIn });
    set({ memoriesJournal: journal });
    void getDesktop()?.memories?.saveJournal?.(journal);
  },

  setProfileRefinementOptIn: (optIn) =>
    set((s) => ({ profileRefinementOptIn: optIn, memoriesJournal: s.memoriesJournal ? { ...s.memoriesJournal, profileRefinementOptIn: optIn, ratingDeltas: optIn ? s.memoriesJournal.ratingDeltas : {} } : null })),

  markIouSettled: (iouId) =>
    set((s) => ({
      settledIouIds: Array.from(new Set([...s.settledIouIds, iouId])),
      memoriesJournal: s.memoriesJournal ? { ...s.memoriesJournal, iouLinks: s.memoriesJournal.iouLinks.map((l) => (l.id === iouId ? { ...l, settled: true } : l)) } : null,
    })),
}));

if (typeof window !== 'undefined') {
  (window as unknown as { __OASIS_HANDSFREE__?: Record<string, unknown> }).__OASIS_HANDSFREE__ = {
    getState: () => useLayer9Store.getState(),
    setGazeEnabled: (on: boolean, backend?: GazeEngineBackend) => useLayer9Store.getState().setGazeEnabled(on, backend),
    simulateGazeOnItem: (id: string | null, x?: number, y?: number, d?: number) => useLayer9Store.getState().simulateGazeOnItem(id, x, y, d),
    executeLookAndSpeak: (u: string) => useLayer9Store.getState().executeLookAndSpeak(u),
    openNumberedOverlay: () => useLayer9Store.getState().openNumberedOverlay(),
    closeNumberedOverlay: () => useLayer9Store.getState().closeNumberedOverlay(),
    activateNumberedIndex: (i: number, v?: NonNullable<NumberedVoiceCommand['verb']>) => useLayer9Store.getState().activateNumberedIndex(i, v),
    resolveSafetyConfirmation: (allow: boolean) => useLayer9Store.getState().resolveSafetyConfirmation(allow),
  };
}
