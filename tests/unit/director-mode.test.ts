import { beforeEach, describe, expect, it } from 'vitest';
import { commandBus } from '@oasis/shared';
import {
  DIRECTOR_ACTS,
  DIRECTOR_DURATION_MS,
  DirectorChoreographer,
} from '../../apps/web-pwa/src/demo/directorChoreographer';
import { useTripRegistryStore } from '../../apps/web-pwa/src/runtime/tripRegistry';
import { useLayer6Store } from '../../apps/web-pwa/src/state/useLayer6Store';

describe('Layer 6 — 120-Second Cmd+Shift+D Narrative Showcase Director Mode', () => {
  let choreographer: DirectorChoreographer;

  beforeEach(() => {
    choreographer = new DirectorChoreographer();
    choreographer.stop();
  });

  it('progresses deterministically across all 6 Acts from 0ms to 120,000ms and settles on hero mosaic', () => {
    expect(DIRECTOR_DURATION_MS).toBe(120_000);
    expect(DIRECTOR_ACTS).toHaveLength(6);

    choreographer.start();
    expect(useLayer6Store.getState().director.active).toBe(true);
    expect(useLayer6Store.getState().director.playing).toBe(true);
    expect(useLayer6Store.getState().director.currentAct).toBe(1);

    // Act 2 (18s–40s): filter + scoped elimination + undo beat
    choreographer.tick(20_000);
    expect(useLayer6Store.getState().director.currentAct).toBe(2);

    // Act 3 (40s–62s): Scout + MVC Reserve + Compare Workbench
    choreographer.tick(22_000);
    expect(useLayer6Store.getState().director.currentAct).toBe(3);

    // Act 4 (62s–82s): Private 1:1 DM @oasis whisper + flight convergence
    choreographer.tick(22_000);
    expect(useLayer6Store.getState().director.currentAct).toBe(4);
    const pubSnap = useTripRegistryStore.getState().getActiveRuntime().multiDoc.getPublicSnapshot();
    expect(pubSnap.anonymousComfortCap).toBeLessThanOrEqual(240);

    // Act 5 (82s–104s): On-Trip morph + Offline Vault + Kona Storm Audible
    choreographer.tick(22_000);
    expect(useLayer6Store.getState().director.currentAct).toBe(5);
    expect(useTripRegistryStore.getState().viewMode).toBe('on_trip');
    expect(useTripRegistryStore.getState().offlineSimMode).toBe(true);

    // Act 6 (104s–120s): Advisor Mission Control + Frontstage + VO Enterprise + Fleet Ops -> Hero settle
    choreographer.tick(22_000);
    expect(useLayer6Store.getState().director.currentAct).toBe(6);
    expect(useLayer6Store.getState().portfolioClients).toHaveLength(14);

    // Advance to final 120,000ms settle
    choreographer.tick(15_000);
    const finalState = useLayer6Store.getState().director;
    expect(finalState.elapsedMs).toBe(DIRECTOR_DURATION_MS);
    expect(finalState.playing).toBe(false);
    expect(useTripRegistryStore.getState().viewMode).toBe('planning');
  });

  it('supports scrubbing, jumpToAct, Clean Capture Chrome (Cmd+Shift+H), and immediate pause on human barge-in', () => {
    choreographer.start();
    choreographer.jumpToAct(6);
    expect(useLayer6Store.getState().director.currentAct).toBe(6);
    expect(useLayer6Store.getState().advisorSubMode).toBe('mission_control');

    // Clean Capture Chrome toggle (Cmd+Shift+H)
    expect(useLayer6Store.getState().director.cleanCaptureChrome).toBe(false);
    expect(choreographer.toggleCleanCaptureChrome()).toBe(true);
    expect(useLayer6Store.getState().director.cleanCaptureChrome).toBe(true);
    expect(choreographer.toggleCleanCaptureChrome()).toBe(false);

    // Immediate human barge-in pause via CommandBus signalHumanInterrupt
    choreographer.resume();
    expect(useLayer6Store.getState().director.playing).toBe(true);
    commandBus.signalHumanInterrupt();
    expect(useLayer6Store.getState().director.playing).toBe(false);
    expect(useLayer6Store.getState().director.pausedByHuman).toBe(true);
  });
});
