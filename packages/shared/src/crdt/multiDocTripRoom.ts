import * as Y from 'yjs';
import {
  mintOpaquePaymentToken,
  unwrapBackstageOnly,
  wrapBackstageOnly,
  type AdvisorFinancials,
  type BackstageOnly,
  type OpaquePaymentToken,
  type PartnerOverlayConfig,
  type TripConstitution,
  type TripSegment,
} from '../types';
import {
  applyAnonymousShuttleDiplomacyCap,
  assertBackstageAccess,
  assertCanMutatePublic,
  assertPairwiseDmAccess,
  cloneLocalEnclaveData,
  compactYDocState,
  CrdtPrivacyError,
  readPublicRoomSnapshot,
} from './crdtSnapshotHelpers';
import {
  advisorBackstageDocId,
  pairwiseDmDocId,
  publicRoomDocId,
  type CardCommentRecord,
  type CardVoteRecord,
  type CrdtActor,
  type CrdtDocScope,
  type DirectMessageRecord,
  type EmbeddedCardTokenPayload,
  type GovernanceMessageBadge,
  type LocalEnclaveData,
  type PublicChannelId,
  type PublicRoomSnapshot,
  type RoomThreadMessage,
  type ScenarioBranchRecord,
} from './crdtTypes';

export { CrdtPrivacyError } from './crdtSnapshotHelpers';

type DocUpdateListener = (
  scope: Exclude<CrdtDocScope, 'local_enclave'>,
  docId: string,
  update: Uint8Array,
  origin: unknown,
  pairPeers?: readonly [string, string],
) => void;

/**
 * Topological 4-Scope Multi-Doc `Yjs` CRDT Container per `tripId`:
 *  1. `publicRoomDoc` (`oasis-pub-${tripId}`) — TripConstitution, TripDock branches, votes, comments/polls, scalar anonymousComfortCap
 *  2. `advisorBackstageDoc` (`oasis-b2b-${tripId}`) — Gated strictly to authenticated `travel_agent` + `Organizer`
 *  3. `pairwiseDmDocs` (`oasis-dm-${tripId}-${sortedPairHash}`) — Strictly isolated 1:1 DMs (Human<->Human & Human<->Bot)
 *  4. `localEnclaveStore` — Local-only non-CRDT vault (raw loyalty, private medical/mobility notes, OpaquePaymentToken[])
 */
export class MultiDocTripRoom {
  public readonly tripId: string;
  private publicDoc: Y.Doc;
  private backstageDoc: Y.Doc;
  private dmDocs = new Map<string, { doc: Y.Doc; peers: readonly [string, string] }>();
  private readonly localEnclave: LocalEnclaveData;
  private updateListeners = new Set<DocUpdateListener>();
  private publicUpdateCount = 0;

  constructor(params: {
    tripId: string;
    title: string;
    destination: string;
    dates: string;
    constitution: TripConstitution;
    initialSegments?: TripSegment[];
  }) {
    this.tripId = params.tripId;
    this.publicDoc = new Y.Doc({ guid: publicRoomDocId(params.tripId) });
    this.backstageDoc = new Y.Doc({ guid: advisorBackstageDocId(params.tripId) });
    this.localEnclave = {
      loyaltyOverlays: [],
      privateMobilityMedicalNotes: [],
      paymentTokens: [],
    };

    this.publicDoc.transact(() => {
      const meta = this.publicDoc.getMap('meta');
      meta.set('title', params.title);
      meta.set('destination', params.destination);
      meta.set('dates', params.dates);
      meta.set('constitution', params.constitution);
      meta.set('activeBranchId', 'main');
      meta.set('anonymousComfortCap', null);

      const branches = this.publicDoc.getMap<ScenarioBranchRecord>('branches');
      branches.set('main', {
        branchId: 'main',
        name: 'Main Plan',
        parentBranchId: null,
        createdAt: Date.now(),
        segments: params.initialSegments ?? [],
      });
    }, 'init');

    this.attachDocListener(this.publicDoc, 'public_room', publicRoomDocId(this.tripId));
    this.attachDocListener(this.backstageDoc, 'advisor_backstage', advisorBackstageDocId(this.tripId));
  }

