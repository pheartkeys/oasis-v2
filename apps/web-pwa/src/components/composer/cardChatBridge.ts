import {
  PUBLIC_CHANNELS,
  type CardCommentRecord,
  type ComposerTargetId,
  type CrdtActor,
  type DirectMessageRecord,
  type EmbeddedCardTokenPayload,
  type MosaicItem,
  type PublicChannelId,
  type RoomParticipant,
  type RoomThreadMessage,
} from '@oasis/shared';
import { telemetryQueue } from '../../runtime/telemetryQueue';
import { useTripRegistryStore, type TripRuntime } from '../../runtime/tripRegistry';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useSpatialStore } from '../../state/useSpatialStore';

export const OASIS_CARD_MIME = 'application/x-oasis-card';
export const OASIS_TOKEN_MIME = 'application/x-oasis-chat-token';

export const ROOM_PARTICIPANTS: readonly RoomParticipant[] = [
  { id: 'user-maya', name: 'Maya', handle: '@maya', kind: 'human', roleLabel: 'Organizer · Abound', avatarColor: '#F59E0B' },
  { id: 'user-alex', name: 'Alex', handle: '@alex', kind: 'human', roleLabel: 'Co-Planner', avatarColor: '#38BDF8' },
  { id: 'user-sarah', name: 'Sarah', handle: '@sarah', kind: 'human', roleLabel: 'Dawn Hike Crew', avatarColor: '#34D399' },
  { id: 'user-marcus', name: 'Marcus', handle: '@marcus', kind: 'human', roleLabel: 'Spa & Culinary', avatarColor: '#FB7185' },
  { id: 'user-elena', name: 'Elena (Advisor)', handle: '@elena', kind: 'human', roleLabel: 'Luxury Advisor', avatarColor: '#A78BFA' },
  { id: '@oasis', name: '@oasis', handle: '@oasis', kind: 'bot', roleLabel: 'Spatial & Shuttle Bot', avatarColor: '#F59E0B' },
  { id: '@scout', name: '@scout', handle: '@scout', kind: 'bot', roleLabel: 'Zero-Tool Fee & Spec Bot', avatarColor: '#2DD4BF' },
  { id: '@concierge', name: '@concierge', handle: '@concierge', kind: 'bot', roleLabel: 'On-Trip Audibles Bot', avatarColor: '#818CF8' },
];

export function targetName(target: ComposerTargetId): string {
  if (target === 'grid:@oasis') return 'Oasis';
  return target.startsWith('dm:') ? ROOM_PARTICIPANTS.find((p) => `dm:${p.id}` === target)?.name ?? target.slice(3) : target;
}

export const messageBox = (): HTMLTextAreaElement | null => document.querySelector('[data-testid="composer-input"]');

export function toCardTokenPayload(item: MosaicItem): EmbeddedCardTokenPayload {
  return {
    itemId: item.id,
    title: item.title,
    vertical: item.vertical,
    price: item.price,
    effectiveCost: item.effectiveCost,
    rating: item.rating,
    location: item.location,
    ring: item.ring,
  };
}

function resolveChannelId(target: ComposerTargetId): PublicChannelId {
  if ((PUBLIC_CHANNELS as readonly string[]).includes(target)) {
    return target as PublicChannelId;
  }
  return '#trip-general';
}

export function shareCardToTarget(
  rt: TripRuntime,
  actor: CrdtActor,
  item: MosaicItem,
  target: ComposerTargetId,
  note?: string,
): {
  token: EmbeddedCardTokenPayload;
  channelMessage?: RoomThreadMessage;
  directMessage?: DirectMessageRecord;
} {
  const token = toCardTokenPayload(item);
  const body = note?.trim() || `Shared ${item.title} (${item.location}) · $${item.effectiveCost.toLocaleString()} net`;
  const gov = useGovernanceUiStore.getState();

  if (target.startsWith('dm:')) {
    const recipientId = target.slice(3);
    const { message } = rt.multiDoc.sendDirectMessage(actor, recipientId, {
      body,
      cardTokens: [token],
    });
    gov.bumpThreadRevision();
    telemetryQueue.record('card_shared_to_dm', { tripId: rt.tripId, itemId: item.id, recipientId });
    return { token, directMessage: message };
  }

  const channelId = resolveChannelId(target);
  const channelMessage = rt.multiDoc.appendChannelMessage(actor, channelId, {
    body,
    cardTokens: [token],
  });
  gov.bumpThreadRevision();
  telemetryQueue.record('card_shared_to_channel', { tripId: rt.tripId, itemId: item.id, channelId });
  return { token, channelMessage };
}

