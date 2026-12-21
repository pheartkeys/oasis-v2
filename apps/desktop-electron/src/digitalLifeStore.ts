import type { DatabaseSync } from 'node:sqlite';
import type { OasisSqliteStore } from './sqliteStore';

export type DigitalLifeConnectionKind = 'inbox' | 'calendar';

export interface GazeCalibrationRow {
  profileId: string;
  displayKey: string;
  modelId: string;
  calibrationJson: string;
  meanErrorPx: number;
  updatedAt: number;
}

export interface ConnectedDigitalLifeRow {
  connectionId: string;
  kind: DigitalLifeConnectionKind;
  provider: string;
  accountLabel: string;
  status: string;
  configJson: string;
  updatedAt: number;
}

export interface TripMemoriesJournalRow {
  tripId: string;
  journalJson: string;
  profileOptIn: boolean;
  updatedAt: number;
}

const VALID_CONNECTION_KINDS = new Set<DigitalLifeConnectionKind>(['inbox', 'calendar']);

function assertNonEmpty(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required`);
  }
  return value.trim();
}

function assertValidJsonString(value: unknown, field: string, requireObject = false): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} must be a non-empty JSON string`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`${field} must be valid JSON`);
  }
  if (requireObject && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
    throw new Error(`${field} must serialize a JSON object`);
  }
  return value;
}

function mapGazeRow(r: Record<string, unknown>): GazeCalibrationRow {
  return {
    profileId: String(r.profile_id),
    displayKey: String(r.display_key),
    modelId: String(r.model_id),
    calibrationJson: String(r.calibration_json),
    meanErrorPx: Number(r.mean_error_px ?? 0),
    updatedAt: Number(r.updated_at),
  };
}

function mapConnectionRow(r: Record<string, unknown>): ConnectedDigitalLifeRow {
  return {
    connectionId: String(r.connection_id),
    kind: String(r.kind) as DigitalLifeConnectionKind,
    provider: String(r.provider),
    accountLabel: String(r.account_label),
    status: String(r.status ?? 'sandbox'),
    configJson: String(r.config_json ?? '{}'),
    updatedAt: Number(r.updated_at),
  };
}

function mapMemoriesRow(r: Record<string, unknown>): TripMemoriesJournalRow {
  return {
    tripId: String(r.trip_id),
    journalJson: String(r.journal_json),
    profileOptIn: Number(r.profile_opt_in) !== 0,
    updatedAt: Number(r.updated_at),
  };
}

/**
 * Layer 9 SQLite store for `gaze_calibration_profiles`, `connected_inboxes_calendars`,
 * and `trip_memories_journals` (schema v8).
 */
export class DigitalLifeSqliteStore {
  private readonly db: DatabaseSync;

  constructor(store: OasisSqliteStore) {
    this.db = store.getDatabase();
  }

  public saveGazeCalibration(record: GazeCalibrationRow): void {
    const profileId = assertNonEmpty(record.profileId, 'profileId');
    const displayKey = assertNonEmpty(record.displayKey, 'displayKey');
    const modelId = assertNonEmpty(record.modelId, 'modelId');
    const calibrationJson = assertValidJsonString(record.calibrationJson, 'calibrationJson');
    const meanErrorPx = Number(record.meanErrorPx ?? 0);
    if (!Number.isFinite(meanErrorPx) || meanErrorPx < 0) {
      throw new Error('meanErrorPx must be a non-negative finite number');
    }
    const updatedAt = Number.isFinite(record.updatedAt) ? Number(record.updatedAt) : Date.now();

    this.db
      .prepare(`
        INSERT INTO gaze_calibration_profiles (
          profile_id, display_key, model_id, calibration_json, mean_error_px, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(profile_id) DO UPDATE SET
          display_key = excluded.display_key,
          model_id = excluded.model_id,
          calibration_json = excluded.calibration_json,
          mean_error_px = excluded.mean_error_px,
          updated_at = excluded.updated_at
      `)
      .run(profileId, displayKey, modelId, calibrationJson, meanErrorPx, updatedAt);
  }

