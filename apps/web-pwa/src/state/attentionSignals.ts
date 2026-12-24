import { create } from 'zustand';
import type {
  AttentionContext, AttentionSignal, CardAttention, CardPollRecord, CardVoteRecord, DisruptionAudibleBundle,
  DisruptionRippleStep, GroupDeadlockResolution, ProactiveWatcherAlert,
} from '@oasis/shared';
import { useSpatialStore, type SpatialStoreState } from './useSpatialStore';

/** What the trip orchestrator said matters, per trip, until it is replaced or cleared. */
export interface SkillPriorities {
  signals: AttentionSignal[];
  /** Goes up each time the person's own request (or undo) changed the list, so the view may follow it. */
  asked: number;
}
export const useSkillPriorities = create<Record<string, SkillPriorities>>(() => ({}));

/** What the other stores know about a trip, and what the person looking at it can see. */
export interface TripFacts extends Pick<AttentionContext, 'hiddenIds' | 'onlyIds'> {
  alerts: readonly ProactiveWatcherAlert[];
  /** Only while travelling. */
  disruption: DisruptionAudibleBundle | null;
  deadlock: GroupDeadlockResolution | null;
  winnerId: string | null;
  votes: Record<string, CardVoteRecord>;
  polls: Record<string, CardPollRecord>;
}

/** Filled in by mosaicAttention.ts. Those stores build layouts while they load, so importing them here would be a loop. */
let readTripFacts: (tripId: string) => TripFacts | null = () => null;
export const setTripFactsReader = (read: typeof readTripFacts): void => { readTripFacts = read; };

const ALERT_URGENCY: Record<ProactiveWatcherAlert['severity'], number> = { critical: 0.92, warning: 0.65, info: 0.42 };

function duration(minutes: number): string {
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ');
}

/** Empty when there is nothing to say: 0 minutes is not late. */
const RIPPLE_REASON: Record<DisruptionRippleStep['impact'], (minutes: number) => string> = {
  delayed: (m) => duration(m) && `Running ${duration(m)} late`,
  missed_connection: () => 'You may miss this connection',
  late_checkin: (m) => duration(m) && `Check-in will be ${duration(m)} late`,
  pushed_reservation: () => 'This booking needs a new time',
  cancelled_outdoor: () => 'Called off by the weather',
};

function tripSignals({ alerts, disruption }: TripFacts, segments: SpatialStoreState['tripSegments']): AttentionSignal[] {
  const out: AttentionSignal[] = [];
  for (const alert of alerts) {
    if (alert.itemId) out.push({ itemId: alert.itemId, band: 'cliff', urgency: ALERT_URGENCY[alert.severity], reason: alert.title.slice(0, 60), source: 'trip' });
  }
  disruption?.rippleChain.forEach((step, i) => {
    const itemId = segments.find((s) => s.id === step.segmentId)?.itemId;
    const reason = RIPPLE_REASON[step.impact](step.deltaMinutes);
    if (itemId && reason) out.push({ itemId, band: 'anchor', urgency: i === 0 ? 1 : 0.8, reason, source: 'trip' });
  });
  const swap = disruption?.audibleB.replacementItem;
  if (swap) out.push({ itemId: swap.id, band: 'anchor', urgency: 0.9, reason: 'Ready to swap in', source: 'trip' });
  return out;
}

function groupSignals({ votes, polls, deadlock, winnerId }: TripFacts): AttentionSignal[] {
  const out: AttentionSignal[] = [];
  const add = (itemId: string, urgency: number, reason: string) =>
    out.push({ itemId, band: 'constraint', urgency, reason, source: 'group' });
  for (const [itemId, { upvotes, vetoes }] of Object.entries(votes)) {
    const yes = upvotes.length, no = vetoes.length;
    if (yes && no) add(itemId, 0.8, `Your group is split: ${yes} for, ${no} against`);
    // One vote is an opinion, so it nudges the card without lifting it over everything else.
    else if (yes) add(itemId, Math.min(0.9, 0.3 + yes * 0.15), yes === 1 ? '1 vote from your group' : `${yes} votes from your group`);
  }
  for (const { itemId } of Object.values(polls)) add(itemId, 0.7, 'Your group is voting on this');
  if (winnerId) add(winnerId, 0.85, "Won your group's vote");
  else for (const item of deadlock?.paretoBridgeItems ?? []) add(item.id, 0.75, 'Suits both sides of your group');
  return out;
}

/** Only step-free needs: the catalog says nothing about allergens, so an allergy can't point at a card. */
function safetySignals({ tripDna, items, tripSegments }: TripView): AttentionSignal[] {
  const powered = tripDna.subTriggers.includes('powered_mobility_aid');
  if (!powered && !tripDna.subTriggers.includes('manual_wheelchair_or_step_free')) return [];
  const booked = new Set(tripSegments.map((s) => s.itemId));
  const out: AttentionSignal[] = [];
  for (const { id, traitPhysics: t } of items) {
    const fits = t.stepFreeEntry && t.stepFreeDoorWidthIn >= (powered ? 36 : 32);
    if (booked.has(id) && !fits) out.push({ itemId: id, band: 'safety', urgency: 1, reason: 'In your trip, but not step-free', source: 'trip' });
    else if (fits && t.rollInShower) out.push({ itemId: id, band: 'safety', urgency: 0.4, reason: 'Step-free, with a roll-in shower', source: 'trip' });
  }
  return out;
}

type TripView = Pick<SpatialStoreState, 'activeTripId' | 'tripDna' | 'items' | 'tripSegments'>;

/** Everything Oasis knows about what matters now in a trip. Every layout is built with this. */
export function buildAttentionContext(trip: TripView = useSpatialStore.getState()): AttentionContext {
  const facts = readTripFacts(trip.activeTripId);
  return {
    velocityMode: facts?.disruption ? 'crisis_triage' : trip.tripDna.velocityMode,
    scarcityAnchor: trip.tripDna.scarcityAnchor,
    signals: [
      ...(useSkillPriorities.getState()[trip.activeTripId]?.signals ?? []),
      ...(facts ? [...tripSignals(facts, trip.tripSegments), ...groupSignals(facts)] : []),
      ...safetySignals(trip),
    ],
    hiddenIds: facts?.hiddenIds,
    onlyIds: facts?.onlyIds,
  };
}

/** Nearly every card is down to its last few, so that line only helps on the card that matters most. */
export function reasonToShow(attention: CardAttention | undefined): string | null {
  const reason = attention?.reason;
  return reason && (attention.lead || !/^Only \d+ left$/.test(reason)) ? reason : null;
}