export function pullTokenToSpatialGrid(itemId: string): { found: boolean; item?: MosaicItem } {
  const sp = useSpatialStore.getState();
  const item = sp.items.find((i) => i.id === itemId);
  if (!item) return { found: false };

  if (sp.eliminatedIds.includes(itemId)) {
    useSpatialStore.setState((s) => ({
      eliminatedIds: s.eliminatedIds.filter((id) => id !== itemId),
      historyRevision: s.historyRevision + 1,
    }));
  }

  const rect = sp.layout.rectsById[itemId];
  if (rect) {
    useSpatialStore.setState({
      camera: {
        ...sp.camera,
        x: Math.round(-(rect.x * sp.camera.scale - sp.viewport.width * 0.38)),
        y: Math.round(-(rect.y * sp.camera.scale - sp.viewport.height * 0.36)),
      },
      lastToast: `Here is ${item.title}`,
    });
  } else {
    sp.setToast(`Here is ${item.title}`);
  }

  useGovernanceUiStore.getState().setGuideHighlights([itemId], `Pulled "${item.title}" from thread onto Spatial Grid`);
  return { found: true, item };
}

export function dropTokenToTripDock(itemId: string): { pinned: boolean; item?: MosaicItem } {
  const sp = useSpatialStore.getState();
  const item = sp.items.find((i) => i.id === itemId);
  if (!item) return { pinned: false };

  const reg = useTripRegistryStore.getState();
  const rt = reg.getActiveRuntime();
  reg.pinSegmentOnTrip(rt.tripId, item, rt.activeBranchId);
  useSpatialStore.setState({
    sidePanel: 'trip',
    lastToast: `Added ${item.title} to ${rt.getActiveBranch().name}`,
  });
  return { pinned: true, item };
}

export function postBridgedCardComment(
  rt: TripRuntime,
  actor: CrdtActor,
  item: MosaicItem,
  body: string,
): { comment: CardCommentRecord; message: RoomThreadMessage } {
  const clean = body.trim();
  const comment = rt.multiDoc.addCardComment(actor, item.id, clean);
  const token = toCardTokenPayload(item);
  const message = rt.multiDoc.appendChannelMessage(actor, '#trip-general', {
    body: clean,
    cardTokens: [token],
    bridgedCommentId: comment.id,
    bridgedItemId: item.id,
  });
  useGovernanceUiStore.getState().bumpThreadRevision();
  return { comment, message };
}

export function replyToBridgedThreadMessage(
  rt: TripRuntime,
  actor: CrdtActor,
  parentMsg: RoomThreadMessage,
  body: string,
): { message: RoomThreadMessage; syncedComment: CardCommentRecord | null } {
  const clean = body.trim();
  const syncedComment = parentMsg.bridgedItemId
    ? rt.multiDoc.addCardComment(actor, parentMsg.bridgedItemId, clean)
    : null;
  const message = rt.multiDoc.appendChannelMessage(actor, parentMsg.channelId, {
    body: clean,
    cardTokens: parentMsg.cardTokens,
    bridgedCommentId: syncedComment?.id ?? parentMsg.bridgedCommentId,
    bridgedItemId: parentMsg.bridgedItemId,
    replyToMessageId: parentMsg.id,
  });
  useGovernanceUiStore.getState().bumpThreadRevision();
  return { message, syncedComment };
}

export interface CardTransferCommandContext {
  rt?: TripRuntime;
  actor?: CrdtActor;
  target?: ComposerTargetId;
}

function resolveDefaultContext(ctx?: CardTransferCommandContext): {
  rt: TripRuntime;
  actor: CrdtActor;
  target: ComposerTargetId;
} {
  const reg = useTripRegistryStore.getState();
  const user = reg.getActiveUser();
  const rt = ctx?.rt ?? reg.getActiveRuntime();
  const actor: CrdtActor = ctx?.actor ?? {
    peerId: user.id,
    displayName: user.name,
    role: user.role,
    archetype: reg.activeArchetype,
  };
  const target = ctx?.target ?? useGovernanceUiStore.getState().activeComposerTarget;
  return { rt, actor, target };
}

