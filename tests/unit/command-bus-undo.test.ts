import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PriorityCommandBus, SOURCE_PRIORITY } from '@oasis/shared';

describe('Reversible Priority Command Bus & Per-Trip Undo/Redo', () => {
  let bus: PriorityCommandBus;

  beforeEach(() => {
    bus = new PriorityCommandBus();
  });

  it('enforces strict precedence: Direct Human > Voice Barge-In > AI/MCP > Background Reflow', () => {
    expect(SOURCE_PRIORITY.human).toBeGreaterThan(SOURCE_PRIORITY.voice);
    expect(SOURCE_PRIORITY.voice).toBeGreaterThan(SOURCE_PRIORITY.ai_mcp);
    expect(SOURCE_PRIORITY.ai_mcp).toBeGreaterThan(SOURCE_PRIORITY.background);

    const onCancel = vi.fn();
    bus.onCancelGlide(onCancel);

    // Start an AI/MCP glide
    const aiGlide = bus.dispatch('ai_mcp', 'CAMERA_GLIDE', () => {}, undefined, 1000);
    expect(aiGlide.accepted).toBe(true);
    expect(bus.getActiveGlideSource()).toBe('ai_mcp');

    // Background reflow cannot preempt AI glide
    const bgAttempt = bus.dispatch('background', 'CAMERA_GLIDE', () => {}, undefined, 1010);
    expect(bgAttempt.accepted).toBe(false);
    expect(bus.getActiveGlideSource()).toBe('ai_mcp');

    // Voice Barge-In preempts AI glide
    const voiceAttempt = bus.dispatch('voice', 'CAMERA_GLIDE', () => {}, undefined, 1020);
    expect(voiceAttempt.accepted).toBe(true);
    expect(voiceAttempt.cancelledActiveGlide).toBe(true);
    expect(bus.getActiveGlideSource()).toBe('voice');
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Direct Human Touch/Drag preempts Voice glide immediately and blocks follow-up AI moves
    const interrupted = bus.signalHumanInterrupt(1030);
    expect(interrupted).toBe(true);
    expect(bus.getActiveGlideSource()).toBeNull();
    expect(onCancel).toHaveBeenCalledTimes(2);

    const blockedAi = bus.dispatch('ai_mcp', 'CAMERA_GLIDE', () => {}, undefined, 1100);
    expect(blockedAi.accepted).toBe(false);
  });

  it('halts active automated camera glides immediately on double-Esc within 450ms', () => {
    const onCancel = vi.fn();
    bus.onCancelGlide(onCancel);
    bus.dispatch('ai_mcp', 'CAMERA_GLIDE', () => {}, undefined, 2000);

    expect(bus.handleEscapePress(2100).isDoubleEsc).toBe(false);
    expect(bus.getActiveGlideSource()).toBe('ai_mcp');

    expect(bus.handleEscapePress(2350).isDoubleEsc).toBe(true);
    expect(bus.getActiveGlideSource()).toBeNull();
    expect(onCancel).toHaveBeenCalledWith('Double-Esc emergency halt');
  });

  it('records and reverses axis swaps, filter edits, eliminations, TripDock pins, and AI Drive mutations per tripId', () => {
    const tripA = { xAxis: 'price', query: '', eliminated: [] as string[], pinned: [] as string[] };
    const tripB = { xAxis: 'durationHours', pinned: [] as string[] };

    // 1. Axis swap on Trip A
    bus.dispatchTransaction({
      tripId: 'trip-a',
      source: 'human',
      kind: 'axis_swap',
      label: 'Swap X to effectiveCost',
      apply: () => { tripA.xAxis = 'effectiveCost'; },
      revert: () => { tripA.xAxis = 'price'; },
    });

    // 2. Filter edit on Trip A
    bus.dispatchTransaction({
      tripId: 'trip-a',
      source: 'human',
      kind: 'filter_edit',
      label: 'Filter Maui',
      apply: () => { tripA.query = 'Maui'; },
      revert: () => { tripA.query = ''; },
    });

    // 3. Card elimination on Trip A
    bus.dispatchTransaction({
      tripId: 'trip-a',
      source: 'human',
      kind: 'card_elimination',
      label: 'Dismiss card',
      apply: () => { tripA.eliminated = ['item-1']; },
      revert: () => { tripA.eliminated = []; },
    });

    // 4. TripDock pin via AI Drive Mode on Trip A
    bus.dispatchTransaction({
      tripId: 'trip-a',
      source: 'ai_mcp',
      kind: 'ai_drive_mutation',
      label: 'AI Drive Pin Maui Club',
      apply: () => { tripA.pinned = ['mvc-maui-ocean-club']; },
      revert: () => { tripA.pinned = []; },
    });

    // Separate mutation on Trip B (must remain completely isolated!)
    bus.dispatchTransaction({
      tripId: 'trip-b',
      source: 'human',
      kind: 'trip_dock_pin',
      label: 'Pin Tokyo Hotel',
      apply: () => { tripB.pinned = ['tokyo-hotel-1']; },
      revert: () => { tripB.pinned = []; },
    });

    expect(bus.getTripHistorySnapshot('trip-a').undoCount).toBe(4);
    expect(bus.getTripHistorySnapshot('trip-b').undoCount).toBe(1);

    // Cmd+Z twice on Trip A -> reverts AI Drive pin & card elimination without affecting Trip B
    bus.undo('trip-a');
    expect(tripA.pinned).toEqual([]);
    expect(tripB.pinned).toEqual(['tokyo-hotel-1']);

    bus.undo('trip-a');
    expect(tripA.eliminated).toEqual([]);
    expect(bus.canRedo('trip-a')).toBe(true);
    expect(bus.canRedo('trip-b')).toBe(false);

    // Cmd+Shift+Z on Trip A -> restores card elimination
    bus.redo('trip-a');
    expect(tripA.eliminated).toEqual(['item-1']);

    // New mutation on Trip A clears Trip A redo branch only
    bus.dispatchTransaction({
      tripId: 'trip-a',
      source: 'human',
      kind: 'trip_dock_pin',
      label: 'Pin Ko Olina',
      apply: () => { tripA.pinned = ['mvc-ko-olina-beach-club']; },
      revert: () => { tripA.pinned = []; },
    });
    expect(bus.canRedo('trip-a')).toBe(false);
    expect(tripA.pinned).toEqual(['mvc-ko-olina-beach-club']);
    expect(bus.canUndo('trip-b')).toBe(true);

    // Undo Trip B cleanly
    bus.undo('trip-b');
    expect(tripB.pinned).toEqual([]);
  });
});
