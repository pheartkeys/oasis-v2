import type { DatabaseSync } from 'node:sqlite';
import type { OasisSqliteStore } from './sqliteStore';

export type EncryptedVaultCategory = 'login' | 'card' | 'gift_card' | 'loyalty';
export type WorkspaceInviteRole = 'Organizer' | 'Editor' | 'Viewer';

export interface PersistedAuthSessionRecord {
  sessionId: string;
  userId: string;
  email: string;
  displayName: string;
  archetype: string;
  tokenHash: string;
  refreshHandle: string;
  revoked: boolean;
  expiresAt: number;
  createdAt: number;
}

export type UpsertAuthSessionInput = Omit<PersistedAuthSessionRecord, 'revoked' | 'createdAt'> & {
  revoked?: boolean;
  createdAt?: number;
};

export interface PersistedEncryptedVaultItemRecord {
  itemId: string;
  userId: string;
  category: EncryptedVaultCategory;
  label: string;
  envelopeJson: string;
  updatedAt: number;
}

export interface UpsertEncryptedVaultItemInput {
  itemId: string;
  userId: string;
  category: EncryptedVaultCategory;
  label: string;
  envelopeJson?: string;
  envelope?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  updatedAt?: number;
}

export interface PersistedWorkspaceInviteRecord {
  inviteId: string;
  tripId: string;
  inviterUserId: string;
  role: WorkspaceInviteRole;
  tokenHash: string;
  recipientEmail: string | null;
  acceptedByUserId: string | null;
  revoked: boolean;
  expiresAt: number;
  createdAt: number;
}

export type UpsertWorkspaceInviteInput = Omit<
  PersistedWorkspaceInviteRecord,
  'recipientEmail' | 'acceptedByUserId' | 'revoked' | 'createdAt'
> & {
  recipientEmail?: string | null;
  acceptedByUserId?: string | null;
  revoked?: boolean;
  createdAt?: number;
};

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const RAW_PAN_15_16_RE = /(?<!\d)(?:\d[ -]?){14,15}\d(?!\d)/;
const FORBIDDEN_UNENCRYPTED_KEY_RE = /^(?:cvv|cvc|pan|raw_?pan|card_?number|security_?code)$/i;
const LABEL_CVV_RE = /\b(?:cvv|cvc)\b/i;
const CRYPTO_BLOB_KEYS = new Set([
  'ciphertext', 'cipherText', 'ct', 'iv', 'nonce', 'salt', 'tag',
  'authTag', 'wrappedKey', 'dataBase64', 'encryptedData', 'payloadBase64', 'mac', 'hmac',
]);

function containsRawPan(text: string): boolean {
  return RAW_PAN_15_16_RE.test(text.replace(UUID_RE, ''));
}

function assertSafeUnencryptedMetadata(node: unknown, pathLabel: string): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((entry, i) => {
      if (typeof entry === 'string' && containsRawPan(entry)) {
        throw new Error(`Vault safety violation: raw 15-16 digit PAN detected in ${pathLabel}[${i}]`);
      }
      assertSafeUnencryptedMetadata(entry, `${pathLabel}[${i}]`);
    });
    return;
  }
  for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
    if (FORBIDDEN_UNENCRYPTED_KEY_RE.test(key)) {
      throw new Error(`Vault safety violation: forbidden unencrypted "${key}" key in ${pathLabel}`);
    }
    if (CRYPTO_BLOB_KEYS.has(key)) continue;
    if (typeof val === 'string' && key !== 'aad' && key !== 'itemId' && key !== 'userId' && containsRawPan(val)) {
      throw new Error(`Vault safety violation: raw 15-16 digit PAN detected in ${pathLabel}.${key}`);
    } else if (val && typeof val === 'object') {
      assertSafeUnencryptedMetadata(val, `${pathLabel}.${key}`);
    }
  }
}

