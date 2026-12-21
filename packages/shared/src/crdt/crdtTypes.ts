import type {
  AdvisorFinancials,
  BackstageOnly,
  InventoryRing,
  OpaquePaymentToken,
  PartnerOverlayConfig,
  TripConstitution,
  TripSegment,
  UserArchetypeId,
  Vertical,
} from '../types';
import type { LodStage } from '../spatial/lod';

export type RoomRole = 'Organizer' | 'Editor' | 'Viewer';

export type CrdtDocScope =
  | 'public_room'
  | 'advisor_backstage'
  | 'pairwise_dm'
  | 'local_enclave';

export interface CrdtActor {
  peerId: string;
  displayName?: string;
  role: RoomRole;
  archetype: UserArchetypeId;
}

export interface ScenarioBranchRecord {
  branchId: string;
  name: string;
  parentBranchId: string | null;
  createdAt: number;
  segments: TripSegment[];
}

export interface CardVoteRecord {
  upvotes: string[];
  vetoes: string[];
}

export interface CardCommentRecord {
  id: string;
  itemId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: number;
}

export interface CardPollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface CardPollRecord {
  id: string;
  itemId: string;
  question: string;
  options: CardPollOption[];
  createdAt: number;
}

export const PUBLIC_CHANNELS = [
  '#trip-general',
  '#flights-and-stays',
  '#dawn-hike-crew',
  '#spa-brunch-crew',
] as const;

export type PublicChannelId = (typeof PUBLIC_CHANNELS)[number];

export type ComposerTargetId = 'grid:@oasis' | PublicChannelId | `dm:${string}`;

export interface RoomParticipant {
  id: string;
  name: string;
  handle: string;
  kind: 'human' | 'bot';
  roleLabel: string;
  avatarColor: string;
}

export interface EmbeddedCardTokenPayload {
  itemId: string;
  title: string;
  vertical: Vertical;
  price: number;
  effectiveCost: number;
  rating: number;
  location: string;
  ring: InventoryRing;
}

export interface GovernanceMessageBadge {
  tier: 'Tier 0' | 'Tier X' | 'Tier Y' | 'Tier Z';
  model: string;
  mode: string;
}

export interface RoomThreadMessage {
  id: string;
  tripId: string;
  channelId: PublicChannelId;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'bot';
  body: string;
  cardTokens?: EmbeddedCardTokenPayload[];
  bridgedCommentId?: string;
  bridgedItemId?: string;
  replyToMessageId?: string;
  governanceBadge?: GovernanceMessageBadge;
  createdAt: number;
}

export interface DirectMessageRecord {
  id: string;
  senderId: string;
  authorName?: string;
  recipientId: string;
  body: string;
  cardTokens?: EmbeddedCardTokenPayload[];
  governanceBadge?: GovernanceMessageBadge;
  isSurpriseElement?: boolean;
  hiddenFromUserIds?: string[];
  whisperCapUsd?: number;
  createdAt: number;
}

export interface PublicRoomSnapshot {
  tripId: string;
  title: string;
  destination: string;
  dates: string;
  constitution: TripConstitution;
  activeBranchId: string;
  /** Strictly derived anonymous minimum comfort cap — zero sender identity ever stored here. */
  anonymousComfortCap: number | null;
  shortlistIds: string[];
  branches: Record<string, ScenarioBranchRecord>;
  votes: Record<string, CardVoteRecord>;
  comments: Record<string, CardCommentRecord[]>;
  polls: Record<string, CardPollRecord>;
  channels: Record<PublicChannelId, RoomThreadMessage[]>;
}

export interface LocalEnclaveData {
  loyaltyOverlays: PartnerOverlayConfig[];
  privateMobilityMedicalNotes: string[];
  paymentTokens: OpaquePaymentToken[];
}

export interface BackstageEntryRecord {
  itemId: string;
  financials: BackstageOnly<AdvisorFinancials>;
  updatedAt: number;
}

export interface PeerPresenceState {
  peerId: string;
  displayName: string;
  avatarColor: string;
  role: RoomRole;
  archetype: UserArchetypeId;
  cursor: { worldX: number; worldY: number } | null;
  viewportBounds: {
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
  } | null;
  currentLod: LodStage;
  focusedItemId: string | null;
  hoverId: string | null;
  isSimulated?: boolean;
  updatedAt: number;
}

export function publicRoomDocId(tripId: string): string {
  return `oasis-pub-${tripId}`;
}

export function advisorBackstageDocId(tripId: string): string {
  return `oasis-b2b-${tripId}`;
}

export function sortedPairHash(peerA: string, peerB: string): string {
  const [a, b] = [peerA.trim(), peerB.trim()].sort((x, y) => x.localeCompare(y));
  const raw = `${a}::${b}`;
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ (ch + i), 2246822519);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}`;
}

export function pairwiseDmDocId(tripId: string, peerA: string, peerB: string): string {
  return `oasis-dm-${tripId}-${sortedPairHash(peerA, peerB)}`;
}
