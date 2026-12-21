import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CameraReturnStack,
  cameraReturnStack,
  CATALOG_ITEMS,
  commandBus,
  type CameraReturnSnapshot,
  type CameraState,
  type CrdtActor,
} from '@oasis/shared';
import { OasisSqliteStore } from '../../apps/desktop-electron/src';
import {
  computeFocalPinchZoom,
  computeTrackpadWheelPan,
  computeTwoFingerTouchStep,
} from '../../apps/web-pwa/src/components/canvas/useTwoFingerCamera';
import {
  executeCardGestureOutcome,
  HOLD_ARM_MS,
  resolveCardGestureRelease,
} from '../../apps/web-pwa/src/components/canvas/useCardHoldGesture';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useGestureStore } from '../../apps/web-pwa/src/state/useGestureStore';
import { useGovernanceUiStore } from '../../apps/web-pwa/src/state/useGovernanceUiStore';
import { useLayer4Store } from '../../apps/web-pwa/src/state/useLayer4Store';
import { useSpatialStore } from '../../apps/web-pwa/src/state/useSpatialStore';

describe('Tactile Spatial Gestures, Two-Finger Camera Physics & Exact Pre-Focus Camera Return', () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    useTripRegistryStore.getState().resetForTesting();
    useGestureStore.getState().resetForTesting();
    useLayer4Store.getState().resetLayer4ForTesting();
    useGovernanceUiStore.getState().setActiveComposerTarget('grid:@oasis');
    cameraReturnStack.clearAll();
  });

  afterEach(() => {
    for (const d of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('1. translates X/Y via two-finger trackpad wheel pan and two-finger touch midpoint pan without mutating scale', () => {
    const startCam: CameraState = { x: -1200, y: -900, scale: 1.05 };

    // Trackpad two-finger scroll (non-ctrlKey): dx = -deltaX, dy = -deltaY
    const panned = computeTrackpadWheelPan(startCam, 48, -32, 0);
    expect(panned.camera.x).toBeCloseTo(-1248, 4);
    expect(panned.camera.y).toBeCloseTo(-868, 4);
    expect(panned.camera.scale).toBe(1.05);

    // Interrupts automated AI/Director glide immediately on human signal
    commandBus.setActiveGlide('ai_mcp');
    expect(commandBus.signalHumanInterrupt()).toBe(true);
    expect(commandBus.getActiveGlideSource()).toBeNull();

    // Two-finger touchscreen equal-spread midpoint pan: moves by (nextMid - prevMid)
    const touchPan = computeTwoFingerTouchStep({
      camera: startCam,
      prevP1: { x: 200, y: 300 },
      prevP2: { x: 300, y: 300 },
      nextP1: { x: 265, y: 260 },
      nextP2: { x: 365, y: 260 },
      minScale: 0.4,
      maxScale: 2.1,
    });
    expect(touchPan.spreadRatio).toBeCloseTo(1, 5);
    expect(touchPan.camera.x).toBeCloseTo(startCam.x + 65, 4);
    expect(touchPan.camera.y).toBeCloseTo(startCam.y - 40, 4);
    expect(touchPan.camera.scale).toBeCloseTo(startCam.scale, 5);
  });

  it('2. shrinks scale on pinch (deltaY > 0 / shrinking spread) and grows scale on reverse-pinch (deltaY < 0 / expanding spread) anchored at focal point', () => {
    const startCam: CameraState = { x: -840, y: -520, scale: 1.2 };
    const cursor = { x: 540, y: 380 };
    const worldBeforeX = (cursor.x - startCam.x) / startCam.scale;
    const worldBeforeY = (cursor.y - startCam.y) / startCam.scale;

    // Trackpad Pinch (ctrlKey wheel deltaY > 0) -> Zoom OUT
    const pinchedOut = computeFocalPinchZoom({
      camera: startCam,
      focalPoint: cursor,
      deltaY: 45,
      minScale: 0.4,
      maxScale: 2.2,
    });
    expect(pinchedOut.scale).toBeLessThan(startCam.scale);
    expect((cursor.x - pinchedOut.x) / pinchedOut.scale).toBeCloseTo(worldBeforeX, 3);
    expect((cursor.y - pinchedOut.y) / pinchedOut.scale).toBeCloseTo(worldBeforeY, 3);

    // Trackpad Reverse-Pinch (ctrlKey wheel deltaY < 0) -> Zoom IN
    const reversePinchedIn = computeFocalPinchZoom({
      camera: startCam,
      focalPoint: cursor,
      deltaY: -45,
      minScale: 0.4,
      maxScale: 2.2,
    });
    expect(reversePinchedIn.scale).toBeGreaterThan(startCam.scale);
    expect((cursor.x - reversePinchedIn.x) / reversePinchedIn.scale).toBeCloseTo(worldBeforeX, 3);
    expect((cursor.y - reversePinchedIn.y) / reversePinchedIn.scale).toBeCloseTo(worldBeforeY, 3);

    // Touchscreen Pinch (shrinking distance) -> Zoom OUT anchored on midpoint
    const mid = { x: 400, y: 350 };
    const worldMidX = (mid.x - startCam.x) / startCam.scale;
    const worldMidY = (mid.y - startCam.y) / startCam.scale;
    const touchPinchOut = computeTwoFingerTouchStep({
      camera: startCam,
      prevP1: { x: 300, y: 350 },
      prevP2: { x: 500, y: 350 },
      nextP1: { x: 340, y: 350 },
      nextP2: { x: 460, y: 350 },
      minScale: 0.4,
      maxScale: 2.2,
    });
    expect(touchPinchOut.camera.scale).toBeLessThan(startCam.scale);
    expect((mid.x - touchPinchOut.camera.x) / touchPinchOut.camera.scale).toBeCloseTo(worldMidX, 3);
    expect((mid.y - touchPinchOut.camera.y) / touchPinchOut.camera.scale).toBeCloseTo(worldMidY, 3);

    // Touchscreen Reverse-Pinch (expanding distance) -> Zoom IN anchored on midpoint
    const touchReversePinchIn = computeTwoFingerTouchStep({
      camera: startCam,
      prevP1: { x: 340, y: 350 },
      prevP2: { x: 460, y: 350 },
      nextP1: { x: 280, y: 350 },
      nextP2: { x: 520, y: 350 },
      minScale: 0.4,
      maxScale: 2.2,
    });
    expect(touchReversePinchIn.camera.scale).toBeGreaterThan(startCam.scale);
    expect((mid.x - touchReversePinchIn.camera.x) / touchReversePinchIn.camera.scale).toBeCloseTo(worldMidX, 3);
    expect((mid.y - touchReversePinchIn.camera.y) / touchReversePinchIn.camera.scale).toBeCloseTo(worldMidY, 3);
  });

  it('3. routes hold (>= 180ms) 5-way gestures: Up->eliminate (0 EMA drift), Fast Down->active thread, Drag Down->selected public/DM thread, Left->compare auto-launch, Right->shortlist + Cmd+Z + SQLite v5', () => {
    const rt = useTripRegistryStore.getState().getActiveRuntime();
    const itemA = CATALOG_ITEMS[0];
    const itemB = CATALOG_ITEMS[1];
    const itemC = CATALOG_ITEMS[2];

    // (a) Hold + Swipe Up -> session elimination (0 EMA drift) + Cmd+Z undo
    const upOutcome = resolveCardGestureRelease({
      phase: 'swiping',
      elapsedMs: HOLD_ARM_MS + 140,
      dx: 6,
      dy: -94,
      vy: -0.7,
      itemId: itemA.id,
      hoveredThreadTarget: null,
    });
    expect(upOutcome).toEqual({ action: 'throw_away', itemId: itemA.id });
    const emaBefore = { ...useLayer4Store.getState().getContext(rt.tripId).emaTendencies };
    executeCardGestureOutcome(upOutcome);
    expect(useSpatialStore.getState().eliminatedIds).toContain(itemA.id);
    expect(useLayer4Store.getState().getContext(rt.tripId).emaTendencies).toEqual(emaBefore);
    useSpatialStore.getState().undoActiveTrip();
    expect(useSpatialStore.getState().eliminatedIds).not.toContain(itemA.id);

    // (b) Hold + Fast Swipe Down (vy >= 0.55 px/ms) -> drops into active/default thread (#trip-general)
    const fastDownOutcome = resolveCardGestureRelease({
      phase: 'dragging_to_thread',
      elapsedMs: HOLD_ARM_MS + 90,
      dx: 4,
      dy: 84,
      vy: 0.78,
      itemId: itemA.id,
      hoveredThreadTarget: 'dm:user-alex',
    });
    expect(fastDownOutcome).toEqual({ action: 'drop_active_thread', itemId: itemA.id });
    executeCardGestureOutcome(fastDownOutcome);
    expect(rt.multiDoc.listChannelMessages('#trip-general').some((m) => m.cardTokens?.[0]?.itemId === itemA.id)).toBe(true);

    // (c) Hold + Controlled Drag Down (vy < 0.55 px/ms) over selected public channel & isolated 1:1 DM
    const dragPublic = resolveCardGestureRelease({
      phase: 'dragging_to_thread',
      elapsedMs: HOLD_ARM_MS + 420,
      dx: 12,
      dy: 110,
      vy: 0.14,
      itemId: itemB.id,
      hoveredThreadTarget: '#dawn-hike-crew',
    });
    expect(dragPublic).toEqual({ action: 'drop_selected_thread', itemId: itemB.id, target: '#dawn-hike-crew' });
    executeCardGestureOutcome(dragPublic);
    expect(rt.multiDoc.listChannelMessages('#dawn-hike-crew').some((m) => m.cardTokens?.[0]?.itemId === itemB.id)).toBe(true);

    const dragDm = resolveCardGestureRelease({
      phase: 'dragging_to_thread',
      elapsedMs: HOLD_ARM_MS + 460,
      dx: -8,
      dy: 120,
      vy: 0.12,
      itemId: itemC.id,
      hoveredThreadTarget: 'dm:user-alex',
    });
    expect(dragDm).toEqual({ action: 'drop_selected_thread', itemId: itemC.id, target: 'dm:user-alex' });
    executeCardGestureOutcome(dragDm);
    const activeUser = useTripRegistryStore.getState().getActiveUser();
    const actor: CrdtActor = { peerId: activeUser.id, displayName: activeUser.name, role: activeUser.role, archetype: activeUser.archetype };
    const dmMsgs = rt.multiDoc.readDirectMessages(actor, activeUser.id, 'user-alex');
    expect(dmMsgs.some((m) => m.cardTokens?.[0]?.itemId === itemC.id)).toBe(true);
    // Strict pairwise isolation: DM drop never appears in public #trip-general
    expect(rt.multiDoc.listChannelMessages('#trip-general').some((m) => m.cardTokens?.[0]?.itemId === itemC.id)).toBe(false);

    // (d) Hold + Swipe Left -> 1st queues (1/2 + flash), 2nd auto-launches Compare & pushes cameraReturnStack
    useSpatialStore.setState({ camera: { x: -777.25, y: -444.5, scale: 1.12 }, committedScale: 1.12, lodStage: 'LOD 1' });
    const left1 = resolveCardGestureRelease({
      phase: 'swiping', elapsedMs: 260, dx: -95, dy: 8, vy: 0, itemId: itemA.id, hoveredThreadTarget: null,
    });
    expect(left1).toEqual({ action: 'add_compare', itemId: itemA.id });
    executeCardGestureOutcome(left1);
    expect(useSpatialStore.getState().compareTrayIds).toEqual([itemA.id]);
    expect(useGestureStore.getState().comparePillFlash).toBe(true);
    expect(useSpatialStore.getState().compareOverlayOpen).toBe(false);

    const left2 = resolveCardGestureRelease({
      phase: 'swiping', elapsedMs: 260, dx: -96, dy: -6, vy: 0, itemId: itemB.id, hoveredThreadTarget: null,
    });
    executeCardGestureOutcome(left2);
    expect(useSpatialStore.getState().compareOverlayOpen).toBe(true);
    expect(useSpatialStore.getState().compareItemIds).toEqual([itemA.id, itemB.id]);
    expect(cameraReturnStack.peek(rt.tripId)?.x).toBeCloseTo(-777.25, 3);

    // (e) Hold + Swipe Right -> adds to per-trip Shortlist (TripRuntime + publicRoomDoc + SQLite v5) & reversible via Cmd+Z
    const rightOutcome = resolveCardGestureRelease({
      phase: 'swiping', elapsedMs: 290, dx: 98, dy: 5, vy: 0, itemId: itemA.id, hoveredThreadTarget: null,
    });
    expect(rightOutcome).toEqual({ action: 'add_shortlist', itemId: itemA.id });
    executeCardGestureOutcome(rightOutcome);
    expect(useGestureStore.getState().getShortlistIds(rt.tripId)).toContain(itemA.id);
    expect(rt.shortlistIds).toContain(itemA.id);
    expect(rt.multiDoc.getPublicSnapshot().shortlistIds).toContain(itemA.id);

    // Persist shortlist via SQLite v5 store
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v2-shortlist-'));
    tempDirs.push(dir);
    const db = new OasisSqliteStore(path.join(dir, 'oasis-v2.sqlite'));
    expect(db.getUserVersion()).toBeGreaterThanOrEqual(5);
    db.saveTripShortlist(rt.tripId, rt.shortlistIds);
    expect(db.loadTripShortlist(rt.tripId)).toEqual([itemA.id]);
    db.close();

    // Reversible Cmd+Z undoes shortlist addition cleanly
    useSpatialStore.getState().undoActiveTrip();
    expect(useGestureStore.getState().getShortlistIds(rt.tripId)).not.toContain(itemA.id);
    expect(rt.multiDoc.getPublicSnapshot().shortlistIds).not.toContain(itemA.id);
  });

  it('4. preserves original pre-click camera snapshot across LOD 3 -> LOD 4 drill-down and restores exact { x, y, scale, committedScale } (< 0.001 tolerance) on Esc / X', () => {
    const stack = new CameraReturnStack();
    const tripId = 'trip-maui-villa';
    const preClick: CameraReturnSnapshot = {
      x: -1142.375,
      y: -788.625,
      scale: 0.7425,
      committedScale: 0.7425,
      lodStage: 'LOD 0',
      sourceItemId: CATALOG_ITEMS[0].id,
      capturedAt: 1000,
    };

    // Short click (< 180ms, < 8px travel) classifies cleanly as focus_card
    const clickOutcome = resolveCardGestureRelease({
      phase: 'pressing',
      elapsedMs: 65,
      dx: 2,
      dy: -3,
      vy: 0,
      itemId: CATALOG_ITEMS[0].id,
      hoveredThreadTarget: null,
    });
    expect(clickOutcome).toEqual({ action: 'focus_card', itemId: CATALOG_ITEMS[0].id });

    // Entering LOD 3 pushes exact pre-click snapshot
    expect(stack.pushOnEntry(tripId, preClick, false)).toBe(true);

    // Drilling deeper into LOD 4 inside the same overlay MUST NOT overwrite pre-click snapshot
    const intermediateLod3: CameraReturnSnapshot = {
      x: -2400,
      y: -1650,
      scale: 1.92,
      committedScale: 1.92,
      lodStage: 'LOD 3',
      sourceItemId: CATALOG_ITEMS[0].id,
      capturedAt: 2000,
    };
    expect(stack.pushOnEntry(tripId, intermediateLod3, true)).toBe(false);
    expect(stack.depth(tripId)).toBe(1);

    // Esc or X pops exact original pre-click coordinates within < 0.001 tolerance
    const restored = stack.popOnExit(tripId);
    expect(restored).not.toBeNull();
    expect(Math.abs(restored!.x - preClick.x)).toBeLessThan(0.001);
    expect(Math.abs(restored!.y - preClick.y)).toBeLessThan(0.001);
    expect(Math.abs(restored!.scale - preClick.scale)).toBeLessThan(0.001);
    expect(Math.abs(restored!.committedScale - preClick.committedScale)).toBeLessThan(0.001);
    expect(restored!.lodStage).toBe('LOD 0');
    expect(stack.popOnExit(tripId)).toBeNull();
  });
});
