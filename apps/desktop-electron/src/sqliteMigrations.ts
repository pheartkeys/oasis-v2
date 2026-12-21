export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
}

export const LATEST_SQLITE_SCHEMA_VERSION = 5;

export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  {
    version: 1,
    name: 'initial_core_tables',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        avatar TEXT NOT NULL,
        archetype TEXT NOT NULL,
        loyalty_overlays_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trip_workspaces (
        trip_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        destination TEXT NOT NULL,
        dates TEXT NOT NULL,
        trip_dna_json TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_trip_workspaces_user
        ON trip_workspaces(user_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS crdt_snapshots (
        trip_id TEXT NOT NULL,
        doc_scope TEXT NOT NULL CHECK (doc_scope IN ('public_room', 'advisor_backstage', 'pairwise_dm')),
        doc_id TEXT NOT NULL,
        snapshot_base64 TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (trip_id, doc_scope, doc_id)
      );

      CREATE TABLE IF NOT EXISTS provider_accounts (
        account_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        label TEXT NOT NULL,
        home_dir TEXT NOT NULL,
        auth_mode TEXT NOT NULL,
        pool_strategy TEXT NOT NULL DEFAULT 'fillFirst',
        rate_limits_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pipeline_sessions (
        session_id TEXT PRIMARY KEY,
        trip_id TEXT NOT NULL,
        tier TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        messages_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'scenario_branches_and_telemetry',
    sql: `
      ALTER TABLE trip_workspaces ADD COLUMN active_branch_id TEXT NOT NULL DEFAULT 'main';
      ALTER TABLE trip_workspaces ADD COLUMN branches_json TEXT NOT NULL DEFAULT '{}';

      CREATE TABLE IF NOT EXISTS telemetry_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_telemetry_events_type_time
        ON telemetry_events(event_type, created_at DESC);
    `,
  },
  {
    version: 3,
    name: 'layer5_outbound_comms_logs',
    sql: `
      ALTER TABLE trip_workspaces ADD COLUMN comms_log_json TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    version: 4,
    name: 'layer6_advisor_portfolio',
    sql: `
      CREATE TABLE IF NOT EXISTS advisor_portfolio_trips (
        client_trip_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `,
  },
  {
    version: 5,
    name: 'trip_shortlist_persistence',
    sql: `
      ALTER TABLE trip_workspaces ADD COLUMN shortlist_json TEXT NOT NULL DEFAULT '[]';
    `,
  },
];

const SENSITIVE_KEY_RE = /email|phone|passport|card|pan|secret|token|password|whisperSender/i;

export function redactPiiPayload(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = v
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
        .replace(/\b(?:\d[ -]*){13,19}\b/g, '[REDACTED_PAN]')
        .replace(/\+?\d[\d\s()-]{8,}\d/g, '[REDACTED_PHONE]');
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = redactPiiPayload(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}
