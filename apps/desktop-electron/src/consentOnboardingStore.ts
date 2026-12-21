import type { DatabaseSync } from 'node:sqlite';
import type { OasisSqliteStore } from './sqliteStore';

export interface ConsentAuditRow {
  auditId: string;
  userId: string;
  category: string;
  granted: boolean;
  previousValue: boolean;
  source: string;
  policyVersion: string;
  timestampIso: string;
}

export interface OnboardingStateRow {
  userId: string;
  wizardStep: number;
  wizardCompleted: boolean;
  wizardSkipped: boolean;
  tourCompletedIdsJson: string;
  tourActive: boolean;
  updatedAt: number;
}

function assertNonEmpty(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required`);
  }
  return value.trim();
}

function assertBoolean(value: unknown, field: string): number {
  if (typeof value !== 'boolean') {
    throw new Error(`${field} must be a boolean`);
  }
  return value ? 1 : 0;
}

function assertValidJsonArrayString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} must be a non-empty JSON array string`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`${field} must be valid JSON`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`${field} must serialize a JSON array`);
  }
  return value;
}

function mapConsentAuditRow(r: Record<string, unknown>): ConsentAuditRow {
  return {
    auditId: String(r.audit_id),
    userId: String(r.user_id),
    category: String(r.category),
    granted: Number(r.granted) !== 0,
    previousValue: Number(r.previous_value) !== 0,
    source: String(r.source),
    policyVersion: String(r.policy_version),
    timestampIso: String(r.timestamp_iso),
  };
}

function mapOnboardingStateRow(r: Record<string, unknown>): OnboardingStateRow {
  return {
    userId: String(r.user_id),
    wizardStep: Number(r.wizard_step ?? 1),
    wizardCompleted: Number(r.wizard_completed) !== 0,
    wizardSkipped: Number(r.wizard_skipped) !== 0,
    tourCompletedIdsJson: String(r.tour_completed_ids_json ?? '[]'),
    tourActive: Number(r.tour_active) !== 0,
    updatedAt: Number(r.updated_at),
  };
}

/**
 * Layer 11 SQLite store for immutable `user_consent_audit` and `onboarding_state` (schema v10).
 */
export class ConsentOnboardingSqliteStore {
  private readonly db: DatabaseSync;

  constructor(store: OasisSqliteStore) {
    this.db = store.getDatabase();
  }

  /**
   * Append-only insert into `user_consent_audit`. Never mutates or overwrites prior audit rows.
   */
  public appendConsentAudit(row: ConsentAuditRow): void {
    const auditId = assertNonEmpty(row.auditId, 'auditId');
    const userId = assertNonEmpty(row.userId, 'userId');
    const category = assertNonEmpty(row.category, 'category');
    const granted = assertBoolean(row.granted, 'granted');
    const previousValue = assertBoolean(row.previousValue, 'previousValue');
    const source = assertNonEmpty(row.source, 'source');
    const policyVersion = assertNonEmpty(row.policyVersion, 'policyVersion');
    const timestampIso =
      typeof row.timestampIso === 'string' && row.timestampIso.trim()
        ? row.timestampIso.trim()
        : new Date().toISOString();

    this.db
      .prepare(`
        INSERT INTO user_consent_audit (
          audit_id, user_id, category, granted, previous_value, source, policy_version, timestamp_iso
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(auditId, userId, category, granted, previousValue, source, policyVersion, timestampIso);
  }

  public listConsentAudit(userId?: string, limit = 200): ConsentAuditRow[] {
    const trimmed = typeof userId === 'string' ? userId.trim() : '';
    const safeLimit =
      typeof limit === 'number' && Number.isFinite(limit) && limit > 0
        ? Math.max(1, Math.min(2000, Math.floor(limit)))
        : 200;

    const rows = (
      trimmed
        ? this.db
            .prepare(`
              SELECT * FROM user_consent_audit
              WHERE user_id = ?
              ORDER BY timestamp_iso DESC, rowid DESC
              LIMIT ?
            `)
            .all(trimmed, safeLimit)
        : this.db
            .prepare(`
              SELECT * FROM user_consent_audit
              ORDER BY timestamp_iso DESC, rowid DESC
              LIMIT ?
            `)
            .all(safeLimit)
    ) as Array<Record<string, unknown>>;
    return rows.map(mapConsentAuditRow);
  }

  public getLatestConsentState(userId: string): Record<string, boolean> {
    const trimmed = typeof userId === 'string' ? userId.trim() : '';
    if (!trimmed) return {};

    const rows = this.db
      .prepare(`
        SELECT category, granted
        FROM user_consent_audit
        WHERE user_id = ?
        ORDER BY timestamp_iso ASC, rowid ASC
      `)
      .all(trimmed) as Array<Record<string, unknown>>;

    const latest: Record<string, boolean> = {};
    for (const r of rows) {
      latest[String(r.category)] = Number(r.granted) !== 0;
    }
    return latest;
  }

  public saveOnboardingState(row: OnboardingStateRow): void {
    const userId = assertNonEmpty(row.userId, 'userId');
    const wizardStep = Number.isFinite(row.wizardStep) ? Math.floor(Number(row.wizardStep)) : 1;
    if (wizardStep < 0) {
      throw new Error('wizardStep must be a non-negative integer');
    }
    const wizardCompleted = row.wizardCompleted ? 1 : 0;
    const wizardSkipped = row.wizardSkipped ? 1 : 0;
    const tourCompletedIdsJson = assertValidJsonArrayString(
      row.tourCompletedIdsJson ?? '[]',
      'tourCompletedIdsJson',
    );
    const tourActive = row.tourActive ? 1 : 0;
    const updatedAt = Number.isFinite(row.updatedAt) ? Number(row.updatedAt) : Date.now();

    this.db
      .prepare(`
        INSERT INTO onboarding_state (
          user_id, wizard_step, wizard_completed, wizard_skipped, tour_completed_ids_json, tour_active, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          wizard_step = excluded.wizard_step,
          wizard_completed = excluded.wizard_completed,
          wizard_skipped = excluded.wizard_skipped,
          tour_completed_ids_json = excluded.tour_completed_ids_json,
          tour_active = excluded.tour_active,
          updated_at = excluded.updated_at
      `)
      .run(userId, wizardStep, wizardCompleted, wizardSkipped, tourCompletedIdsJson, tourActive, updatedAt);
  }

  public loadOnboardingState(userId: string): OnboardingStateRow | null {
    const trimmed = typeof userId === 'string' ? userId.trim() : '';
    if (!trimmed) return null;
    const row = this.db
      .prepare('SELECT * FROM onboarding_state WHERE user_id = ? LIMIT 1')
      .get(trimmed) as Record<string, unknown> | undefined;
    return row ? mapOnboardingStateRow(row) : null;
  }
}
