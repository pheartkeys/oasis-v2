import type * as Y from 'yjs';
import type { TripConstitution } from '../types';
import { canArchetypeAccessDocScope } from '../archetypes/archetypeRegistry';
import type {
  CardCommentRecord,
  CardPollRecord,
  CardVoteRecord,
  CrdtActor,
  PublicRoomSnapshot,
  ScenarioBranchRecord,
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

  return {
    tripId,
    title: String(meta.get('title') ?? ''),
    destination: String(meta.get('destination') ?? ''),
    dates: String(meta.get('dates') ?? ''),
    constitution: (meta.get('constitution') as TripConstitution) ?? { goals: [], pace: 0.5 },
    activeBranchId: String(meta.get('activeBranchId') ?? 'main'),
    anonymousComfortCap: (meta.get('anonymousComfortCap') as number | null) ?? null,
    branches: branchesObj,
    votes: votesObj,
    comments: commentsObj,
    polls: pollsObj,
  };
}