  public onDocUpdate(listener: DocUpdateListener): () => void {
    this.updateListeners.add(listener);
    return () => this.updateListeners.delete(listener);
  }

  private attachDocListener(
    doc: Y.Doc,
    scope: Exclude<CrdtDocScope, 'local_enclave'>,
    docId: string,
    pairPeers?: readonly [string, string],
  ): void {
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (scope === 'public_room') this.publicUpdateCount += 1;
      for (const listener of this.updateListeners) {
        listener(scope, docId, update, origin, pairPeers);
      }
    });
  }

  // ---- Scope 1: publicRoomDoc ----

  public getPublicSnapshot(): PublicRoomSnapshot {
    return readPublicRoomSnapshot(this.tripId, this.publicDoc);
  }

  public updatePublicMeta(
    actor: CrdtActor,
    patch: Partial<{ title: string; destination: string; dates: string; constitution: TripConstitution; activeBranchId: string }>,
  ): void {
    assertCanMutatePublic(actor);
    this.publicDoc.transact(() => {
      const meta = this.publicDoc.getMap('meta');
      for (const [k, v] of Object.entries(patch)) {
        if (v !== undefined) meta.set(k, v);
      }
    }, actor.peerId);
  }

  public upsertBranch(actor: CrdtActor, branch: ScenarioBranchRecord): void {
    assertCanMutatePublic(actor);
    this.publicDoc.transact(() => {
      this.publicDoc.getMap<ScenarioBranchRecord>('branches').set(branch.branchId, branch);
    }, actor.peerId);
  }

  public castVote(actor: CrdtActor, itemId: string, vote: 'upvote' | 'veto' | 'clear'): void {
    assertCanMutatePublic(actor);
    this.publicDoc.transact(() => {
      const map = this.publicDoc.getMap<CardVoteRecord>('votes');
      const prev = map.get(itemId) ?? { upvotes: [], vetoes: [] };
      const upvotes = prev.upvotes.filter((id) => id !== actor.peerId);
      const vetoes = prev.vetoes.filter((id) => id !== actor.peerId);
      if (vote === 'upvote') upvotes.push(actor.peerId);
      if (vote === 'veto') vetoes.push(actor.peerId);
      map.set(itemId, { upvotes, vetoes });
    }, actor.peerId);
  }

  public addCardComment(actor: CrdtActor, itemId: string, body: string): CardCommentRecord {
    assertCanMutatePublic(actor);
    const entry: CardCommentRecord = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      itemId,
      authorId: actor.peerId,
      authorName: actor.displayName ?? actor.peerId,
      body,
      createdAt: Date.now(),
    };
    this.publicDoc.transact(() => {
      const map = this.publicDoc.getMap<CardCommentRecord[]>('comments');
      map.set(itemId, [...(map.get(itemId) ?? []), entry]);
    }, actor.peerId);
    return entry;
  }

  public appendChannelMessage(
    actor: CrdtActor,
    channelId: PublicChannelId,
    input: {
      body: string;
      authorKind?: 'human' | 'bot';
      authorName?: string;
      cardTokens?: EmbeddedCardTokenPayload[];
      bridgedCommentId?: string;
      bridgedItemId?: string;
      replyToMessageId?: string;
      governanceBadge?: GovernanceMessageBadge;
    },
  ): RoomThreadMessage {
    assertCanMutatePublic(actor);
    const msg: RoomThreadMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tripId: this.tripId,
      channelId,
      authorId: actor.peerId,
      authorName: input.authorName ?? actor.displayName ?? actor.peerId,
      authorKind: input.authorKind ?? (actor.peerId.startsWith('@') ? 'bot' : 'human'),
      body: input.body,
      cardTokens: input.cardTokens,
      bridgedCommentId: input.bridgedCommentId,
      bridgedItemId: input.bridgedItemId,
      replyToMessageId: input.replyToMessageId,
      governanceBadge: input.governanceBadge,
      createdAt: Date.now(),
    };
    this.publicDoc.transact(() => {
      const map = this.publicDoc.getMap<RoomThreadMessage[]>('channels');
      map.set(channelId, [...(map.get(channelId) ?? []), msg]);
    }, actor.peerId);
    return msg;
  }

  public listChannelMessages(channelId: PublicChannelId): RoomThreadMessage[] {
    return this.publicDoc.getMap<RoomThreadMessage[]>('channels').get(channelId) ?? [];
  }

  // ---- Scope 2: advisorBackstageDoc (travel_agent + Organizer ONLY) ----

  public setBackstageFinancials(
    actor: CrdtActor,
    itemId: string,
    financials: BackstageOnly<AdvisorFinancials>,
  ): void {
    assertBackstageAccess(actor);
    const plain = unwrapBackstageOnly(financials, 'advisor_backstage');
    this.backstageDoc.transact(() => {
      this.backstageDoc.getMap('financials').set(itemId, { ...plain, updatedAt: Date.now() });
    }, actor.peerId);
  }

  public getBackstageFinancials(
    actor: CrdtActor,
    itemId: string,
  ): BackstageOnly<AdvisorFinancials> | null {
    assertBackstageAccess(actor);
    const raw = this.backstageDoc.getMap('financials').get(itemId) as AdvisorFinancials | undefined;
    return raw ? wrapBackstageOnly(raw) : null;
  }

  // ---- Scope 3: pairwiseDmDocs (strictly 2-party isolated) ----

  private ensureDmEntry(peerA: string, peerB: string) {
    const docId = pairwiseDmDocId(this.tripId, peerA, peerB);
    let entry = this.dmDocs.get(docId);
    if (!entry) {
      const sorted = [peerA, peerB].sort((a, b) => a.localeCompare(b)) as [string, string];
      const doc = new Y.Doc({ guid: docId });
      this.attachDocListener(doc, 'pairwise_dm', docId, sorted);
      entry = { doc, peers: sorted };
      this.dmDocs.set(docId, entry);
    }
    return { docId, ...entry };
  }

  public sendDirectMessage(
    actor: CrdtActor,
    recipientId: string,
    input: {
      body: string;
      cardTokens?: EmbeddedCardTokenPayload[];
      governanceBadge?: GovernanceMessageBadge;
      isSurpriseElement?: boolean;
      hiddenFromUserIds?: string[];
      whisperCapUsd?: number;
    },
  ): { docId: string; message: DirectMessageRecord } {
    assertPairwiseDmAccess(actor, actor.peerId, recipientId);
    const { docId, doc } = this.ensureDmEntry(actor.peerId, recipientId);
    const message: DirectMessageRecord = {
      id: `dm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: actor.peerId,
      authorName: actor.displayName ?? actor.peerId,
      recipientId,
      body: input.body,
      cardTokens: input.cardTokens,
      governanceBadge: input.governanceBadge,
      isSurpriseElement: input.isSurpriseElement,
      hiddenFromUserIds: input.hiddenFromUserIds,
      whisperCapUsd: input.whisperCapUsd,
      createdAt: Date.now(),
    };

    doc.transact(() => {
      doc.getArray<DirectMessageRecord>('messages').push([message]);
    }, actor.peerId);

    // Shuttle Diplomacy: private @oasis comfort whisper compiles ONLY derived anonymous scalar into publicRoomDoc
    if (recipientId === '@oasis' && typeof input.whisperCapUsd === 'number' && input.whisperCapUsd > 0) {
      applyAnonymousShuttleDiplomacyCap(this.publicDoc, input.whisperCapUsd);
    }
    return { docId, message };
  }

  public readDirectMessages(
    actor: CrdtActor,
    peerA: string,
    peerB: string,
  ): DirectMessageRecord[] {
    assertPairwiseDmAccess(actor, peerA, peerB);
    const docId = pairwiseDmDocId(this.tripId, peerA, peerB);
    const entry = this.dmDocs.get(docId);
    if (!entry) return [];
    return entry.doc.getArray<DirectMessageRecord>('messages').toArray();
  }

  // ---- Scope 4: localEnclaveStore (never synced over CRDT) ----

  public addLocalEnclaveNote(note: string): void { this.localEnclave.privateMobilityMedicalNotes.push(note); }
  public setLocalEnclaveLoyalty(overlays: PartnerOverlayConfig[]): void { this.localEnclave.loyaltyOverlays = [...overlays]; }
  public addLocalPaymentToken(rawTokenOrSuffix: string): OpaquePaymentToken {
    const tok = mintOpaquePaymentToken(rawTokenOrSuffix);
    this.localEnclave.paymentTokens.push(tok);
    return tok;
  }
  public getLocalEnclaveSnapshot(): Readonly<LocalEnclaveData> { return cloneLocalEnclaveData(this.localEnclave); }

  // ---- Replication & Compaction ----

  public exportScopedUpdate(
    scope: Exclude<CrdtDocScope, 'local_enclave'>,
    actor: CrdtActor,
    pairPeers?: readonly [string, string],
  ): Uint8Array {
    if (scope === 'public_room') {
      return Y.encodeStateAsUpdate(this.publicDoc);
    }
    if (scope === 'advisor_backstage') {
      assertBackstageAccess(actor);
      return Y.encodeStateAsUpdate(this.backstageDoc);
    }
    if (!pairPeers) throw new CrdtPrivacyError('pairPeers required for pairwise_dm export');
    assertPairwiseDmAccess(actor, pairPeers[0], pairPeers[1]);
    const entry = this.ensureDmEntry(pairPeers[0], pairPeers[1]);
    return Y.encodeStateAsUpdate(entry.doc);
  }

  public applyScopedUpdate(
    scope: Exclude<CrdtDocScope, 'local_enclave'>,
    update: Uint8Array,
    actor: CrdtActor,
    pairPeers?: readonly [string, string],
    origin: unknown = 'remote',
  ): void {
    if (scope === 'public_room') {
      assertCanMutatePublic(actor);
      Y.applyUpdate(this.publicDoc, update, origin);
      return;
    }
    if (scope === 'advisor_backstage') {
      assertBackstageAccess(actor);
      Y.applyUpdate(this.backstageDoc, update, origin);
      return;
    }
    if (!pairPeers) throw new CrdtPrivacyError('pairPeers required for pairwise_dm apply');
    assertPairwiseDmAccess(actor, pairPeers[0], pairPeers[1]);
    const entry = this.ensureDmEntry(pairPeers[0], pairPeers[1]);
    Y.applyUpdate(entry.doc, update, origin);
  }

  public compactPublicDoc(): { beforeBytes: number; afterBytes: number } {
    const { freshDoc, beforeBytes, afterBytes } = compactYDocState(
      this.publicDoc,
      publicRoomDocId(this.tripId),
    );
    this.publicDoc = freshDoc;
    this.attachDocListener(this.publicDoc, 'public_room', publicRoomDocId(this.tripId));
    return { beforeBytes, afterBytes };
  }

  public getScopeDiagnostics() {
    return {
      publicDocId: publicRoomDocId(this.tripId),
      publicBytes: Y.encodeStateAsUpdate(this.publicDoc).byteLength,
      publicUpdates: this.publicUpdateCount,
      backstageDocId: advisorBackstageDocId(this.tripId),
      backstageBytes: Y.encodeStateAsUpdate(this.backstageDoc).byteLength,
      dmChannelCount: this.dmDocs.size,
      localEnclaveTokenCount: this.localEnclave.paymentTokens.length,
    };
  }

  public destroy(): void {
    this.publicDoc.destroy();
    this.backstageDoc.destroy();
    for (const entry of this.dmDocs.values()) entry.doc.destroy();
    this.dmDocs.clear();
    this.updateListeners.clear();
  }
}
