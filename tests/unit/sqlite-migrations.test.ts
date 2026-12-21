import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LATEST_SQLITE_SCHEMA_VERSION,
  OasisSqliteStore,
  SQLITE_MIGRATIONS,
} from '../../apps/desktop-electron/src';

describe('Versioned node:sqlite Store & PRAGMA user_version Migrations', () => {
  const tempDirs: string[] = [];

  function makeTempDbPath(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v2-sqlite-'));
    tempDirs.push(dir);
    return path.join(dir, 'oasis-v2.sqlite');
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('initializes WAL mode, applies numbered PRAGMA user_version migrations, and persists all 6 tables with PII redaction', () => {
    const dbPath = makeTempDbPath();
    const store = new OasisSqliteStore(dbPath);

    expect(store.getJournalMode()).toBe('wal');
    expect(store.getUserVersion()).toBe(LATEST_SQLITE_SCHEMA_VERSION);

    store.upsertUser({
      userId: 'user-maya',
      name: 'Maya Lin',
      avatar: 'ML',
      archetype: 'vo_ts_vc_member',
      loyaltyOverlays: [{ overlayId: 'partner:mvc_abound', memberTier: 'Reserve' }],
      updatedAt: 1000,
    });
    expect(store.listUsers()[0]?.name).toBe('Maya Lin');

    store.upsertTripWorkspace({
      tripId: 'trip-maui',
      userId: 'user-maya',
      title: 'Maui Villa & Island Hop',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12–19, 2027',
      tripDna: { schemaVersion: '2.0.0', userArchetype: 'vo_ts_vc_member' },
      snapshot: { xAxis: 'effectiveCost' },
      activeBranchId: 'branch-b',
      branches: { main: { name: 'Main' }, 'branch-b': { name: 'Kapalua Bridge' } },
      updatedAt: 2000,
    });
    const workspaces = store.listTripWorkspaces('user-maya');
    expect(workspaces.length).toBe(1);
    expect(workspaces[0].activeBranchId).toBe('branch-b');

    const sampleBytes = new Uint8Array([1, 2, 3, 4, 42, 99]);
    store.saveCrdtSnapshot('trip-maui', 'public_room', 'oasis-pub-trip-maui', sampleBytes);
    store.saveCrdtSnapshot('trip-maui', 'advisor_backstage', 'oasis-b2b-trip-maui', new Uint8Array([7, 8]));
    expect(Array.from(store.loadCrdtSnapshot('trip-maui', 'public_room', 'oasis-pub-trip-maui')!)).toEqual([
      1, 2, 3, 4, 42, 99,
    ]);

    store.upsertProviderAccount({
      accountId: 'a0123456789abcdef',
      provider: 'claude',
      label: 'Primary Pro',
      homeDir: '/tmp/provider-accounts/a0123456789abcdef',
      authMode: 'oauth',
      poolStrategy: 'fillFirst',
      rateLimits: { headroomPct: 88 },
      updatedAt: 3000,
    });
    expect(store.listProviderAccounts().length).toBe(1);

    store.upsertPipelineSession({
      sessionId: 'sess-1',
      tripId: 'trip-maui',
      tier: 'Tier Y',
      provider: 'claude',
      model: 'claude-haiku',
      messages: [{ role: 'user', content: 'Sort Maui by net cost', timestamp: 3000 }],
      updatedAt: 3000,
    });
    expect(store.getPipelineSession('sess-1')?.tier).toBe('Tier Y');

    // Append-only telemetry redacts raw emails, card PANs, and sensitive keys automatically
    store.appendTelemetryEvent({
      id: 'tel-1',
      eventType: 'checkout_preview',
      payload: {
        note: 'Contact maya@example.com with card 4111-1111-1111-1111',
        passportNumber: 'X99887766',
        safeMetricMs: 14.2,
      },
      createdAt: 4000,
    });
    const events = store.listTelemetryEvents(10);
    expect(events.length).toBe(1);
    expect(events[0].payload.passportNumber).toBe('[REDACTED]');
    expect(String(events[0].payload.note)).not.toContain('maya@example.com');
    expect(String(events[0].payload.note)).not.toContain('4111-1111');
    expect(events[0].payload.safeMetricMs).toBe(14.2);

    store.close();
  });

  it('upgrades an existing v1 database cleanly to v2 without losing existing trip_workspaces rows', () => {
    const dbPath = makeTempDbPath();

    // Manually seed a v1 database
    const rawDb = new DatabaseSync(dbPath);
    rawDb.exec(SQLITE_MIGRATIONS[0].sql);
    rawDb.exec('PRAGMA user_version = 1;');
    rawDb
      .prepare(
        `INSERT INTO trip_workspaces (trip_id, user_id, title, destination, dates, trip_dna_json, snapshot_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run('trip-legacy', 'user-maya', 'Legacy Maui', 'Maui', '2027-07-12', '{}', '{}', 1000);
    rawDb.close();

    // Opening with OasisSqliteStore migrates v1 -> v2 while preserving data
    const upgraded = new OasisSqliteStore(dbPath);
    expect(upgraded.getUserVersion()).toBe(LATEST_SQLITE_SCHEMA_VERSION);
    const list = upgraded.listTripWorkspaces('user-maya');
    expect(list.length).toBe(1);
    expect(list[0].tripId).toBe('trip-legacy');
    expect(list[0].activeBranchId).toBe('main');
    upgraded.close();
  });
});
