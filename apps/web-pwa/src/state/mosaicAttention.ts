import { useMemo } from 'react';
import {
  cardFacts, commandBus, isSurpriseHiddenFromViewer, WEB_ADDRESS,
  type AttentionContext, type AttentionSignal, type CameraState, type MosaicPriority, type NumberedCard,
} from '@oasis/shared';
import { cameraOnCard, START_SCALE } from '../components/canvas/cameraHelpers';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { buildAttentionContext, reasonToShow, setTripFactsReader, useSkillPriorities } from './attentionSignals';
import { useGestureStore } from './useGestureStore';
import { useGovernanceUiStore } from './useGovernanceUiStore';
import { useLayer4Store } from './useLayer4Store';
import { useLayer5Store } from './useLayer5Store';
import { useLayer10Store } from './useLayer10Store';
import { useSpatialStore } from './useSpatialStore';

const onlyShortlist = (tripId: string) => (s: ReturnType<typeof useGestureStore.getState>): string[] | undefined =>
  s.shortlistFilterOnlyByTrip[tripId] && s.shortlistByTrip[tripId]?.length ? s.shortlistByTrip[tripId] : undefined;

/** What the person at the screen may not see, and the only cards they asked to see. */
function sight(tripId: string): Pick<AttentionContext, 'hiddenIds' | 'onlyIds'> {
  const viewer = useTripRegistryStore.getState().activeUserId;
  const hidden = useLayer5Store.getState().contexts[tripId]?.surprises.filter((s) => isSurpriseHiddenFromViewer(s, viewer));
  return { hiddenIds: hidden?.length ? hidden.map((s) => s.itemId) : undefined, onlyIds: onlyShortlist(tripId)(useGestureStore.getState()) };
}

setTripFactsReader((tripId) => {
  const plan = useLayer5Store.getState().contexts[tripId];
  const runtime = useTripRegistryStore.getState().runtimes.get(tripId);
  const room = runtime?.multiDoc.getPublicSnapshot();
  return {
    ...sight(tripId),
    alerts: useLayer4Store.getState().contexts[tripId]?.watcherAlerts ?? [],
    disruption: (runtime?.viewMode === 'on_trip' && plan?.activeDisruption) || null,
    deadlock: plan?.deadlockResolution ?? null,
    winnerId: plan?.rankedChoiceWinnerId ?? null,
    votes: room?.votes ?? {},
    polls: room?.polls ?? {},
  };
});

/** What matters now, as a value that only changes when it really does, so the mosaic isn't rebuilt for nothing. */
export function useAttentionContext(): AttentionContext {
  const tripId = useSpatialStore((s) => s.activeTripId);
  const items = useSpatialStore((s) => s.items);
  const tripDna = useSpatialStore((s) => s.tripDna);
  const tripSegments = useSpatialStore((s) => s.tripSegments);
  const priorities = useSkillPriorities((s) => s[tripId]);
  const alerts = useLayer4Store((s) => s.contexts[tripId]?.watcherAlerts);
  const plan = useLayer5Store((s) => s.contexts[tripId]);
  const only = useGestureStore(onlyShortlist(tripId));
  const roomRevision = useTripRegistryStore((s) => s.registryRevision);
  const threadRevision = useGovernanceUiStore((s) => s.threadRevision);
  const key = useMemo(
    () => JSON.stringify(buildAttentionContext()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- these are what buildAttentionContext reads
    [tripId, items, tripDna, tripSegments, priorities, alerts, plan, only, roomRevision, threadRevision],
  );
  // A new request from the person counts even if it names the same cards.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => JSON.parse(key) as AttentionContext, [key, priorities?.asked]);
}

/**
 * Cards on screen, most important first. These are the only card numbers in Oasis: the badges people see,
 * the numbers they say ("open three") and the `#3` a model writes all come from here.
 */
export function getNumberedCards(max = 24): NumberedCard[] {
  const { activeTripId, camera, effectiveCostMode, items, layout, viewport } = useSpatialStore.getState();
  // The layout leaves these out too, but the next one may still be on its way.
  const { hiddenIds, onlyIds } = sight(activeTripId);
  const onScreen = (start: number, size: number, offset: number, screen: number) => {
    const middle = (start + size / 2) * camera.scale + offset;
    return middle > 0 && middle < screen;
  };
  return items
    .filter(({ id }) => {
      const r = layout.rectsById[id];
      return r && onScreen(r.x, r.width, camera.x, viewport.width) && onScreen(r.y, r.height, camera.y, viewport.height)
        && !hiddenIds?.includes(id) && (!onlyIds || onlyIds.includes(id));
    })
    .map((item) => ({ item, attention: layout.rectsById[item.id].attention }))
    .sort((a, b) => (a.attention?.rank ?? Infinity) - (b.attention?.rank ?? Infinity))
    .slice(0, max)
    .map(({ item, attention }, i) => ({
      n: i + 1, itemId: item.id, title: item.title,
      price: effectiveCostMode ? item.effectiveCost : item.price, reason: reasonToShow(attention), ...cardFacts(item),
    }));
}

/**
 * What the trip orchestrator thinks matters now. `#N` is looked up in `cards`, the list the model was given,
 * not in whatever is on screen by the time it answers. Undoable. A sponsored card is never one of them, and words
 * with a web address in them never reach a card.
 */
export function setMosaicPriorities(tripId: string, priorities: readonly MosaicPriority[], cards: readonly NumberedCard[]): void {
  const known = new Set(useSpatialStore.getState().items.map((i) => i.id));
  const next = priorities.flatMap(({ ref, urgency, reason }): AttentionSignal[] => {
    const itemId = ref.startsWith('#') ? cards.find((c) => c.n === Number(ref.slice(1)))?.itemId : ref;
    if (!itemId || !known.has(itemId) || !Number.isFinite(urgency) || useLayer10Store.getState().getCommercialMeta(itemId)) return [];
    // Above plain scarcity, which nearly every card has, and below safety and fixed bookings.
    const words = WEB_ADDRESS.test(reason) ? '' : reason.slice(0, 60);
    return [{ itemId, band: 'constraint', urgency: Math.max(0, Math.min(1, urgency)), reason: words, source: 'skill' }];
  });
  const prev = useSkillPriorities.getState()[tripId]?.signals ?? [];
  // An empty list clears; a list that names no real card is a mistake, so the last good one stays.
  if (next.length === 0 && (priorities.length > 0 || prev.length === 0)) return;
  const save = (signals: AttentionSignal[]) => () => {
    useSkillPriorities.setState((s) => ({ [tripId]: { signals, asked: (s[tripId]?.asked ?? 0) + 1 } }));
    useSpatialStore.setState((s) => ({ historyRevision: s.historyRevision + 1 }));
  };
  commandBus.dispatchTransaction({
    tripId, source: 'ai_mcp', kind: 'ai_drive_mutation', label: 'What matters most', apply: save(next), revert: save(prev),
  });
}

let glide: ((target: CameraState) => void) | null = null;
/** The canvas moves its own camera smoothly while it is on screen. */
export const setCardGlide = (fn: typeof glide): void => { glide = fn; };

/** Moves the view to a card, straight away because the person or their model asked for it. */
export function glideToCard(itemId: string): void {
  const s = useSpatialStore.getState();
  const rect = s.layout.rectsById[itemId];
  if (!rect) return;
  s.closeCompareOverlay();
  s.setFocusedItem(null, null);
  const target = cameraOnCard(rect, s.viewport, Math.max(s.camera.scale, START_SCALE));
  if (glide) glide(target);
  else s.setCamera(target);
}
