import { canArchetypeAccessDocScope } from '../archetypes/archetypeRegistry';
import type { CrdtActor, CrdtDocScope, RoomRole } from '../crdt/crdtTypes';
import type { MultiDocTripRoom } from '../crdt/multiDocTripRoom';
import type { UserArchetypeId } from '../types';
import type { InviteAcceptanceResult, WorkspaceInviteRecord } from './authTypes';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  randomBytes,
  randomSafeId,
  signHmacBase64Url,
  utf8ToBytes,
  verifyHmacBase64Url,
} from './cryptoHelpers';

const DEFAULT_WEB_BASE_URL = 'https://app.oasis.travel';
const DEFAULT_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VALID_ROLES: ReadonlySet<RoomRole> = new Set(['Organizer', 'Editor', 'Viewer']);

export interface InviteLinks {
  deepLink: string;
  webUrl: string;
}

export interface CreateInviteInput {
  tripId: string;
  inviterUserId: string;
  inviterRole: RoomRole;
  role: RoomRole;
  recipientEmail?: string;
  ttlMs?: number;
  nowMs?: number;
}

export interface AcceptInviteInput {
  token: string;
  userId: string;
  displayName: string;
  archetype: UserArchetypeId;
  room?: MultiDocTripRoom;
  email?: string;
  nowMs?: number;
}

export interface InviteServiceOptions {
  signingSecret?: string;
  webBaseUrl?: string;
  defaultTtlMs?: number;
}

export interface BoundPeerMembership {
  tripId: string;
  actor: CrdtActor;
  grantedScopes: CrdtDocScope[];
  publicReadOnly: boolean;
  joinedAt: number;
}

export function buildInviteLinks(
  token: string,
  webBaseUrl: string = DEFAULT_WEB_BASE_URL,
): InviteLinks {
  const cleanBase = webBaseUrl.replace(/\/+$/, '');
  const encoded = encodeURIComponent(token);
  return {
    deepLink: `oasis://invite?token=${encoded}`,
    webUrl: `${cleanBase}/invite?token=${encoded}`,
  };
}

export function parseInviteTokenFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    const isDeepLink = parsed.protocol === 'oasis:' && parsed.hostname === 'invite';
    const isWebInvite =
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.pathname.replace(/\/+$/, '').endsWith('/invite');
    if (!isDeepLink && !isWebInvite) return null;
    const token = parsed.searchParams.get('token');
    return token && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

export class InviteService {
  private readonly signingSecret: string;
  private readonly webBaseUrl: string;
  private readonly defaultTtlMs: number;
  private invitesById = new Map<string, WorkspaceInviteRecord>();
  private invitesByToken = new Map<string, WorkspaceInviteRecord>();
  private memberships = new Map<string, BoundPeerMembership>();

  constructor(options: InviteServiceOptions = {}) {
    this.signingSecret =
      options.signingSecret ?? `oasis_inv_${bytesToBase64Url(randomBytes(24))}`;
    this.webBaseUrl = (options.webBaseUrl ?? DEFAULT_WEB_BASE_URL).replace(/\/+$/, '');
    this.defaultTtlMs = options.defaultTtlMs ?? DEFAULT_INVITE_TTL_MS;
  }

  public async createInvite(input: CreateInviteInput): Promise<WorkspaceInviteRecord> {
    if (input.inviterRole !== 'Organizer') {
      throw new Error(
        `INVITE_FORBIDDEN: Only an Organizer can create workspace invites (received "${input.inviterRole}")`,
      );
    }
    const tripId = input.tripId.trim();
    const inviterUserId = input.inviterUserId.trim();
    if (!tripId || !inviterUserId) {
      throw new Error('INVITE_INVALID_INPUT: tripId and inviterUserId are required');
    }
    if (!VALID_ROLES.has(input.role)) {
      throw new Error(`INVITE_INVALID_ROLE: Unsupported role "${String(input.role)}"`);
    }

    const nowMs = input.nowMs ?? Date.now();
    const expiresAt = nowMs + (input.ttlMs ?? this.defaultTtlMs);
    const inviteId = randomSafeId('inv');
    const recipientEmail = input.recipientEmail?.trim().toLowerCase();

    const payloadB64 = bytesToBase64Url(
      utf8ToBytes(
        JSON.stringify({
          iid: inviteId,
          tid: tripId,
          role: input.role,
          email: recipientEmail ?? null,
          exp: expiresAt,
        }),
      ),
    );
    const sig = await signHmacBase64Url(payloadB64, this.signingSecret);
    const token = `oasis_inv.${payloadB64}.${sig}`;
    const links = buildInviteLinks(token, this.webBaseUrl);

    const record: WorkspaceInviteRecord = {
      inviteId,
      token,
      tripId,
      inviterUserId,
      inviterRole: input.inviterRole,
      role: input.role,
      recipientEmail,
      issuedAt: nowMs,
      expiresAt,
      revokedAt: null,
      acceptedByUserIds: [],
      deepLink: links.deepLink,
      webUrl: links.webUrl,
    };

    this.invitesById.set(inviteId, record);
    this.invitesByToken.set(token, record);
    return this.cloneInvite(record);
  }

