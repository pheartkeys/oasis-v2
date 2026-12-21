import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ONBOARDING_TOUR_MILESTONES,
  OnboardingTourEngine,
  type TourCanvasEventKind,
  type TourMilestoneId,
} from '@oasis/shared';
import {
  ConsentOnboardingSqliteStore,
  LATEST_SQLITE_SCHEMA_VERSION,
  OasisSqliteStore,
} from '../../apps/desktop-electron/src';

const EXPECTED_MILESTONE_SEQUENCE: ReadonlyArray<{
  id: TourMilestoneId;
  event: TourCanvasEventKind;
}> = [
  { id: 'pan_4d_plane', event: 'pan' },
  { id: 'zoom_lod2b_floor', event: 'zoom_lod2b' },
  { id: 'inspect_and_return', event: 'card_focus_return' },
  { id: 'hold_5way_compass', event: 'hold_gesture' },
  { id: 'steer_omnicomposer', event: 'omnicomposer_submit' },
  { id: 'explore_4pod_hud', event: 'hud_explore' },
  { id: 'handsfree_peek', event: 'handsfree_toggle' },
];

describe('Layer 11 — Onboarding 4-Step Wizard, SQLite v10 Persistence & 7-Milestone Gesture Tour', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('1. drives the 4-step wizard (complete & skip paths) and round-trips onboarding_state via SQLite v10', () => {
    const engine = new OnboardingTourEngine();
    expect(engine.getSnapshot()).toMatchObject({
      wizardStep: 1,
      wizardOpen: false,
      wizardCompleted: false,
      wizardSkipped: false,
      tourActive: false,
      progressPct: 0,
    });

    // Complete flow: openWizard(1) -> 2 -> 3 -> 4 -> completeWizard()
    expect(engine.openWizard(1)).toMatchObject({ wizardOpen: true, wizardStep: 1 });
    expect(engine.setWizardStep(2).wizardStep).toBe(2);
    expect(engine.setWizardStep(3).wizardStep).toBe(3);
    expect(engine.setWizardStep(4).wizardStep).toBe(4);
    const completed = engine.completeWizard();
    expect(completed).toMatchObject({
      wizardStep: 4,
      wizardOpen: false,
      wizardCompleted: true,
      wizardSkipped: false,
    });

    // Skip flow from any step
    expect(engine.openWizard(2)).toMatchObject({ wizardOpen: true, wizardStep: 2 });
    const skipped = engine.skipWizard();
    expect(skipped).toMatchObject({
      wizardStep: 2,
      wizardOpen: false,
      wizardCompleted: false,
      wizardSkipped: true,
    });

    // Start tour and resolve two milestones before persisting to SQLite v10
    engine.startTour();
    engine.recordCanvasEvent('pan');
    const prePersist = engine.recordCanvasEvent('zoom_lod2b').snapshot;
    expect(prePersist.completedMilestoneIds).toEqual(['pan_4d_plane', 'zoom_lod2b_floor']);
    expect(prePersist.tourActive).toBe(true);
    expect(prePersist.activeMilestoneId).toBe('inspect_and_return');

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v10-onboarding-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'oasis-v2.sqlite');

    const db1 = new OasisSqliteStore(dbPath);
    expect(LATEST_SQLITE_SCHEMA_VERSION).toBe(10);
    expect(db1.getUserVersion()).toBe(10);

    const store1 = new ConsentOnboardingSqliteStore(db1);
    store1.saveOnboardingState({
      userId: 'user-tour-1',
      wizardStep: prePersist.wizardStep,
      wizardCompleted: prePersist.wizardCompleted,
      wizardSkipped: prePersist.wizardSkipped,
      tourCompletedIdsJson: JSON.stringify(prePersist.completedMilestoneIds),
      tourActive: prePersist.tourActive,
      updatedAt: 1766340000123,
    });

    expect(() =>
      store1.saveOnboardingState({
        userId: 'user-tour-bad',
        wizardStep: 1,
        wizardCompleted: false,
        wizardSkipped: false,
        tourCompletedIdsJson: '{"not":"an array"}',
        tourActive: false,
        updatedAt: Date.now(),
      }),
    ).toThrow(/JSON array/i);
    db1.close();

    // Reopen database and hydrate a fresh engine
    const db2 = new OasisSqliteStore(dbPath);
    expect(db2.getUserVersion()).toBe(10);
    const store2 = new ConsentOnboardingSqliteStore(db2);
    expect(store2.loadOnboardingState('missing-user')).toBeNull();

    const row = store2.loadOnboardingState('user-tour-1');
    expect(row).toEqual({
      userId: 'user-tour-1',
      wizardStep: 2,
      wizardCompleted: false,
      wizardSkipped: true,
      tourCompletedIdsJson: JSON.stringify(['pan_4d_plane', 'zoom_lod2b_floor']),
      tourActive: true,
      updatedAt: 1766340000123,
    });

    const rehydrated = new OnboardingTourEngine({
      wizardStep: row!.wizardStep as 1 | 2 | 3 | 4,
      wizardCompleted: row!.wizardCompleted,
      wizardSkipped: row!.wizardSkipped,
      tourActive: row!.tourActive,
      completedMilestoneIds: JSON.parse(row!.tourCompletedIdsJson) as TourMilestoneId[],
      updatedAt: row!.updatedAt,
    });
    expect(rehydrated.getSnapshot()).toMatchObject({
      wizardStep: 2,
      wizardCompleted: false,
      wizardSkipped: true,
      tourActive: true,
      completedMilestoneIds: ['pan_4d_plane', 'zoom_lod2b_floor'],
      activeMilestoneId: 'inspect_and_return',
      progressPct: Math.round((2 / 7) * 100),
    });

    // Upsert update persists cleanly
    store2.saveOnboardingState({
      userId: 'user-tour-1',
      wizardStep: 4,
      wizardCompleted: true,
      wizardSkipped: false,
      tourCompletedIdsJson: JSON.stringify(EXPECTED_MILESTONE_SEQUENCE.map((m) => m.id)),
      tourActive: false,
      updatedAt: 1766340009999,
    });
    expect(store2.loadOnboardingState('user-tour-1')).toMatchObject({
      wizardStep: 4,
      wizardCompleted: true,
      wizardSkipped: false,
      tourActive: false,
      updatedAt: 1766340009999,
    });
    db2.close();
  });

  it('2. advances all 7 gesture milestones deterministically, ignores out-of-order events, and supports skip/complete to 100%', () => {
    expect(ONBOARDING_TOUR_MILESTONES).toHaveLength(7);
    expect(ONBOARDING_TOUR_MILESTONES.map((m) => ({ id: m.id, event: m.triggerEvent }))).toEqual(
      EXPECTED_MILESTONE_SEQUENCE,
    );

    const engine = new OnboardingTourEngine();
    // Events fired before startTour() are ignored
    expect(engine.recordCanvasEvent('pan').matchedMilestoneId).toBeNull();

    const started = engine.startTour();
    expect(started.tourActive).toBe(true);
    expect(started.activeMilestoneId).toBe('pan_4d_plane');
    expect(started.progressPct).toBe(0);

    // Out-of-order events do not advance progress
    for (const wrongEvent of ['zoom_lod2b', 'hold_gesture', 'handsfree_toggle'] as const) {
      const ignored = engine.recordCanvasEvent(wrongEvent);
      expect(ignored.matchedMilestoneId).toBeNull();
      expect(ignored.snapshot.activeMilestoneId).toBe('pan_4d_plane');
      expect(ignored.snapshot.progressPct).toBe(0);
    }

    // Fire all 7 events in order
    let lastPct = 0;
    for (let i = 0; i < EXPECTED_MILESTONE_SEQUENCE.length; i += 1) {
      const step = EXPECTED_MILESTONE_SEQUENCE[i];
      const result = engine.recordCanvasEvent(step.event);
      expect(result.matchedMilestoneId).toBe(step.id);
      expect(result.snapshot.completedMilestoneIds).toContain(step.id);
      expect(result.snapshot.progressPct).toBeGreaterThan(lastPct);
      lastPct = result.snapshot.progressPct;

      const nextStep = EXPECTED_MILESTONE_SEQUENCE[i + 1];
      if (nextStep) {
        expect(result.snapshot.activeMilestoneId).toBe(nextStep.id);
        expect(result.snapshot.tourActive).toBe(true);
      } else {
        expect(result.snapshot.activeMilestoneId).toBeNull();
        expect(result.snapshot.tourActive).toBe(false);
        expect(result.snapshot.progressPct).toBe(100);
      }
    }

    // Restarting after 100% resets completed/skipped arrays and begins at milestone 1
    const restarted = engine.startTour();
    expect(restarted).toMatchObject({
      tourActive: true,
      activeMilestoneId: 'pan_4d_plane',
      completedMilestoneIds: [],
      skippedMilestoneIds: [],
      progressPct: 0,
    });

    // Mix of skipActiveMilestone() and completeActiveMilestone() reaches 100% cleanly
    engine.skipActiveMilestone(); // pan_4d_plane skipped
    engine.completeActiveMilestone(); // zoom_lod2b_floor completed
    engine.skipActiveMilestone(); // inspect_and_return skipped
    const midStopped = engine.stopTour();
    expect(midStopped.tourActive).toBe(false);
    expect(midStopped.activeMilestoneId).toBeNull();
    expect(midStopped.skippedMilestoneIds).toEqual(['pan_4d_plane', 'inspect_and_return']);
    expect(midStopped.completedMilestoneIds).toEqual(['zoom_lod2b_floor']);

    // Resuming picks up at the next unresolved milestone (hold_5way_compass)
    expect(engine.startTour().activeMilestoneId).toBe('hold_5way_compass');
    engine.completeActiveMilestone();
    engine.completeActiveMilestone();
    engine.skipActiveMilestone();
    const finished = engine.completeActiveMilestone();
    expect(finished.progressPct).toBe(100);
    expect(finished.tourActive).toBe(false);
    expect(finished.activeMilestoneId).toBeNull();
    expect(finished.completedMilestoneIds).toEqual([
      'zoom_lod2b_floor',
      'hold_5way_compass',
      'steer_omnicomposer',
      'handsfree_peek',
    ]);
    expect(finished.skippedMilestoneIds).toEqual([
      'pan_4d_plane',
      'inspect_and_return',
      'explore_4pod_hud',
    ]);
  });
});
