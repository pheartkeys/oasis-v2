import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  redactPiiPayload,
  SQLITE_MIGRATIONS,
} from './sqliteMigrations';

export interface PersistedUserRecord {
  userId: string;
  name: string;
  avatar: string;
  archetype: string;
  loyaltyOverlays: unknown[];
  updatedAt: number;
}

export interface PersistedTripWorkspaceRecord {
  tripId: string;
  userId: string;
  title: string;
  destination: string;
  dates: string;
  tripDna: Record<string, unknown>;
  snapshot: Record<string, unknown>;
  activeBranchId?: string;
  branches?: Record<string, unknown>;
  commsLog?: unknown[];
  shortlistIds?: string[];
  updatedAt: number;
}

export interface PersistedProviderAccountRecord {
  accountId: string;
  provider: string;
  label: string;
  homeDir: string;
  authMode: 'oauth' | 'device_code' | 'api_key' | 'local';
  poolStrategy: 'fillFirst' | 'spread';
  rateLimits: Record<string, unknown>;
  updatedAt: number;
}

export interface PersistedPipelineSessionRecord {
  sessionId: string;
  tripId: string;
  tier: string;
  provider: string;
  model: string;
  messages: Array<{ role: string; content: string; timestamp: number }>;
  updatedAt: number;
}

export interface PersistedTelemetryRecord {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

/**
 * Oasis v2 Versioned `node:sqlite` (`DatabaseSync`) Local Store with WAL mode
 * and numbered `PRAGMA user_version` schema migrations.
 */
export class OasisSqliteStore {
  private readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.runMigrations();
  }

  public getUserVersion(): number {
    const row = this.db.prepare('PRAGMA user_version;').get() as { user_version: number } | undefined;
    return Number(row?.user_version ?? 0);
  }

  public getJournalMode(): string {
    const row = this.db.prepare('PRAGMA journal_mode;').get() as { journal_mode: string } | undefined;
    return String(row?.journal_mode ?? 'unknown').toLowerCase();
  }

  private runMigrations(): void {
    let current = this.getUserVersion();
    for (const mig of SQLITE_MIGRATIONS) {
      if (mig.version <= current) continue;
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        this.db.exec(mig.sql);
        this.db.exec(`PRAGMA user_version = ${mig.version};`);
        this.db.exec('COMMIT;');
        current = mig.version;
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }
  }

  // ---- users ----
  public upsertUser(user: PersistedUserRecord): void {
    this.db
      .prepare(`
        INSERT INTO users (user_id, name, avatar, archetype, loyalty_overlays_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          name = excluded.name,
          avatar = excluded.avatar,
          archetype = excluded.archetype,
          loyalty_overlays_json = excluded.loyalty_overlays_json,
          updated_at = excluded.updated_at
      `)
      .run(
        user.userId,
        user.name,
        user.avatar,
        user.archetype,
        JSON.stringify(user.loyaltyOverlays),
        user.updatedAt || Date.now(),
      );
  }

