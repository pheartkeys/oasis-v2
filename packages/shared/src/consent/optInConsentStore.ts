import type { CommercialConsentPreferences } from '../marketplace/marketplaceTypes';

export const CONSENT_POLICY_VERSION = '2026.12';

export type ConsentCategoryId =
  | 'localTelemetryDiagnostics'
  | 'proactiveLidClosedPush'
  | 'sponsoredOffersAndAds'
  | 'sweepstakesEligibility'
  | 'promotionalPartnerEmails'
  | 'handsFreeGazeAndMic'
  | 'telecomAutoCallerConsent';

export const ALL_CONSENT_CATEGORIES: readonly ConsentCategoryId[] = [
  'localTelemetryDiagnostics',
  'proactiveLidClosedPush',
  'sponsoredOffersAndAds',
  'sweepstakesEligibility',
  'promotionalPartnerEmails',
  'handsFreeGazeAndMic',
  'telecomAutoCallerConsent',
] as const;

export interface ConsentCategoryMeta {
  id: ConsentCategoryId;
  title: string;
  summary: string;
  affectsSubsystem: string;
  defaultGranted: boolean;
}

export const CONSENT_CATEGORY_META: Record<ConsentCategoryId, ConsentCategoryMeta> = {
  localTelemetryDiagnostics: {
    id: 'localTelemetryDiagnostics',
    title: 'Local Telemetry & Diagnostics',
    summary: 'Allow anonymized local crash, latency, and UX diagnostics to queue for review.',
    affectsSubsystem: 'telemetryQueue.ts',
    defaultGranted: true,
  },
  proactiveLidClosedPush: {
    id: 'proactiveLidClosedPush',
    title: 'Proactive Lid-Closed Push Alerts',
    summary: 'Receive background watcher alerts for churn windows, price drops, and delays.',
    affectsSubsystem: 'pushNotificationService.ts',
    defaultGranted: true,
  },
  sponsoredOffersAndAds: {
    id: 'sponsoredOffersAndAds',
    title: 'Sponsored Offers & Native Ads',
    summary: 'Display labeled partner deals, local business offers, and sponsored cards.',
    affectsSubsystem:
      'useLayer10Store.ts (sponsoredOffersEnabled, localBusinessOffersEnabled, nativeAdsEnabled)',
    defaultGranted: true,
  },
  sweepstakesEligibility: {
    id: 'sweepstakesEligibility',
    title: 'Sweepstakes Eligibility',
    summary: 'Surface no-purchase-necessary promotional sweepstakes cards and entry receipts.',
    affectsSubsystem: 'useLayer10Store.ts (sweepstakesEnabled)',
    defaultGranted: true,
  },
  promotionalPartnerEmails: {
    id: 'promotionalPartnerEmails',
    title: 'Promotional Partner Emails',
    summary: 'Receive optional seasonal travel deals and announcements from verified partners.',
    affectsSubsystem: 'Partner email announcements',
    defaultGranted: false,
  },
  handsFreeGazeAndMic: {
    id: 'handsFreeGazeAndMic',
    title: 'Hands-Free Gaze & Mic',
    summary: 'Enable local MediaPipe webcam gaze tracking and AudioWorklet voice activity detection.',
    affectsSubsystem: 'MediaPipe m69 local webcam & AudioWorklet VAD',
    defaultGranted: false,
  },
  telecomAutoCallerConsent: {
    id: 'telecomAutoCallerConsent',
    title: 'Telecom Auto-Caller Preamble',
    summary: 'Include jurisdiction-aware automated-caller and recording consent announcements.',
    affectsSubsystem: 'Jurisdiction-aware automated-caller & recording consent preamble',
    defaultGranted: true,
  },
};

export type ConsentPreferencesState = Record<ConsentCategoryId, boolean>;

export const DEFAULT_CONSENT_PREFERENCES: ConsentPreferencesState = {
  localTelemetryDiagnostics: CONSENT_CATEGORY_META.localTelemetryDiagnostics.defaultGranted,
  proactiveLidClosedPush: CONSENT_CATEGORY_META.proactiveLidClosedPush.defaultGranted,
  sponsoredOffersAndAds: CONSENT_CATEGORY_META.sponsoredOffersAndAds.defaultGranted,
  sweepstakesEligibility: CONSENT_CATEGORY_META.sweepstakesEligibility.defaultGranted,
  promotionalPartnerEmails: CONSENT_CATEGORY_META.promotionalPartnerEmails.defaultGranted,
  handsFreeGazeAndMic: CONSENT_CATEGORY_META.handsFreeGazeAndMic.defaultGranted,
  telecomAutoCallerConsent: CONSENT_CATEGORY_META.telecomAutoCallerConsent.defaultGranted,
};

