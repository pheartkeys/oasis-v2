export interface SqliteMigration {
  version: number;
  name: string;
  sql: string;
}

export const LATEST_SQLITE_SCHEMA_VERSION = 10;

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
  {
    version: 6,
    name: 'layer7_auth_vault_invites',
    sql: `
      CREATE TABLE IF NOT EXISTS auth_sessions (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        archetype TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        refresh_handle TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_revoked
        ON auth_sessions(user_id, revoked);

      CREATE TABLE IF NOT EXISTS vault_items_encrypted (
        item_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('login', 'card', 'gift_card', 'loyalty')),
        label TEXT NOT NULL,
        envelope_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_vault_items_encrypted_user_category
        ON vault_items_encrypted(user_id, category);

      CREATE TABLE IF NOT EXISTS workspace_invites (
        invite_id TEXT PRIMARY KEY,
        trip_id TEXT NOT NULL,
        inviter_user_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('Organizer', 'Editor', 'Viewer')),
        token_hash TEXT NOT NULL,
        recipient_email TEXT,
        accepted_by_user_id TEXT,
        revoked INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_workspace_invites_trip_expires
        ON workspace_invites(trip_id, expires_at);
    `,
  },
  {
    version: 7,
    name: 'layer8_connectors_fleet_stripe',
    sql: `
      CREATE TABLE IF NOT EXISTS connectors_config (
        connector_id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('mcp_server', 'plugin', 'bot', 'awardwallet', 'membership')),
        name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        config_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_connectors_config_kind_enabled
        ON connectors_config(kind, enabled);

      CREATE TABLE IF NOT EXISTS computer_nodes (
        node_id TEXT PRIMARY KEY,
        target TEXT NOT NULL CHECK (target IN ('local_machine', 'cloud_computer')),
        label TEXT NOT NULL,
        endpoint_url TEXT,
        status TEXT NOT NULL DEFAULT 'online',
        routing_json TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stripe_escrow_intents (
        intent_id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        trip_id TEXT NOT NULL,
        participant_user_id TEXT NOT NULL,
        amount_usd REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        payment_token TEXT NOT NULL,
        capture_method TEXT NOT NULL DEFAULT 'manual',
        status TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_stripe_escrow_intents_order_status
        ON stripe_escrow_intents(order_id, status);
    `,
  },
  {
    version: 8,
    name: 'layer9_handsfree_digital_life_memories',
    sql: `
      CREATE TABLE IF NOT EXISTS gaze_calibration_profiles (
        profile_id TEXT PRIMARY KEY,
        display_key TEXT NOT NULL,
        model_id TEXT NOT NULL,
        calibration_json TEXT NOT NULL,
        mean_error_px REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_gaze_calibration_display_updated
        ON gaze_calibration_profiles(display_key, updated_at DESC);

      CREATE TABLE IF NOT EXISTS connected_inboxes_calendars (
        connection_id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('inbox', 'calendar')),
        provider TEXT NOT NULL,
        account_label TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'sandbox',
        config_json TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_connected_inboxes_calendars_kind_updated
        ON connected_inboxes_calendars(kind, updated_at DESC);

      CREATE TABLE IF NOT EXISTS trip_memories_journals (
        trip_id TEXT PRIMARY KEY,
        journal_json TEXT NOT NULL,
        profile_opt_in INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
    `,
  },
  {
    version: 9,
    name: 'layer10_marketplace_and_custom_cartridges',
    sql: `
      CREATE TABLE IF NOT EXISTS sponsored_listings (
        listing_id TEXT PRIMARY KEY,
        trip_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('promo_deal', 'sweepstakes', 'p2p_local_offer', 'native_ad')),
        disclosure_label TEXT NOT NULL,
        sponsor_name TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sponsored_listings_trip_created
        ON sponsored_listings(trip_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS sweepstakes_entries (
        entry_id TEXT PRIMARY KEY,
        sweepstakes_id TEXT NOT NULL,
        trip_id TEXT NOT NULL,
        item_id TEXT NOT NULL,
        confirmation_code TEXT NOT NULL,
        no_purchase_ack INTEGER NOT NULL DEFAULT 1,
        entered_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sweepstakes_entries_trip_entered
        ON sweepstakes_entries(trip_id, entered_at DESC);

      CREATE TABLE IF NOT EXISTS custom_partner_cartridges (
        overlay_id TEXT PRIMARY KEY,
        brand_name TEXT NOT NULL,
        schema_version TEXT NOT NULL,
        cartridge_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_custom_partner_cartridges_updated
        ON custom_partner_cartridges(updated_at DESC);
    `,
  },
  {
    version: 10,
    name: 'layer11_consent_audit_and_onboarding',
    sql: `
      CREATE TABLE IF NOT EXISTS user_consent_audit (
        audit_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        category TEXT NOT NULL,
        granted INTEGER NOT NULL,
        previous_value INTEGER NOT NULL,
        source TEXT NOT NULL,
        policy_version TEXT NOT NULL,
        timestamp_iso TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_user_consent_audit_user_time
        ON user_consent_audit(user_id, timestamp_iso DESC);

      CREATE TABLE IF NOT EXISTS onboarding_state (
        user_id TEXT PRIMARY KEY,
        wizard_step INTEGER NOT NULL DEFAULT 1,
        wizard_completed INTEGER NOT NULL DEFAULT 0,
        wizard_skipped INTEGER NOT NULL DEFAULT 0,
        tour_completed_ids_json TEXT NOT NULL DEFAULT '[]',
        tour_active INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
    `,
  },
];

const SENSITIVE_KEY_RE =
  /email|phone|passport|card|pan|secret|token|password|whisperSender|cvv|cvc|pin|totp|passphrase/i;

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
