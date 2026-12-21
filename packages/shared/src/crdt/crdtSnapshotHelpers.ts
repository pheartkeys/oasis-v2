import * as Y from 'yjs';
import type { TripConstitution } from '../types';
import { canArchetypeAccessDocScope } from '../archetypes/archetypeRegistry';
import {
  PUBLIC_CHANNELS,
  type CardCommentRecord,
  type CardPollRecord,
  type CardVoteRecord,
  type CrdtActor,
  type LocalEnclaveData,
  type PublicChannelId,
  type PublicRoomSnapshot,
  type RoomThreadMessage,
  type ScenarioBranchRecord,
} from './crdtTypes';

export class CrdtPrivacyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CrdtPrivacyError';
  }
}

export function assertCanMutatePublic(actor: CrdtActor): void {
  if (actor.role === 'Viewer') {
    throw new CrdtPrivacyError(`Viewer "${actor.peerId}" cannot mutate publicRoomDoc`);
  }
}

export function assertBackstageAccess(actor: CrdtActor): void {
  if (!canArchetypeAccessDocScope(actor.archetype, actor.role, 'advisor_backstage')) {
    throw new CrdtPrivacyError(
      `Access denied to advisorBackstageDoc for archetype=${actor.archetype}, role=${actor.role}`,
    );
  }
}

export function assertPairwiseDmAccess(actor: CrdtActor, peerA: string, peerB: string): void {
  if (actor.peerId !== peerA && actor.peerId !== peerB) {
    throw new CrdtPrivacyError(
      `Access denied to pairwise DM (${peerA} <-> ${peerB}) for third-party peer "${actor.peerId}"`,
    );
  }
}

export function readPublicRoomSnapshot(tripId: string, publicDoc: Y.Doc): PublicRoomSnapshot {
  const meta = publicDoc.getMap('meta');
  const branchesObj: Record<string, ScenarioBranchRecord> = {};
  publicDoc.getMap<ScenarioBranchRecord>('branches').forEach((v, k) => {
    branchesObj[k] = v;
  });
  const votesObj: Record<string, CardVoteRecord> = {};
  publicDoc.getMap<CardVoteRecord>('votes').forEach((v, k) => {
    votesObj[k] = v;
  });
  const commentsObj: Record<string, CardCommentRecord[]> = {};
  publicDoc.getMap<CardCommentRecord[]>('comments').forEach((v, k) => {
    commentsObj[k] = v;
  });
  const pollsObj: Record<string, CardPollRecord> = {};
  publicDoc.getMap<CardPollRecord>('polls').forEach((v, k) => {
    pollsObj[k] = v;
  });
  const channelsObj = {
    '#trip-general': [],
    '#flights-and-stays': [],
    '#dawn-hike-crew': [],
    '#spa-brunch-crew': [],
  } as Record<PublicChannelId, RoomThreadMessage[]>;
  const chanMap = publicDoc.getMap<RoomThreadMessage[]>('channels');
  for (const ch of PUBLIC_CHANNELS) {
    const existing = chanMap.get(ch);
    if (Array.isArray(existing)) channelsObj[ch] = existing;
  }

  const rawShortlist = meta.get('shortlistIds');
  const shortlistIds = Array.isArray(rawShortlist) ? rawShortlist.map(String) : [];

  return {
    tripId,
    title: String(meta.get('title') ?? ''),
    destination: String(meta.get('destination') ?? ''),
    dates: String(meta.get('dates') ?? ''),
    constitution: (meta.get('constitution') as TripConstitution) ?? { goals: [], pace: 0.5 },
    activeBranchId: String(meta.get('activeBranchId') ?? 'main'),
    anonymousComfortCap: (meta.get('anonymousComfortCap') as number | null) ?? null,
    shortlistIds,
    branches: branchesObj,
    votes: votesObj,
    comments: commentsObj,
    polls: pollsObj,
    channels: channelsObj,
  };
}

export function cloneLocalEnclaveData(enclave: LocalEnclaveData): Readonly<LocalEnclaveData> {
  return {
    loyaltyOverlays: [...enclave.loyaltyOverlays],
    privateMobilityMedicalNotes: [...enclave.privateMobilityMedicalNotes],
    paymentTokens: [...enclave.paymentTokens],
  };
}

export function compactYDocState(oldDoc: Y.Doc, guid: string): {
  freshDoc: Y.Doc;
  beforeBytes: number;
  afterBytes: number;
} {
  const before = Y.encodeStateAsUpdate(oldDoc);
  const freshDoc = new Y.Doc({ guid });
  Y.applyUpdate(freshDoc, before, 'compaction');
  const after = Y.encodeStateAsUpdate(freshDoc);
  oldDoc.destroy();
  return { freshDoc, beforeBytes: before.byteLength, afterBytes: after.byteLength };
}

export function applyAnonymousShuttleDiplomacyCap(publicDoc: Y.Doc, whisperCapUsd: number): void {
  publicDoc.transact(() => {
    const meta = publicDoc.getMap('meta');
    const current = meta.get('anonymousComfortCap') as number | null | undefined;
    const nextCap =
      typeof current === 'number' && current > 0
        ? Math.min(current, whisperCapUsd)
        : whisperCapUsd;
    meta.set('anonymousComfortCap', nextCap);
  }, 'shuttle_diplomacy_anonymous');
}

export function applyPublicVote(
  publicDoc: Y.Doc,
  actor: CrdtActor,
  itemId: string,
  vote: 'upvote' | 'veto' | 'clear',
): void {
  assertCanMutatePublic(actor);
  publicDoc.transact(() => {
    const map = publicDoc.getMap<CardVoteRecord>('votes');
    const prev = map.get(itemId) ?? { upvotes: [], vetoes: [] };
    const upvotes = prev.upvotes.filter((id) => id !== actor.peerId);
    const vetoes = prev.vetoes.filter((id) => id !== actor.peerId);
    if (vote === 'upvote') upvotes.push(actor.peerId);
    if (vote === 'veto') vetoes.push(actor.peerId);
    map.set(itemId, { upvotes, vetoes });
  }, actor.peerId);
}

export function applyPublicComment(
  publicDoc: Y.Doc,
  actor: CrdtActor,
  itemId: string,
  body: string,
): CardCommentRecord {
  assertCanMutatePublic(actor);
  const entry: CardCommentRecord = {
    id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemId,
    authorId: actor.peerId,
    authorName: actor.displayName ?? actor.peerId,
    body,
    createdAt: Date.now(),
  };
  publicDoc.transact(() => {
    const map = publicDoc.getMap<CardCommentRecord[]>('comments');
    map.set(itemId, [...(map.get(itemId) ?? []), entry]);
  }, actor.peerId);
  return entry;
}

export function setPublicShortlistIds(
  publicDoc: Y.Doc,
  actor: CrdtActor,
  shortlistIds: readonly string[],
): void {
  assertCanMutatePublic(actor);
  const deduped = Array.from(new Set(shortlistIds.map(String)));
  publicDoc.transact(() => {
    publicDoc.getMap('meta').set('shortlistIds', deduped);
  }, actor.peerId);
}