  public listUsers(): PersistedUserRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM users ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      userId: String(r.user_id),
      name: String(r.name),
      avatar: String(r.avatar),
      archetype: String(r.archetype),
      loyaltyOverlays: JSON.parse(String(r.loyalty_overlays_json)),
      updatedAt: Number(r.updated_at),
    }));
  }

  // ---- trip_workspaces ----
  public upsertTripWorkspace(ws: PersistedTripWorkspaceRecord): void {
    this.db
      .prepare(`
        INSERT INTO trip_workspaces (
          trip_id, user_id, title, destination, dates, trip_dna_json, snapshot_json, active_branch_id, branches_json, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(trip_id) DO UPDATE SET
          user_id = excluded.user_id,
          title = excluded.title,
          destination = excluded.destination,
          dates = excluded.dates,
          trip_dna_json = excluded.trip_dna_json,
          snapshot_json = excluded.snapshot_json,
          active_branch_id = excluded.active_branch_id,
          branches_json = excluded.branches_json,
          updated_at = excluded.updated_at
      `)
      .run(
        ws.tripId,
        ws.userId,
        ws.title,
        ws.destination,
        ws.dates,
        JSON.stringify(ws.tripDna),
        JSON.stringify(ws.snapshot),
        ws.activeBranchId ?? 'main',
        JSON.stringify(ws.branches ?? {}),
        ws.updatedAt || Date.now(),
      );
  }

  public listTripWorkspaces(userId?: string): PersistedTripWorkspaceRecord[] {
    const rows = (
      userId
        ? this.db.prepare('SELECT * FROM trip_workspaces WHERE user_id = ? ORDER BY updated_at DESC').all(userId)
        : this.db.prepare('SELECT * FROM trip_workspaces ORDER BY updated_at DESC').all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      tripId: String(r.trip_id),
      userId: String(r.user_id),
      title: String(r.title),
      destination: String(r.destination),
      dates: String(r.dates),
      tripDna: JSON.parse(String(r.trip_dna_json)),
      snapshot: JSON.parse(String(r.snapshot_json)),
      activeBranchId: String(r.active_branch_id ?? 'main'),
      branches: JSON.parse(String(r.branches_json ?? '{}')),
      commsLog: JSON.parse(String(r.comms_log_json ?? '[]')),
      shortlistIds: JSON.parse(String(r.shortlist_json ?? '[]')),
      updatedAt: Number(r.updated_at),
    }));
  }

  public saveTripShortlist(tripId: string, shortlistIds: readonly string[]): void {
    const serialized = JSON.stringify(Array.from(new Set(shortlistIds.map(String))));
    const res = this.db
      .prepare('UPDATE trip_workspaces SET shortlist_json = ?, updated_at = ? WHERE trip_id = ?')
      .run(serialized, Date.now(), tripId);
    if (Number(res.changes ?? 0) === 0) {
      this.db
        .prepare(
          `INSERT INTO trip_workspaces (trip_id, user_id, title, destination, dates, trip_dna_json, snapshot_json, shortlist_json, updated_at)
           VALUES (?, 'local', ?, '', '', '{}', '{}', ?, ?)`,
        )
        .run(tripId, tripId, serialized, Date.now());
    }
  }

  public loadTripShortlist(tripId: string): string[] {
    const row = this.db
      .prepare('SELECT shortlist_json FROM trip_workspaces WHERE trip_id = ? LIMIT 1')
      .get(tripId) as { shortlist_json?: string } | undefined;
    if (!row?.shortlist_json) return [];
    try {
      const parsed = JSON.parse(row.shortlist_json);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  public saveTripCommsLog(tripId: string, entries: unknown[]): void {
    const serialized = JSON.stringify(entries);
    const res = this.db
      .prepare('UPDATE trip_workspaces SET comms_log_json = ?, updated_at = ? WHERE trip_id = ?')
      .run(serialized, Date.now(), tripId);
    if (Number(res.changes ?? 0) === 0) {
      this.db
        .prepare(
          `INSERT INTO trip_workspaces (trip_id, user_id, title, destination, dates, trip_dna_json, snapshot_json, comms_log_json, updated_at)
           VALUES (?, 'local', ?, '', '', '{}', '{}', ?, ?)`,
        )
        .run(tripId, tripId, serialized, Date.now());
    }
  }

  public loadTripCommsLog(tripId: string): unknown[] {
    const row = this.db
      .prepare('SELECT comms_log_json FROM trip_workspaces WHERE trip_id = ? LIMIT 1')
      .get(tripId) as { comms_log_json?: string } | undefined;
    if (!row?.comms_log_json) return [];
    try {
      const parsed = JSON.parse(row.comms_log_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public deleteTripWorkspace(tripId: string): void {
    this.db.prepare('DELETE FROM trip_workspaces WHERE trip_id = ?').run(tripId);
  }

  // ---- crdt_snapshots ----
  public saveCrdtSnapshot(
    tripId: string,
    docScope: 'public_room' | 'advisor_backstage' | 'pairwise_dm',
    docId: string,
    bytes: Uint8Array,
  ): void {
    this.db
      .prepare(`
        INSERT INTO crdt_snapshots (trip_id, doc_scope, doc_id, snapshot_base64, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(trip_id, doc_scope, doc_id) DO UPDATE SET
          snapshot_base64 = excluded.snapshot_base64,
          updated_at = excluded.updated_at
      `)
      .run(tripId, docScope, docId, Buffer.from(bytes).toString('base64'), Date.now());
  }

  public loadCrdtSnapshot(
    tripId: string,
    docScope: 'public_room' | 'advisor_backstage' | 'pairwise_dm',
    docId: string,
  ): Uint8Array | null {
    const row = this.db
      .prepare('SELECT snapshot_base64 FROM crdt_snapshots WHERE trip_id = ? AND doc_scope = ? AND doc_id = ? LIMIT 1')
      .get(tripId, docScope, docId) as { snapshot_base64: string } | undefined;
    return row ? new Uint8Array(Buffer.from(row.snapshot_base64, 'base64')) : null;
  }

  // ---- provider_accounts ----
  public upsertProviderAccount(acc: PersistedProviderAccountRecord): void {
    this.db
      .prepare(`
        INSERT INTO provider_accounts (account_id, provider, label, home_dir, auth_mode, pool_strategy, rate_limits_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET
          provider = excluded.provider,
          label = excluded.label,
          home_dir = excluded.home_dir,
          auth_mode = excluded.auth_mode,
          pool_strategy = excluded.pool_strategy,
          rate_limits_json = excluded.rate_limits_json,
          updated_at = excluded.updated_at
      `)
      .run(acc.accountId, acc.provider, acc.label, acc.homeDir, acc.authMode, acc.poolStrategy, JSON.stringify(acc.rateLimits), acc.updatedAt || Date.now());
  }

  public listProviderAccounts(): PersistedProviderAccountRecord[] {
    const rows = this.db.prepare('SELECT * FROM provider_accounts ORDER BY updated_at ASC').all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      accountId: String(r.account_id),
      provider: String(r.provider),
      label: String(r.label),
      homeDir: String(r.home_dir),
      authMode: r.auth_mode as PersistedProviderAccountRecord['authMode'],
      poolStrategy: r.pool_strategy as PersistedProviderAccountRecord['poolStrategy'],
      rateLimits: JSON.parse(String(r.rate_limits_json)),
      updatedAt: Number(r.updated_at),
    }));
  }

  // ---- pipeline_sessions ----
  public upsertPipelineSession(s: PersistedPipelineSessionRecord): void {
    this.db
      .prepare(`
        INSERT INTO pipeline_sessions (session_id, trip_id, tier, provider, model, messages_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id) DO UPDATE SET
          trip_id = excluded.trip_id,
          tier = excluded.tier,
          provider = excluded.provider,
          model = excluded.model,
          messages_json = excluded.messages_json,
          updated_at = excluded.updated_at
      `)
      .run(s.sessionId, s.tripId, s.tier, s.provider, s.model, JSON.stringify(s.messages), s.updatedAt || Date.now());
  }

  public getPipelineSession(sessionId: string): PersistedPipelineSessionRecord | null {
    const row = this.db.prepare('SELECT * FROM pipeline_sessions WHERE session_id = ? LIMIT 1').get(sessionId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      sessionId: String(row.session_id),
      tripId: String(row.trip_id),
      tier: String(row.tier),
      provider: String(row.provider),
      model: String(row.model),
      messages: JSON.parse(String(row.messages_json)),
      updatedAt: Number(row.updated_at),
    };
  }

  // ---- append-only PII-redacted telemetry_events ----
  public appendTelemetryEvent(event: PersistedTelemetryRecord, maxRetained = 2000): void {
    const redacted = redactPiiPayload(event.payload);
    this.db
      .prepare('INSERT OR REPLACE INTO telemetry_events (id, event_type, payload_json, created_at) VALUES (?, ?, ?, ?)')
      .run(event.id, event.eventType, JSON.stringify(redacted), event.createdAt || Date.now());
    this.db
      .prepare('DELETE FROM telemetry_events WHERE id NOT IN (SELECT id FROM telemetry_events ORDER BY created_at DESC LIMIT ?)')
      .run(Math.max(100, maxRetained));
  }

  public listTelemetryEvents(limit = 100): PersistedTelemetryRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM telemetry_events ORDER BY created_at DESC LIMIT ?')
      .all(Math.max(1, Math.min(2000, limit))) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      eventType: String(r.event_type),
      payload: JSON.parse(String(r.payload_json)),
      createdAt: Number(r.created_at),
    }));
  }

  public saveAdvisorPortfolio(clients: Array<{ clientTripId: string } & Record<string, unknown>>): void {
    const stmt = this.db.prepare(
      `INSERT INTO advisor_portfolio_trips (client_trip_id, payload_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(client_trip_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
    );
    const now = Date.now();
    for (const c of clients) stmt.run(c.clientTripId, JSON.stringify(c), now);
  }

  public loadAdvisorPortfolio(): Array<Record<string, unknown>> {
    const rows = this.db
      .prepare('SELECT payload_json FROM advisor_portfolio_trips ORDER BY updated_at DESC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as Record<string, unknown>);
  }

  public getDatabase(): DatabaseSync { return this.db; }

  public close(): void {
    this.db.close();
  }
}