export function assertEncryptedVaultItemSafe(input: UpsertEncryptedVaultItemInput, envelopeJson: string): void {
  if (containsRawPan(input.label)) {
    throw new Error('Vault safety violation: raw 15-16 digit PAN rejected in vault item label');
  }
  if (LABEL_CVV_RE.test(input.label)) {
    throw new Error('Vault safety violation: raw "cvv" rejected in vault item label');
  }
  if (input.metadata) assertSafeUnencryptedMetadata(input.metadata, 'metadata');

  let parsedEnvelope: unknown;
  try {
    parsedEnvelope = JSON.parse(envelopeJson);
  } catch {
    throw new Error('Vault envelopeJson must be valid JSON');
  }
  if (!parsedEnvelope || typeof parsedEnvelope !== 'object' || Array.isArray(parsedEnvelope)) {
    throw new Error('Vault envelopeJson must serialize a JSON object');
  }
  assertSafeUnencryptedMetadata(parsedEnvelope, 'envelope');
}

/** Layer 7 SQLite store for `auth_sessions`, `vault_items_encrypted`, and `workspace_invites` (v6). */
export class AuthVaultSqliteStore {
  private readonly db: DatabaseSync;

  constructor(store: OasisSqliteStore) {
    this.db = store.getDatabase();
  }

  public upsertAuthSession(s: UpsertAuthSessionInput): void {
    this.db
      .prepare(`INSERT INTO auth_sessions (
          session_id, user_id, email, display_name, archetype, token_hash, refresh_handle, revoked, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id) DO UPDATE SET
          user_id = excluded.user_id, email = excluded.email, display_name = excluded.display_name,
          archetype = excluded.archetype, token_hash = excluded.token_hash, refresh_handle = excluded.refresh_handle,
          revoked = excluded.revoked, expires_at = excluded.expires_at, created_at = excluded.created_at`)
      .run(
        s.sessionId, s.userId, s.email, s.displayName, s.archetype,
        s.tokenHash, s.refreshHandle, s.revoked ? 1 : 0, s.expiresAt, s.createdAt ?? Date.now(),
      );
  }