const REVOCABLE_OPTIONAL_CATEGORIES: readonly ConsentCategoryId[] = [
  'localTelemetryDiagnostics',
  'proactiveLidClosedPush',
  'sponsoredOffersAndAds',
  'sweepstakesEligibility',
  'promotionalPartnerEmails',
  'handsFreeGazeAndMic',
] as const;

export interface ConsentAuditRecord {
  auditId: string;
  userId: string;
  category: ConsentCategoryId;
  granted: boolean;
  previousValue: boolean;
  source: 'consent_center' | 'onboarding_wizard' | 'intel_menu' | 'api';
  timestampIso: string;
  policyVersion: string;
}

export interface ConsentUpdateOptions {
  userId?: string;
  source?: ConsentAuditRecord['source'];
  nowMs?: number;
}

export type ConsentListener = (
  prefs: ConsentPreferencesState,
  audit?: ConsentAuditRecord,
) => void;

export function toCommercialConsentPreferences(
  prefs: ConsentPreferencesState,
): CommercialConsentPreferences {
  return {
    sponsoredOffersEnabled: prefs.sponsoredOffersAndAds,
    localBusinessOffersEnabled: prefs.sponsoredOffersAndAds,
    nativeAdsEnabled: prefs.sponsoredOffersAndAds,
    sweepstakesEnabled: prefs.sweepstakesEligibility,
  };
}

function freezeAudit(record: ConsentAuditRecord): ConsentAuditRecord {
  return Object.freeze({ ...record });
}

export class OptInConsentManager {
  private prefs: ConsentPreferencesState = { ...DEFAULT_CONSENT_PREFERENCES };
  private auditLog: ConsentAuditRecord[] = [];
  private listeners = new Set<ConsentListener>();
  private auditSeq = 0;

  constructor(
    initialPrefs?: Partial<ConsentPreferencesState>,
    initialAuditLog?: readonly ConsentAuditRecord[],
  ) {
    if (initialPrefs || initialAuditLog) {
      this.hydrate(initialPrefs ?? {}, initialAuditLog);
    }
  }

  public getPreferences(): ConsentPreferencesState {
    return { ...this.prefs };
  }

  public isGranted(category: ConsentCategoryId): boolean {
    return this.prefs[category];
  }

  public setPreference(
    category: ConsentCategoryId,
    granted: boolean,
    opts: ConsentUpdateOptions = {},
  ): ConsentAuditRecord {
    const previousValue = this.prefs[category];
    const nextValue = Boolean(granted);
    const nowMs = opts.nowMs ?? Date.now();
    this.prefs = { ...this.prefs, [category]: nextValue };
    this.auditSeq += 1;

    const record = freezeAudit({
      auditId: `consent_${nowMs}_${this.auditSeq}`,
      userId: opts.userId?.trim() || 'local-user',
      category,
      granted: nextValue,
      previousValue,
      source: opts.source ?? 'consent_center',
      timestampIso: new Date(nowMs).toISOString(),
      policyVersion: CONSENT_POLICY_VERSION,
    });
    this.auditLog.push(record);
    this.notify(record);
    return record;
  }

  public revokeAllOptional(opts: ConsentUpdateOptions = {}): ConsentAuditRecord[] {
    const records: ConsentAuditRecord[] = [];
    const baseMs = opts.nowMs ?? Date.now();
    for (const category of REVOCABLE_OPTIONAL_CATEGORIES) {
      records.push(
        this.setPreference(category, false, {
          userId: opts.userId,
          source: opts.source,
          nowMs: baseMs,
        }),
      );
    }
    return records;
  }

  public listAuditLog(): ConsentAuditRecord[] {
    return [...this.auditLog];
  }

  public subscribe(listener: ConsentListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public hydrate(
    prefs: Partial<ConsentPreferencesState>,
    auditLog?: readonly ConsentAuditRecord[],
  ): void {
    const nextPrefs: ConsentPreferencesState = { ...DEFAULT_CONSENT_PREFERENCES };
    for (const category of ALL_CONSENT_CATEGORIES) {
      if (typeof prefs[category] === 'boolean') {
        nextPrefs[category] = prefs[category];
      }
    }
    this.prefs = nextPrefs;
    if (auditLog !== undefined) {
      this.auditLog = auditLog.map(freezeAudit);
      this.auditSeq = this.auditLog.length;
    }
    this.notify();
  }

  public reset(): void {
    this.prefs = { ...DEFAULT_CONSENT_PREFERENCES };
    this.auditLog = [];
    this.auditSeq = 0;
    this.notify();
  }

  private notify(audit?: ConsentAuditRecord): void {
    const snapshot = this.getPreferences();
    for (const listener of this.listeners) {
      listener(snapshot, audit);
    }
  }
}
