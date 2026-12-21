import { describe, expect, it } from 'vitest';
import {
  buildMicroQuantileTreemap,
  CATALOG_ITEMS,
  commandBus,
  computeSpatialFocusDuckingGains,
  createDefaultSaliencePolicy,
  DUCKED_OUTSIDE_GAIN,
  findNextTileBy2DRaycast,
  FULL_GAIN,
  matchReflexVoiceCommand,
  SpeculativeVadCoordinator,
} from '@oasis/shared';

describe('Layer 5 — Spatial Voice Focus-Ducking, Lane 3 VAD Reflex Grammar & 2D A11y Raycast', () => {
  it('ducks outside peers to 0.28 when 2+ peers co-focus an itemId at LOD 3+ and restores 1.0 immediately on zoom-out to LOD 2B', () => {
    const peers = [
      { peerId: 'peer-sarah', displayName: 'Sarah', currentLod: 'LOD 3' as const, focusedItemId: 'hero-maui-villa' },
      { peerId: 'peer-marcus', displayName: 'Marcus', currentLod: 'LOD 1' as const, focusedItemId: null },
      { peerId: '@oasis', displayName: '@oasis', currentLod: 'LOD 3' as const, focusedItemId: 'hero-maui-villa', isAiCopilot: true },
    ];

    const coFocused = computeSpatialFocusDuckingGains({
      localPeerId: 'user-maya',
      localLod: 'LOD 3',
      localFocusedItemId: 'hero-maui-villa',
      peers,
    });
    expect(coFocused.subHuddleActive).toBe(true);
    expect(coFocused.gainsByPeerId['peer-sarah'].gain).toBe(FULL_GAIN);
    expect(coFocused.gainsByPeerId['peer-sarah'].ducked).toBe(false);
    expect(coFocused.gainsByPeerId['@oasis'].gain).toBe(FULL_GAIN);
    expect(coFocused.gainsByPeerId['peer-marcus'].gain).toBe(DUCKED_OUTSIDE_GAIN);
    expect(coFocused.gainsByPeerId['peer-marcus'].ducked).toBe(true);

    // Zooming out to LOD 2B restores all peers to 1.0 immediately
    const zoomedOut = computeSpatialFocusDuckingGains({
      localPeerId: 'user-maya',
      localLod: 'LOD 2B',
      localFocusedItemId: null,
      peers,
    });
    expect(zoomedOut.subHuddleActive).toBe(false);
    expect(zoomedOut.gainsByPeerId['peer-marcus'].gain).toBe(FULL_GAIN);
    expect(zoomedOut.gainsByPeerId['peer-marcus'].ducked).toBe(false);
  });

  it('matches all required Reflex Voice Grammar phrases locally in <50ms and halts automated motion on VAD barge-in', () => {
    const phrases: Array<[string, string]> = [
      ['on-trip mode', 'set_view_mode'],
      ['planning mode', 'set_view_mode'],
      ['advisor mode', 'set_view_mode'],
      ['switch to map', 'toggle_vector_map'],
      ['switch to mosaic', 'toggle_vector_map'],
      ['now locked', 'set_now_locked'],
      ['send card to chat', 'send_card_to_chat'],
      ['move chat card to grid', 'pull_chat_card_to_grid'],
      ['open chat', 'open_chat'],
      ['dm oasis', 'dm_oasis'],
      ['share clipboard', 'share_clipboard'],
      ['apply audible a', 'apply_audible'],
      ['apply audible b', 'apply_audible'],
    ];

    for (const [utterance, expectedAction] of phrases) {
      const m = matchReflexVoiceCommand(utterance);
      expect(m, `Expected match for "${utterance}"`).not.toBeNull();
      expect(m!.action).toBe(expectedAction);
      expect(m!.latencyMs).toBeLessThan(50);
    }

    // Lane 3 VAD barge-in halts active AI camera glide immediately via commandBus
    let halted = false;
    commandBus.setActiveGlide('ai_mcp');
    const unreg = commandBus.onCancelGlide(() => {
      halted = true;
    });
    const vad = new SpeculativeVadCoordinator();
    const onset = vad.handleSpeechOnset(Date.now() + 1000);
    expect(halted).toBe(true);
    expect(onset.decision.cancelledActiveGlide).toBe(true);
    expect(onset.bargeInLatencyMs).toBeLessThan(50);
    unreg();

    const pre = vad.handlePartialTranscript('switch to map', onset.onsetMs + 260);
    expect(pre.prewarmedMatch?.action).toBe('toggle_vector_map');
    expect(pre.readyToCommit).toBe(true);
  });

  it('traverses irregular squarified treemap rects predictably in all 4 arrow directions via 2D centroid/edge raycast', () => {
    const layout = buildMicroQuantileTreemap({
      requestId: 1,
      items: CATALOG_ITEMS.slice(0, 60),
      xAxis: 'effectiveCost',
      yAxis: 'rating',
      effectiveCostMode: true,
      searchMode: 'reflow',
      saliencePolicy: createDefaultSaliencePolicy(),
    });
    const rects = Object.values(layout.rectsById);
    expect(rects.length).toBeGreaterThan(20);

    // Pick a central rect so all 4 directions have neighbors
    const sortedX = [...rects].sort((a, b) => a.x - b.x);
    const mid = sortedX[Math.floor(sortedX.length / 2)];
    const midCx = mid.x + mid.width / 2;
    const midCy = mid.y + mid.height / 2;

    const rightId = findNextTileBy2DRaycast(rects, mid.id, 'ArrowRight');
    const leftId = findNextTileBy2DRaycast(rects, mid.id, 'ArrowLeft');
    expect(rightId).not.toBeNull();
    expect(leftId).not.toBeNull();

    const rightRect = layout.rectsById[rightId!];
    const leftRect = layout.rectsById[leftId!];
    expect(rightRect.x + rightRect.width / 2).toBeGreaterThan(midCx);
    expect(leftRect.x + leftRect.width / 2).toBeLessThan(midCx);

    // Pick top/bottom checks from vertical median
    const sortedY = [...rects].sort((a, b) => a.y - b.y);
    const vMid = sortedY[Math.floor(sortedY.length / 2)];
    const vMidCy = vMid.y + vMid.height / 2;
    const downId = findNextTileBy2DRaycast(rects, vMid.id, 'ArrowDown');
    const upId = findNextTileBy2DRaycast(rects, vMid.id, 'ArrowUp');
    expect(downId).not.toBeNull();
    expect(upId).not.toBeNull();
    expect(layout.rectsById[downId!].y + layout.rectsById[downId!].height / 2).toBeGreaterThan(vMidCy);
    expect(layout.rectsById[upId!].y + layout.rectsById[upId!].height / 2).toBeLessThan(vMidCy);
    expect(midCy).toBeGreaterThanOrEqual(0);
  });
});