  public listAuthSessions(userId?: string): PersistedAuthSessionRecord[] {
    const sql = userId
      ? 'SELECT * FROM auth_sessions WHERE user_id = ? ORDER BY created_at DESC'
      : 'SELECT * FROM auth_sessions ORDER BY created_at DESC';
    const rows = (userId ? this.db.prepare(sql).all(userId) : this.db.prepare(sql).all()) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      sessionId: String(r.session_id), userId: String(r.user_id), email: String(r.email),
      displayName: String(r.display_name), archetype: String(r.archetype),
      tokenHash: String(r.token_hash), refreshHandle: String(r.refresh_handle),
      revoked: Number(r.revoked) !== 0, expiresAt: Number(r.expires_at), createdAt: Number(r.created_at),
    }));
  }

  public revokeSession(sessionId: string): boolean {
    return Number(this.db.prepare('UPDATE auth_sessions SET revoked = 1 WHERE session_id = ?').run(sessionId).changes ?? 0) > 0;
  }

  public revokeAllUserSessions(userId: string): number {
    return Number(this.db.prepare('UPDATE auth_sessions SET revoked = 1 WHERE user_id = ?').run(userId).changes ?? 0);
  }

  public upsertVaultItemEncrypted(item: UpsertEncryptedVaultItemInput): void {
    const envelopeJson =
      typeof item.envelopeJson === 'string'
        ? item.envelopeJson
        : item.envelope && typeof item.envelope === 'object' ? JSON.stringify(item.envelope) : '';
    if (!envelopeJson) throw new Error('envelopeJson is required');
    assertEncryptedVaultItemSafe(item, envelopeJson);

    this.db
      .prepare(`INSERT INTO vault_items_encrypted (item_id, user_id, category, label, envelope_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(item_id) DO UPDATE SET
          user_id = excluded.user_id, category = excluded.category, label = excluded.label,
          envelope_json = excluded.envelope_json, updated_at = excluded.updated_at`)
      .run(item.itemId, item.userId, item.category, item.label, envelopeJson, item.updatedAt ?? Date.now());
  }

  public listVaultItemsEncrypted(userId: string, category?: EncryptedVaultCategory): PersistedEncryptedVaultItemRecord[] {
    const rows = (
      category
        ? this.db.prepare('SELECT * FROM vault_items_encrypted WHERE user_id = ? AND category = ? ORDER BY updated_at DESC').all(userId, category)
        : this.db.prepare('SELECT * FROM vault_items_encrypted WHERE user_id = ? ORDER BY updated_at DESC').all(userId)
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      itemId: String(r.item_id), userId: String(r.user_id),
      category: String(r.category) as EncryptedVaultCategory, label: String(r.label),
      envelopeJson: String(r.envelope_json), updatedAt: Number(r.updated_at),
    }));
  }

  public deleteVaultItemEncrypted(itemId: string): boolean {
    return Number(this.db.prepare('DELETE FROM vault_items_encrypted WHERE item_id = ?').run(itemId).changes ?? 0) > 0;
  }

  public upsertWorkspaceInvite(inv: UpsertWorkspaceInviteInput): void {
    this.db
      .prepare(`INSERT INTO workspace_invites (
          invite_id, trip_id, inviter_user_id, role, token_hash, recipient_email, accepted_by_user_id, revoked, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(invite_id) DO UPDATE SET
          trip_id = excluded.trip_id, inviter_user_id = excluded.inviter_user_id, role = excluded.role,
          token_hash = excluded.token_hash, recipient_email = excluded.recipient_email,
          accepted_by_user_id = excluded.accepted_by_user_id, revoked = excluded.revoked,
          expires_at = excluded.expires_at, created_at = excluded.created_at`)
      .run(
        inv.inviteId, inv.tripId, inv.inviterUserId, inv.role, inv.tokenHash,
        inv.recipientEmail ?? null, inv.acceptedByUserId ?? null, inv.revoked ? 1 : 0,
        inv.expiresAt, inv.createdAt ?? Date.now(),
      );
  }

  public getWorkspaceInvite(inviteId: string): PersistedWorkspaceInviteRecord | null {
    const r = this.db.prepare('SELECT * FROM workspace_invites WHERE invite_id = ? LIMIT 1').get(inviteId) as Record<string, unknown> | undefined;
    return r ? this.mapInviteRow(r) : null;
  }

  public listWorkspaceInvites(tripId?: string): PersistedWorkspaceInviteRecord[] {
    const rows = (
      tripId
        ? this.db.prepare('SELECT * FROM workspace_invites WHERE trip_id = ? ORDER BY created_at DESC').all(tripId)
        : this.db.prepare('SELECT * FROM workspace_invites ORDER BY created_at DESC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapInviteRow(r));
  }

  public markInviteAccepted(inviteId: string, userId: string): boolean {
    const res = this.db.prepare('UPDATE workspace_invites SET accepted_by_user_id = ? WHERE invite_id = ? AND revoked = 0').run(userId, inviteId);
    return Number(res.changes ?? 0) > 0;
  }

  private mapInviteRow(r: Record<string, unknown>): PersistedWorkspaceInviteRecord {
    return {
      inviteId: String(r.invite_id), tripId: String(r.trip_id), inviterUserId: String(r.inviter_user_id),
      role: String(r.role) as WorkspaceInviteRole, tokenHash: String(r.token_hash),
      recipientEmail: r.recipient_email != null ? String(r.recipient_email) : null,
      acceptedByUserId: r.accepted_by_user_id != null ? String(r.accepted_by_user_id) : null,
      revoked: Number(r.revoked) !== 0, expiresAt: Number(r.expires_at), createdAt: Number(r.created_at),
    };
  }
}
