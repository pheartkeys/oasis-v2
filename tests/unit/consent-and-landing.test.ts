import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_CONSENT_CATEGORIES,
  CONSENT_CATEGORY_META,
  CONSENT_POLICY_VERSION,
  DEFAULT_CONSENT_PREFERENCES,
  filterCommercialCardsWithIntegrity,
  OptInConsentManager,
  SEEDED_SPONSORED_ENTRIES,
  toCommercialConsentPreferences,
  type ConsentAuditRecord,
  type ConsentCategoryId,
  type MarketplaceSuppressionContext,
} from '@oasis/shared';
import { PushNotificationService } from '@oasis/companion-relay';
import {
  ConsentOnboardingSqliteStore,
  LATEST_SQLITE_SCHEMA_VERSION,
  OasisSqliteStore,
} from '../../apps/desktop-electron/src';

const REQUIRED_CATEGORIES: readonly ConsentCategoryId[] = [
  'localTelemetryDiagnostics',
  'proactiveLidClosedPush',
  'sponsoredOffersAndAds',
  'sweepstakesEligibility',
  'promotionalPartnerEmails',
  'handsFreeGazeAndMic',
  'telecomAutoCallerConsent',
];

const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function makeMarketplaceContext(
  mgr: OptInConsentManager,
  overrides: Partial<MarketplaceSuppressionContext> = {},
): MarketplaceSuppressionContext {
  return {
    viewMode: 'planning',
    isCrisisTriage: false,
    partnerScopeMode: 'all_market_enriched',
    clientFrontstagePreview: false,
    viewportNeighborhoodSize: 30,
    consent: toCommercialConsentPreferences(mgr.getPreferences()),
    ...overrides,
  };
}