  public revokeInvite(inviteIdOrToken: string, actorRole: RoomRole, nowMs: number = Date.now()): boolean {
    if (actorRole !== 'Organizer') {
      throw new Error(`INVITE_FORBIDDEN: Only an Organizer can revoke invites (received "${actorRole}")`);
    }
    const record =
      this.invitesById.get(inviteIdOrToken) ?? this.invitesByToken.get(inviteIdOrToken);
    if (!record) return false;
    record.revokedAt = nowMs;
    return true;
  }

  public getInvite(inviteIdOrToken: string): WorkspaceInviteRecord | null {
    const record =
      this.invitesById.get(inviteIdOrToken) ?? this.invitesByToken.get(inviteIdOrToken);
    return record ? this.cloneInvite(record) : null;
  }

  public async acceptInvite(input: AcceptInviteInput): Promise<InviteAcceptanceResult> {
    const nowMs = input.nowMs ?? Date.now();
    const parts = input.token.split('.');
    if (parts.length !== 3 || parts[0] !== 'oasis_inv') {
      return this.reject('', '', 'Viewer', 'INVITE_MALFORMED_TOKEN');
    }

    const [, payloadB64, sig] = parts;
    const validSig = await verifyHmacBase64Url(payloadB64, sig, this.signingSecret);
    if (!validSig) {
      return this.reject('', '', 'Viewer', 'INVITE_INVALID_SIGNATURE');
    }

    let parsed: { iid?: string; tid?: string; role?: RoomRole; email?: string | null; exp?: number };
    try {
      parsed = JSON.parse(bytesToUtf8(base64UrlToBytes(payloadB64)));
    } catch {
      return this.reject('', '', 'Viewer', 'INVITE_CORRUPT_PAYLOAD');
    }

    const record = parsed.iid ? this.invitesById.get(parsed.iid) : undefined;
    if (!record || record.token !== input.token) {
      return this.reject(parsed.iid ?? '', parsed.tid ?? '', parsed.role ?? 'Viewer', 'INVITE_NOT_FOUND');
    }
    if (record.revokedAt !== null) {
      return this.reject(record.inviteId, record.tripId, record.role, 'INVITE_REVOKED');
    }
    if (nowMs > record.expiresAt) {
      return this.reject(record.inviteId, record.tripId, record.role, 'INVITE_EXPIRED');
    }
    if (record.recipientEmail && input.email) {
      if (input.email.trim().toLowerCase() !== record.recipientEmail) {
        return this.reject(record.inviteId, record.tripId, record.role, 'INVITE_EMAIL_MISMATCH');
      }
    }
    if (input.room && input.room.tripId !== record.tripId) {
      return this.reject(record.inviteId, record.tripId, record.role, 'INVITE_TRIP_MISMATCH');
    }

    const actor: CrdtActor = {
      peerId: input.userId,
      displayName: input.displayName,
      role: record.role,
      archetype: input.archetype,
    };

    // Public room is always granted (read-only for Viewer); advisor_backstage only when archetype+role qualify.
    // Never grant another peer's pairwise_dm scopes via workspace invite.
    const grantedScopes: CrdtDocScope[] = ['public_room'];
    if (canArchetypeAccessDocScope(input.archetype, record.role, 'advisor_backstage')) {
      grantedScopes.push('advisor_backstage');
    }

    if (!record.acceptedByUserIds.includes(input.userId)) {
      record.acceptedByUserIds.push(input.userId);
    }

    const publicReadOnly = record.role === 'Viewer';
    this.memberships.set(this.membershipKey(record.tripId, input.userId), {
      tripId: record.tripId,
      actor,
      grantedScopes: [...grantedScopes],
      publicReadOnly,
      joinedAt: nowMs,
    });

    return {
      accepted: true,
      inviteId: record.inviteId,
      tripId: record.tripId,
      role: record.role,
      actor,
      grantedScopes,
      publicReadOnly,
    };
  }

  public getPeerMembership(tripId: string, userId: string): BoundPeerMembership | null {
    const found = this.memberships.get(this.membershipKey(tripId, userId));
    return found
      ? { ...found, actor: { ...found.actor }, grantedScopes: [...found.grantedScopes] }
      : null;
  }

  private membershipKey(tripId: string, userId: string): string {
    return `${tripId}::${userId}`;
  }

  private reject(
    inviteId: string,
    tripId: string,
    role: RoomRole,
    reason: string,
  ): InviteAcceptanceResult {
    return {
      accepted: false,
      inviteId,
      tripId,
      role,
      actor: null,
      grantedScopes: [],
      publicReadOnly: true,
      reason,
    };
  }

  private cloneInvite(rec: WorkspaceInviteRecord): WorkspaceInviteRecord {
    return { ...rec, acceptedByUserIds: [...rec.acceptedByUserIds] };
  }
}