  public loadGazeCalibration(displayKey?: string): GazeCalibrationRow | null {
    const trimmed = typeof displayKey === 'string' ? displayKey.trim() : '';
    const row = (
      trimmed
        ? this.db
            .prepare(
              'SELECT * FROM gaze_calibration_profiles WHERE display_key = ? ORDER BY updated_at DESC LIMIT 1',
            )
            .get(trimmed)
        : this.db
            .prepare('SELECT * FROM gaze_calibration_profiles ORDER BY updated_at DESC LIMIT 1')
            .get()
    ) as Record<string, unknown> | undefined;
    return row ? mapGazeRow(row) : null;
  }

  public listGazeCalibrations(): GazeCalibrationRow[] {
    const rows = this.db
      .prepare('SELECT * FROM gaze_calibration_profiles ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapGazeRow);
  }

  public saveConnection(record: ConnectedDigitalLifeRow): void {
    const connectionId = assertNonEmpty(record.connectionId, 'connectionId');
    if (!VALID_CONNECTION_KINDS.has(record.kind)) {
      throw new Error(`Invalid connection kind: ${String(record.kind)}`);
    }
    const provider = assertNonEmpty(record.provider, 'provider');
    const accountLabel = assertNonEmpty(record.accountLabel, 'accountLabel');
    const status = typeof record.status === 'string' && record.status.trim() ? record.status.trim() : 'sandbox';
    const configJson = assertValidJsonString(record.configJson ?? '{}', 'configJson', true);
    const updatedAt = Number.isFinite(record.updatedAt) ? Number(record.updatedAt) : Date.now();

    this.db
      .prepare(`
        INSERT INTO connected_inboxes_calendars (
          connection_id, kind, provider, account_label, status, config_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(connection_id) DO UPDATE SET
          kind = excluded.kind,
          provider = excluded.provider,
          account_label = excluded.account_label,
          status = excluded.status,
          config_json = excluded.config_json,
          updated_at = excluded.updated_at
      `)
      .run(connectionId, record.kind, provider, accountLabel, status, configJson, updatedAt);
  }

  public listConnections(kind?: DigitalLifeConnectionKind): ConnectedDigitalLifeRow[] {
    if (kind && !VALID_CONNECTION_KINDS.has(kind)) {
      throw new Error(`Invalid connection kind: ${String(kind)}`);
    }
    const rows = (
      kind
        ? this.db
            .prepare('SELECT * FROM connected_inboxes_calendars WHERE kind = ? ORDER BY updated_at DESC')
            .all(kind)
        : this.db
            .prepare('SELECT * FROM connected_inboxes_calendars ORDER BY updated_at DESC')
            .all()
    ) as Array<Record<string, unknown>>;
    return rows.map(mapConnectionRow);
  }

  public deleteConnection(connectionId: string): boolean {
    const trimmed = typeof connectionId === 'string' ? connectionId.trim() : '';
    if (!trimmed) return false;
    const res = this.db
      .prepare('DELETE FROM connected_inboxes_calendars WHERE connection_id = ?')
      .run(trimmed);
    return Number(res.changes ?? 0) > 0;
  }

  public saveMemoriesJournal(record: TripMemoriesJournalRow): void {
    const tripId = assertNonEmpty(record.tripId, 'tripId');
    const journalJson = assertValidJsonString(record.journalJson, 'journalJson');
    const profileOptIn = record.profileOptIn ? 1 : 0;
    const updatedAt = Number.isFinite(record.updatedAt) ? Number(record.updatedAt) : Date.now();

    this.db
      .prepare(`
        INSERT INTO trip_memories_journals (trip_id, journal_json, profile_opt_in, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(trip_id) DO UPDATE SET
          journal_json = excluded.journal_json,
          profile_opt_in = excluded.profile_opt_in,
          updated_at = excluded.updated_at
      `)
      .run(tripId, journalJson, profileOptIn, updatedAt);
  }

  public loadMemoriesJournal(tripId: string): TripMemoriesJournalRow | null {
    const trimmed = typeof tripId === 'string' ? tripId.trim() : '';
    if (!trimmed) return null;
    const row = this.db
      .prepare('SELECT * FROM trip_memories_journals WHERE trip_id = ? LIMIT 1')
      .get(trimmed) as Record<string, unknown> | undefined;
    return row ? mapMemoriesRow(row) : null;
  }

  public listMemoriesJournals(): TripMemoriesJournalRow[] {
    const rows = this.db
      .prepare('SELECT * FROM trip_memories_journals ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapMemoriesRow);
  }
}
