import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyGazeCalibration, assertCommercialSafeGazeModel, buildNumberedTargets,
  COMMERCIAL_GAZE_MODEL_ID, computeEdgeScrollVector, DwellStabilizer,
  executeMcpToolCall, EyeTraxSidecarBridge, FREEFALL_MODES,
  KalmanEmaGazeSmoother, matchReflexVoiceCommand, MediaPipeGazeEngine,
  NINE_DOT_CALIBRATION_GRID, requiresOverlaySafetyConfirmation,
  resolveLookAndSpeakCommand, resolveNumberedVoiceCommand, solveNineDotCalibration,
  type CalibrationSampleInput, type FreeFallOperatingMode, type GazeSmootherMode,
  type McpToolHandler, type NumberedOverlayTarget, type WebSocketLike,
} from '@oasis/shared';

const mad = (xs: readonly number[], c: number) => xs.reduce((a, v) => a + Math.abs(v - c), 0) / xs.length;

describe('Layer 9 — Hands-Free Gaze (m69 / EyeTrax), Opensky Numbered Overlay & FreeFall 4-Mode Governance', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('1. enforces commercial-safe gaze model policy, solves 9-dot affine calibration, releases webcam tracks, and falls back silently when EyeTrax is offline', async () => {
    expect(COMMERCIAL_GAZE_MODEL_ID).toBe('kkrausse/gaze-m69');
    expect(() => assertCommercialSafeGazeModel('kkrausse/gaze-m69')).not.toThrow();
    expect(() => assertCommercialSafeGazeModel('kkrausse/gaze-m68')).toThrow(/m68|forbidden/i);
    expect(() => assertCommercialSafeGazeModel('vendor/gaze-nc-v2')).toThrow(/gaze-nc|forbidden/i);
    expect(() => assertCommercialSafeGazeModel('   ')).toThrow(/empty/i);
    expect(() => new MediaPipeGazeEngine({ modelId: 'kkrausse/gaze-m68' })).toThrow(/m68/i);
    expect(() => new MediaPipeGazeEngine({ modelId: 'custom/gaze-nc' })).toThrow(/gaze-nc/i);

    const samples: CalibrationSampleInput[] = NINE_DOT_CALIBRATION_GRID.map((dot) => {
      const targetX = dot.nx * 1280;
      const targetY = dot.ny * 720;
      return { rawX: (targetX - 42) / 0.92 - 0.04 * targetY, rawY: (targetY + 18) / 1.05 + 0.03 * targetX, targetX, targetY };
    });
    const profile = solveNineDotCalibration(samples, { displayKey: 'mac-retina-1' });
    expect(profile.modelId).toBe(COMMERCIAL_GAZE_MODEL_ID);
    expect(profile.meanErrorPx).toBeLessThan(0.5);
    const mapped = applyGazeCalibration(samples[4].rawX, samples[4].rawY, profile);
    expect(Math.hypot(mapped.x - samples[4].targetX, mapped.y - samples[4].targetY)).toBeLessThan(0.5);

    const trackStops = [vi.fn(), vi.fn()];
    const disposeSpy = vi.fn();
    const engine = new MediaPipeGazeEngine({
      runtimeLoader: async (modelId) => {
        expect(modelId).toBe(COMMERCIAL_GAZE_MODEL_ID);
        return { vision: {}, onnxRuntime: {}, session: { dispose: disposeSpy } };
      },
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => trackStops.map((stop) => ({ stop })) }) },
    });
    engine.setCalibration(profile);
    const started = await engine.start({ mode: 'webcam' });
    expect(started).toMatchObject({ backend: 'mediapipe_m69', zeroFrameUpload: true, zeroDiskRecording: true });
    expect(engine.isRunning()).toBe(true);
    expect(() => engine.setCalibration({ ...profile, modelId: 'kkrausse/gaze-m68' })).toThrow(/m68/i);
    engine.stop();
    expect(engine.isRunning()).toBe(false);
    expect(trackStops[0]).toHaveBeenCalledTimes(1);
    expect(trackStops[1]).toHaveBeenCalledTimes(1);
    expect(disposeSpy).toHaveBeenCalledTimes(1);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fallbackReasons: string[] = [];
    const offlineBridge = new EyeTraxSidecarBridge({
      timeoutMs: 250,
      webSocketFactory: () => {
        const ws: WebSocketLike = { readyState: 0, onopen: null, onmessage: null, onerror: null, onclose: null, send: vi.fn(), close: vi.fn() };
        queueMicrotask(() => ws.onerror?.(new Error('ECONNREFUSED')));
        return ws;
      },
      onFallbackToMediaPipe: (reason) => fallbackReasons.push(reason),
    });
    expect(await offlineBridge.connect()).toBe('offline_fallback');
    expect(offlineBridge.getStatus()).toBe('offline_fallback');
    expect(fallbackReasons).toEqual(['socket_error']);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
  });

  it('2. smooths jitter across kalman_ema/kalman/kde with saccade resets, computes proportional edge scrolling, and stabilizes 450ms dwell', () => {
    const offsets = [28, -32, 24, -26, 30, -29, 25, -27, 31, -30, 22, -24];
    const rawSpread = mad(offsets.map((d) => 640 + d), 640);

    for (const mode of ['kalman_ema', 'kalman', 'kde'] as readonly GazeSmootherMode[]) {
      const smoother = new KalmanEmaGazeSmoother({ mode });
      const out = offsets.map((d, i) =>
        smoother.update({ x: 640 + d, y: 360 - d * 0.5, confidence: 0.92, timestampMs: i * 16, source: 'simulated' }).x,
      );
      expect(mad(out.slice(2), 640)).toBeLessThan(rawSpread);
      const jumped = smoother.update({ x: 1120, y: 180, confidence: 0.95, timestampMs: 240, source: 'simulated' });
      expect(jumped).toMatchObject({ x: 1120, y: 180 });
    }

    expect(computeEdgeScrollVector({ x: 640, y: 360, viewportWidth: 1280, viewportHeight: 720 })).toEqual({ dx: 0, dy: 0, activeEdge: null });
    const leftShallow = computeEdgeScrollVector({ x: 40, y: 360, viewportWidth: 1280, viewportHeight: 720, marginPx: 56 });
    const leftDeep = computeEdgeScrollVector({ x: 8, y: 360, viewportWidth: 1280, viewportHeight: 720, marginPx: 56 });
    expect(leftShallow.activeEdge).toBe('left');
    expect(leftDeep.activeEdge).toBe('left');
    expect(leftDeep.dx).toBeLessThan(leftShallow.dx);
    expect(computeEdgeScrollVector({ x: 1272, y: 360, viewportWidth: 1280, viewportHeight: 720, marginPx: 56 }).dx).toBeGreaterThan(0);
    expect(computeEdgeScrollVector({ x: 640, y: 716, viewportWidth: 1280, viewportHeight: 720, marginPx: 56 }).dy).toBeGreaterThan(0);

    const dwell = new DwellStabilizer({ thresholdMs: 450, saccadeRejectMs: 200, hysteresisExitMs: 110 });
    expect(dwell.update('card-a', 0).committed).toBe(false);
    expect(dwell.update('card-b', 150)).toMatchObject({ isSaccade: true, committed: false, committedTargetId: null });
    expect(dwell.update('card-b', 450).committed).toBe(false);
    expect(dwell.update(null, 470).targetId).toBe('card-b');
    expect(dwell.update('card-b', 520).targetId).toBe('card-b');
    expect(dwell.update('card-b', 600)).toMatchObject({ committed: true, committedTargetId: 'card-b', progress: 1 });
    expect(dwell.update('card-b', 800)).toMatchObject({ committed: false, committedTargetId: 'card-b' });
    expect(dwell.update(null, 850).committedTargetId).toBe('card-b');
    expect(dwell.update(null, 970)).toMatchObject({ targetId: null, committedTargetId: null });
    dwell.update('card-b', 1000);
    expect(dwell.update('card-b', 1450).committed).toBe(true);
  });

  it('3. fuses Look+Speak gaze commands, builds Opensky numbered targets in <10ms, parses numbered speech, and gates mutating/sensitive controls', () => {
    const gazeItemId = 'maui-ocean-club-2br';
    const lookCases: Array<[string, string, boolean]> = [
      ['zoom in', 'zoom_in', false], ['open', 'open', true], ['throw away', 'throw_away', true],
      ['shortlist', 'shortlist', true], ['compare', 'compare', true],
      ['drop in general chat', 'drop_in_general_chat', true], ['pin to trip', 'pin_to_trip', true],
      ['back', 'back', false],
    ];
    for (const [phrase, action, requiresTarget] of lookCases) {
      expect(resolveLookAndSpeakCommand(phrase, gazeItemId)).toMatchObject({ action, targetItemId: gazeItemId, requiresTarget });
    }
    expect(matchReflexVoiceCommand('zoom in')?.action).toBe('zoom_step');
    expect(matchReflexVoiceCommand('open')?.params.gazeAction).toBe('open');
    expect(matchReflexVoiceCommand('throw away')?.params.gazeAction).toBe('throw_away');
    expect(matchReflexVoiceCommand('shortlist')?.params.gazeAction).toBe('shortlist');
    expect(matchReflexVoiceCommand('compare top')?.action).toBe('compare_top');
    expect(matchReflexVoiceCommand('drop in general chat')?.params.gazeAction).toBe('drop_in_general_chat');
    expect(matchReflexVoiceCommand('pin to trip')?.params.gazeAction).toBe('pin_to_trip');
    expect(matchReflexVoiceCommand('back')?.params.gazeAction).toBe('back');
    expect(matchReflexVoiceCommand('click 4')).toMatchObject({ action: 'numbered_control', params: { verb: 'click', index: 4 } });

    const rawTargets: Array<Omit<NumberedOverlayTarget, 'index'>> = Array.from({ length: 120 }, (_, i) => ({
      id: `target-${i}`, label: `Control ${i}`, kind: i % 3 === 0 ? 'card' : 'hud_button',
      rect: { x: ((119 - i) % 10) * 120, y: Math.floor((119 - i) / 10) * 80, width: 100, height: 44 },
      mutating: i === 5, sensitive: i === 9,
    }));
    const t0 = performance.now();
    const numbered = buildNumberedTargets(rawTargets);
    expect(performance.now() - t0).toBeLessThan(10);
    expect(numbered).toHaveLength(120);
    expect(numbered[0]).toMatchObject({ index: 1, rect: { x: 0, y: 0 } });
    expect(numbered[119].index).toBe(120);

    expect(resolveNumberedVoiceCommand('show numbers')?.kind).toBe('show_numbers');
    expect(resolveNumberedVoiceCommand('hide numbers')?.kind).toBe('hide_numbers');
    expect(resolveNumberedVoiceCommand('click 4')).toMatchObject({ kind: 'activate_number', verb: 'click', index: 4 });
    expect(resolveNumberedVoiceCommand('focus 2')).toMatchObject({ kind: 'activate_number', verb: 'focus', index: 2 });
    expect(resolveNumberedVoiceCommand('allow')?.kind).toBe('confirm_allow');
    expect(resolveNumberedVoiceCommand('cancel')?.kind).toBe('confirm_cancel');

    const safeBtn = numbered.find((t) => !t.mutating && !t.sensitive)!;
    const mutatingBtn = numbered.find((t) => t.mutating)!;
    const sensitiveBtn = numbered.find((t) => t.sensitive)!;
    expect(requiresOverlaySafetyConfirmation(safeBtn, 'click')).toBe(false);
    expect(requiresOverlaySafetyConfirmation(safeBtn, 'focus')).toBe(false);
    expect(requiresOverlaySafetyConfirmation(safeBtn, 'throw_away')).toBe(true);
    expect(requiresOverlaySafetyConfirmation(safeBtn, 'pin')).toBe(true);
    expect(requiresOverlaySafetyConfirmation(mutatingBtn, 'click')).toBe(true);
    expect(requiresOverlaySafetyConfirmation(sensitiveBtn, 'focus')).toBe(true);
  });

  it('4. enforces all 4 FreeFall modes via executeMcpToolCall and never bypasses Tier 3 human gates', async () => {
    const actor = { peerId: 'peer-1', role: 'Organizer' as const, archetype: 'solo_traveler' as const };
    const state = { mutations: 0, pinned: [] as string[], axes: 'price:rating' };
    const calls: string[] = [];
    const handler: McpToolHandler = (toolName, args) => {
      calls.push(toolName);
      if (toolName === 'set_spatial_axes') { state.mutations += 1; state.axes = `${String(args.xAxis)}:${String(args.yAxis)}`; }
      if (toolName === 'pin_to_trip') { state.mutations += 1; state.pinned.push(String(args.itemId)); }
      return { ok: true, toolName };
    };

    const dryRes = await executeMcpToolCall({
      toolName: 'set_spatial_axes', args: { xAxis: 'effectiveCost', yAxis: 'rating' },
      context: { tripId: 'trip-1', actor, executionMode: 'dry_run' }, handler,
    });
    expect(dryRes).toMatchObject({ ok: true, status: 'dry_run_preview', ghostDiff: { toolName: 'set_spatial_axes', wouldMutateState: true } });
    expect(calls).toHaveLength(0);
    expect(state.mutations).toBe(0);

    const bgScout = await executeMcpToolCall({ toolName: 'trigger_scout_audit', args: { itemIds: ['item-1'] }, context: { tripId: 'trip-1', actor, executionMode: 'background' }, handler });
    const bgTiles = await executeMcpToolCall({ toolName: 'get_visible_tiles', args: { limit: 10 }, context: { tripId: 'trip-1', actor, executionMode: 'background' }, handler });
    const bgAxes = await executeMcpToolCall({ toolName: 'set_spatial_axes', args: { xAxis: 'durationHours', yAxis: 'rating' }, context: { tripId: 'trip-1', actor, executionMode: 'background' }, handler });
    expect([bgScout.status, bgTiles.status, bgAxes.status]).toEqual(['executed', 'executed', 'deferred_in_background_mode']);
    expect(calls).toEqual(['trigger_scout_audit', 'get_visible_tiles']);
    expect(state.mutations).toBe(0);

    calls.length = 0;
    const guidePin = await executeMcpToolCall({ toolName: 'pin_to_trip', args: { itemId: 'maui-1' }, context: { tripId: 'trip-1', actor, executionMode: 'guide' }, handler });
    expect(guidePin).toMatchObject({ ok: true, status: 'staged_in_guide_mode', spotlightItemIds: ['maui-1'] });
    expect(calls).toEqual(['guide_highlight']);
    expect(state.pinned).toEqual([]);
    expect(state.mutations).toBe(0);

    calls.length = 0;
    const driveAxes = await executeMcpToolCall({ toolName: 'set_spatial_axes', args: { xAxis: 'effectiveCost', yAxis: 'rating' }, context: { tripId: 'trip-1', actor, executionMode: 'drive' }, handler });
    const drivePin = await executeMcpToolCall({ toolName: 'pin_to_trip', args: { itemId: 'maui-1' }, context: { tripId: 'trip-1', actor, executionMode: 'drive' }, handler });
    expect([driveAxes.status, drivePin.status]).toEqual(['executed', 'executed']);
    expect(state).toMatchObject({ axes: 'effectiveCost:rating', pinned: ['maui-1'], mutations: 2 });

    for (const mode of FREEFALL_MODES as readonly FreeFallOperatingMode[]) {
      const before = { calls: calls.length, mutations: state.mutations };
      const tier3 = await executeMcpToolCall({
        toolName: 'apply_audible', args: { audibleId: 'audible_a', fareDeltaUsd: 140 },
        context: { tripId: 'trip-1', actor, executionMode: mode }, handler,
      });
      expect(tier3).toMatchObject({ ok: false, status: 'tier3_human_gate_required' });
      expect(tier3.approvalRequestId).toMatch(/^tier3-/);
      expect(calls.length).toBe(before.calls);
      expect(state.mutations).toBe(before.mutations);
    }
  });
});