function findItemByHint(hint?: string): MosaicItem | undefined {
  const sp = useSpatialStore.getState();
  if (hint) {
    const clean = hint.trim().toLowerCase();
    const exact = sp.items.find((i) => i.id.toLowerCase() === clean);
    if (exact) return exact;
    const fuzzy = sp.items.find(
      (i) => i.id.toLowerCase().includes(clean) || i.title.toLowerCase().includes(clean),
    );
    if (fuzzy) return fuzzy;
  }
  const fallbackId = sp.focusedItemId ?? sp.compareTrayIds[0];
  return (fallbackId ? sp.items.find((i) => i.id === fallbackId) : undefined) ?? sp.items[0];
}

export function executeCardTransferCommand(
  text: string,
  ctx?: CardTransferCommandContext,
): { handled: boolean; summary?: string; itemId?: string } {
  const trimmed = text.trim();
  const { rt, actor, target } = resolveDefaultContext(ctx);

  const shareSlash = trimmed.match(/^\/share-card(?:\s+([^\s]+))?(?:\s+(.+))?$/i);
  if (shareSlash) {
    const item = findItemByHint(shareSlash[1]);
    if (!item) return { handled: true, summary: 'No matching card found to share.' };
    const destTarget: ComposerTargetId = target === 'grid:@oasis' ? '#trip-general' : target;
    shareCardToTarget(rt, actor, item, destTarget, shareSlash[2]);
    useGovernanceUiStore.getState().setThreadSheetOpen(true);
    return { handled: true, itemId: item.id, summary: `Shared "${item.title}" to ${destTarget}` };
  }

  const pullSlash = trimmed.match(/^\/pull-to-grid\s+([^\s]+)$/i);
  if (pullSlash) {
    const item = findItemByHint(pullSlash[1]);
    if (!item) return { handled: true, summary: `Card "${pullSlash[1]}" not found in catalog.` };
    pullTokenToSpatialGrid(item.id);
    return { handled: true, itemId: item.id, summary: `Pulled "${item.title}" onto Spatial Grid` };
  }

  const dropNatural = trimmed.match(
    /^(?:drop|share|send)\s+(?:the\s+)?(?:focused|active|current)\s+card\s+(?:into|to)\s+(#[a-z0-9-]+|dm:[^\s]+)$/i,
  );
  if (dropNatural) {
    const rawDest = dropNatural[1] as ComposerTargetId;
    const dest: ComposerTargetId = (PUBLIC_CHANNELS as readonly string[]).includes(rawDest) || rawDest.startsWith('dm:')
      ? rawDest
      : '#trip-general';
    const item = findItemByHint();
    if (!item) return { handled: true, summary: 'No focused card available.' };
    shareCardToTarget(rt, actor, item, dest);
    useGovernanceUiStore.getState().setActiveComposerTarget(dest);
    useGovernanceUiStore.getState().setThreadSheetOpen(true);
    return { handled: true, itemId: item.id, summary: `Dropped "${item.title}" into ${dest}` };
  }

  return { handled: false };
}

export function bridgeVoiceCardTransfer(
  transcript: string,
  ctx?: CardTransferCommandContext,
): { handled: boolean; summary?: string; itemId?: string } {
  const normalized = transcript
    .trim()
    .replace(/\btrip general\b/i, '#trip-general')
    .replace(/\bflights and stays\b/i, '#flights-and-stays')
    .replace(/\bdawn hike crew\b/i, '#dawn-hike-crew')
    .replace(/\bspa brunch crew\b/i, '#spa-brunch-crew');

  const direct = executeCardTransferCommand(normalized, ctx);
  if (direct.handled) return direct;

  const pullVoice = normalized.match(/^(?:oasis\s+)?pull\s+(?:card\s+)?(.+?)\s+(?:to|onto)\s+(?:the\s+)?grid$/i);
  if (pullVoice) {
    return executeCardTransferCommand(`/pull-to-grid ${pullVoice[1].trim()}`, ctx);
  }
  return { handled: false };
}