describe('Layer 11 — Opt-In Consent Audit, SQLite v10 Persistence, Marketplace & Push Enforcement', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('1. writes immutable ISO-timestamped audit rows across all 7 categories, persists in SQLite v10, and rejects duplicate audit_id overwrite', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v10-consent-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'oasis-v2.sqlite');

    const db1 = new OasisSqliteStore(dbPath);
    expect(LATEST_SQLITE_SCHEMA_VERSION).toBe(10);
    expect(db1.getUserVersion()).toBe(10);

    const store1 = new ConsentOnboardingSqliteStore(db1);
    const mgr = new OptInConsentManager();
    const observed: Array<{ category: ConsentCategoryId; granted: boolean }> = [];
    const unsubscribe = mgr.subscribe((_prefs, audit) => {
      if (audit) observed.push({ category: audit.category, granted: audit.granted });
    });

    const baseMs = Date.UTC(2026, 11, 21, 18, 0, 0, 0);
    const expectedLatest: Record<ConsentCategoryId, boolean> = { ...DEFAULT_CONSENT_PREFERENCES };
    const written: ConsentAuditRecord[] = [];

    for (let i = 0; i < ALL_CONSENT_CATEGORIES.length; i += 1) {
      const category = ALL_CONSENT_CATEGORIES[i];
      const prev = expectedLatest[category];
      const next = !prev;
      const rec = mgr.setPreference(category, next, {
        userId: 'user-alpha',
        source: i % 2 === 0 ? 'consent_center' : 'onboarding_wizard',
        nowMs: baseMs + i * 1000,
      });

      expect(Object.isFrozen(rec)).toBe(true);
      expect(rec.auditId).toBeTruthy();
      expect(rec.userId).toBe('user-alpha');
      expect(rec.category).toBe(category);
      expect(rec.previousValue).toBe(prev);
      expect(rec.granted).toBe(next);
      expect(rec.policyVersion).toBe(CONSENT_POLICY_VERSION);
      expect(rec.timestampIso).toMatch(ISO_UTC_RE);

      expectedLatest[category] = next;
      written.push(rec);
      store1.appendConsentAudit(rec);
    }

    // Re-toggle one category so getLatestConsentState must resolve the newest value.
    const overrideRec = mgr.setPreference('sponsoredOffersAndAds', true, {
      userId: 'user-alpha',
      source: 'intel_menu',
      nowMs: baseMs + 10_000,
    });
    expectedLatest.sponsoredOffersAndAds = true;
    store1.appendConsentAudit(overrideRec);

    unsubscribe();
    expect(observed).toHaveLength(ALL_CONSENT_CATEGORIES.length + 1);
    expect(mgr.listAuditLog()).toHaveLength(ALL_CONSENT_CATEGORIES.length + 1);
    db1.close();

    // Reopen SQLite v10 and verify persistence + immutability.
    const db2 = new OasisSqliteStore(dbPath);
    expect(db2.getUserVersion()).toBe(10);
    const store2 = new ConsentOnboardingSqliteStore(db2);

    const persistedRows = store2.listConsentAudit('user-alpha');
    expect(persistedRows).toHaveLength(ALL_CONSENT_CATEGORIES.length + 1);
    expect(persistedRows[0].auditId).toBe(overrideRec.auditId);
    expect(persistedRows[0].source).toBe('intel_menu');
    expect(store2.getLatestConsentState('user-alpha')).toEqual(expectedLatest);

    // Append-only primary key must reject overwriting an existing audit_id.
    expect(() =>
      store2.appendConsentAudit({
        ...written[0],
        granted: !written[0].granted,
        timestampIso: new Date(baseMs + 99_000).toISOString(),
      }),
    ).toThrow(/UNIQUE constraint failed|audit_id/i);

    // Re-check latest state was untouched by the rejected duplicate write.
    expect(store2.getLatestConsentState('user-alpha')).toEqual(expectedLatest);

    const rehydrated = new OptInConsentManager(
      store2.getLatestConsentState('user-alpha'),
      persistedRows.map((row) => ({
        ...row,
        source: row.source as ConsentAuditRecord['source'],
        category: row.category as ConsentCategoryId,
      })),
    );
    expect(rehydrated.getPreferences()).toEqual(expectedLatest);

    rehydrated.reset();
    expect(rehydrated.getPreferences()).toEqual(DEFAULT_CONSENT_PREFERENCES);
    expect(rehydrated.listAuditLog()).toHaveLength(0);

    db2.close();
  });

  it('2. enforces marketplace commercial suppression when revoking sponsoredOffersAndAds & sweepstakesEligibility or calling revokeAllOptional', () => {
    const mgr = new OptInConsentManager();

    const baseline = filterCommercialCardsWithIntegrity(
      SEEDED_SPONSORED_ENTRIES,
      makeMarketplaceContext(mgr),
    );
    expect(baseline.eligible.length).toBeGreaterThan(0);
    expect(baseline.suppressedReason).toBeNull();

    // Revoking only sponsoredOffersAndAds suppresses promo/native/local offers while keeping sweepstakes.
    mgr.setPreference('sponsoredOffersAndAds', false, { userId: 'user-mkt' });
    const partial = filterCommercialCardsWithIntegrity(
      SEEDED_SPONSORED_ENTRIES,
      makeMarketplaceContext(mgr),
    );
    expect(partial.eligible.every((entry) => entry.commercial.kind === 'sweepstakes')).toBe(true);
    expect(partial.rejectedIds.some((r) => r.reason === 'consent_sponsored_disabled')).toBe(true);
    expect(partial.rejectedIds.some((r) => r.reason === 'consent_local_business_disabled')).toBe(true);

    // Revoking sweepstakesEligibility as well suppresses 100% of commercial cards.
    mgr.setPreference('sweepstakesEligibility', false, { userId: 'user-mkt' });
    const noneViaToggles = filterCommercialCardsWithIntegrity(
      SEEDED_SPONSORED_ENTRIES,
      makeMarketplaceContext(mgr),
    );
    expect(noneViaToggles.eligible).toEqual([]);
    expect(noneViaToggles.suppressedReason).toBe('user_opted_out');

    // Re-enable commercial categories, then revoke all optional preferences in one action.
    mgr.setPreference('sponsoredOffersAndAds', true, { userId: 'user-mkt' });
    mgr.setPreference('sweepstakesEligibility', true, { userId: 'user-mkt' });
    const revokeRecords = mgr.revokeAllOptional({
      userId: 'user-mkt',
      source: 'consent_center',
      nowMs: Date.UTC(2026, 11, 21, 19, 0, 0),
    });
    expect(revokeRecords).toHaveLength(6);
    expect(mgr.isGranted('telecomAutoCallerConsent')).toBe(true);

    const noneViaRevokeAll = filterCommercialCardsWithIntegrity(
      SEEDED_SPONSORED_ENTRIES,
      makeMarketplaceContext(mgr),
    );
    expect(noneViaRevokeAll.eligible).toEqual([]);
    expect(noneViaRevokeAll.suppressedReason).toBe('user_opted_out');
  });

  it('3. suppresses lid-closed push dispatches for opted-out users while delivering to consented peers', () => {
    const onDeliver = vi.fn();
    const push = new PushNotificationService({ onDeliver });

    push.subscribe({
      endpoint: 'https://push.oasis.test/optout',
      keys: { p256dh: 'p256dh-optout', auth: 'auth-optout' },
      tripId: 'trip-maui',
      peerId: 'peer-optout',
      userId: 'user-optout',
      triggers: ['cash_price_drop'],
    });
    push.subscribe({
      endpoint: 'https://push.oasis.test/consented',
      keys: { p256dh: 'p256dh-consented', auth: 'auth-consented' },
      tripId: 'trip-maui',
      peerId: 'peer-consented',
      userId: 'user-consented',
      triggers: ['cash_price_drop'],
    });

    push.setUserPushConsent('user-optout', false);
    expect(push.isUserPushConsentGranted('user-optout')).toBe(false);
    expect(push.isUserPushConsentGranted('user-consented')).toBe(true);

    // Trip-wide event: only the consented peer receives a dispatch.
    const broadcastRecords = push.dispatchNotification({
      tripId: 'trip-maui',
      trigger: 'cash_price_drop',
      title: 'Maui Rate Drop',
      body: 'Wailea villa dropped $140/night.',
    });
    expect(broadcastRecords).toHaveLength(1);
    expect(broadcastRecords[0]).toMatchObject({
      peerId: 'peer-consented',
      endpoint: 'https://push.oasis.test/consented',
      status: 'dispatched',
    });
    expect(onDeliver).toHaveBeenCalledTimes(1);

    // Targeted dispatch solely to opted-out user emits 0 dispatched and 0 queued records.
    const suppressedTargeted = push.dispatchNotification({
      tripId: 'trip-maui',
      trigger: 'cash_price_drop',
      title: 'Direct Alert',
      body: 'Should be suppressed.',
      targetPeerIds: ['peer-optout'],
    });
    expect(suppressedTargeted).toEqual([]);
    expect(push.listQueuedNotifications('trip-maui')).toHaveLength(1);

    // Event-level suppression by data.userId also returns 0 records.
    const suppressedByEventUser = push.dispatchNotification({
      tripId: 'trip-maui',
      trigger: 'cash_price_drop',
      title: 'User-Scoped Alert',
      body: 'Should also be suppressed.',
      data: { userId: 'user-optout' },
    });
    expect(suppressedByEventUser).toEqual([]);
    expect(push.listQueuedNotifications('trip-maui')).toHaveLength(1);

    // Re-granting consent resumes delivery.
    push.setUserPushConsent('user-optout', true);
    const resumed = push.dispatchNotification({
      tripId: 'trip-maui',
      trigger: 'cash_price_drop',
      title: 'Resumed Alert',
      body: 'Consent restored.',
      targetPeerIds: ['peer-optout'],
    });
    expect(resumed).toHaveLength(1);
    expect(resumed[0]).toMatchObject({ peerId: 'peer-optout', status: 'dispatched' });
  });

  it('4. exposes all 7 required categories in ALL_CONSENT_CATEGORIES with complete metadata', () => {
    expect(ALL_CONSENT_CATEGORIES).toHaveLength(7);
    expect(new Set(ALL_CONSENT_CATEGORIES)).toEqual(new Set(REQUIRED_CATEGORIES));

    for (const category of REQUIRED_CATEGORIES) {
      const meta = CONSENT_CATEGORY_META[category];
      expect(meta).toBeDefined();
      expect(meta.id).toBe(category);
      expect(meta.title.trim().length).toBeGreaterThan(0);
      expect(meta.summary.trim().length).toBeGreaterThan(0);
      expect(meta.affectsSubsystem.trim().length).toBeGreaterThan(0);
      expect(typeof meta.defaultGranted).toBe('boolean');
      expect(DEFAULT_CONSENT_PREFERENCES[category]).toBe(meta.defaultGranted);
    }

    expect(DEFAULT_CONSENT_PREFERENCES.promotionalPartnerEmails).toBe(false);
    expect(DEFAULT_CONSENT_PREFERENCES.handsFreeGazeAndMic).toBe(false);
    expect(DEFAULT_CONSENT_PREFERENCES.telecomAutoCallerConsent).toBe(true);
    expect(toCommercialConsentPreferences(DEFAULT_CONSENT_PREFERENCES)).toEqual({
      sponsoredOffersEnabled: true,
      localBusinessOffersEnabled: true,
      nativeAdsEnabled: true,
      sweepstakesEnabled: true,
    });
  });
});
