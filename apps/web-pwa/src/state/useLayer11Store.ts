import { create } from 'zustand';
import {
  commandBus, OnboardingTourEngine, OptInConsentManager, toCommercialConsentPreferences,
  type ConsentAuditRecord, type ConsentCategoryId, type ConsentPreferencesState,
  type OnboardingStateSnapshot, type OnboardingWizardStepId, type TourCanvasEventKind,
} from '@oasis/shared';
import { telemetryQueue } from '../runtime/telemetryQueue';
import { useAuthVaultStore } from './useAuthVaultStore';
import { useLayer10Store } from './useLayer10Store';
import { useLayer9Store } from './useLayer9Store';
import { useSpatialStore } from './useSpatialStore';

export type PublicRouteView = 'app' | 'landing' | 'privacy' | 'terms' | 'consent' | 'partner';
export type PartnerInquiryType =
  | 'Hospitality Brand / Vacation Club Cartridge'
  | 'Travel Agency / Consortium'
  | 'Local Business / P2P Offer';

export interface PartnerInquiryInput {
  partnerType: PartnerInquiryType;
  organizationName: string;
  contactEmail: string;
  message: string;
}

export interface PartnerInquiryRecord extends PartnerInquiryInput {
  id: string;
  confirmationCode: string;
  createdAt: number;
}

interface DesktopLayer11Bridge {
  isDesktop?: boolean;
  consent?: { appendAudit?: (record: ConsentAuditRecord) => Promise<unknown> };
  onboarding?: {
    saveState?: (record: {
      userId: string; wizardStep: number; wizardCompleted: boolean; wizardSkipped: boolean;
      tourCompletedIds: string[]; tourActive: boolean; updatedAt: number;
    }) => Promise<unknown>;
  };
}

const VALID_PUBLIC_ROUTES = new Set<PublicRouteView>(['app', 'landing', 'privacy', 'terms', 'consent', 'partner']);

const getDesktop = (): DesktopLayer11Bridge | undefined =>
  typeof window !== 'undefined' ? (window as unknown as { oasisDesktop?: DesktopLayer11Bridge }).oasisDesktop : undefined;

const asPublicRoute = (raw: string | null | undefined): PublicRouteView | null => {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/^#?\/+|\/+$/g, '');
  return VALID_PUBLIC_ROUTES.has(cleaned as PublicRouteView) ? (cleaned as PublicRouteView) : null;
};

export function resolveInitialPublicRoute(): PublicRouteView {
  if (typeof window === 'undefined' || getDesktop()?.isDesktop) return 'app';
  const fromQuery = asPublicRoute(new URLSearchParams(window.location.search).get('view'));
  if (fromQuery) return fromQuery;
  const fromHash = asPublicRoute(window.location.hash.split('?')[0]);
  if (fromHash) return fromHash;
  const segments = window.location.pathname.split('/').filter(Boolean);
  return asPublicRoute(segments[segments.length - 1]) ?? 'app';
}

function syncBrowserUrl(view: PublicRouteView): void {
  if (typeof window === 'undefined') return;
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
  try {
    const url = new URL(window.location.href);
    if (asPublicRoute(url.hash.split('?')[0])) url.hash = '';
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length > 0 && asPublicRoute(segments[segments.length - 1])) {
      segments.pop();
      url.pathname = segments.length > 0 ? `/${segments.join('/')}` : '/';
    }
    if (view === 'app') url.searchParams.delete('view');
    else url.searchParams.set('view', view);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {
    // Ignore history API restrictions in sandboxed environments
  }
}

const consentManager = new OptInConsentManager();
const tourEngine = new OnboardingTourEngine();
const activeUserId = (): string => useAuthVaultStore.getState().currentUser?.id ?? 'local-user';

function persistOnboarding(snapshot: OnboardingStateSnapshot): void {
  void getDesktop()?.onboarding?.saveState?.({
    userId: activeUserId(), wizardStep: snapshot.wizardStep,
    wizardCompleted: snapshot.wizardCompleted, wizardSkipped: snapshot.wizardSkipped,
    tourCompletedIds: snapshot.completedMilestoneIds, tourActive: snapshot.tourActive,
    updatedAt: snapshot.updatedAt,
  }).catch(() => {});
}

function enforceLiveConsent(prefs: ConsentPreferencesState, auditRecords: readonly ConsentAuditRecord[]): void {
  useLayer10Store.getState().setConsent(toCommercialConsentPreferences(prefs));
  telemetryQueue.setEnabled(prefs.localTelemetryDiagnostics);
  if (!prefs.handsFreeGazeAndMic) void useLayer9Store.getState().setGazeEnabled(false);
  const appendAudit = getDesktop()?.consent?.appendAudit;
  if (appendAudit) {
    for (const rec of auditRecords) void appendAudit(rec).catch(() => {});
  }
}

export interface Layer11StoreState {
  publicRoute: PublicRouteView;
  partnerInquiryOpen: boolean;
  partnerInquiries: PartnerInquiryRecord[];
  consentPrefs: ConsentPreferencesState;
  consentAuditLog: ConsentAuditRecord[];
  onboarding: OnboardingStateSnapshot;

  navigateRoute: (view: PublicRouteView) => void;
  setPartnerInquiryOpen: (open: boolean) => void;
  submitPartnerInquiry: (input: PartnerInquiryInput) => PartnerInquiryRecord;
  setConsentCategory: (category: ConsentCategoryId, granted: boolean, source?: ConsentAuditRecord['source']) => ConsentAuditRecord;
  revokeAllOptional: (source?: ConsentAuditRecord['source']) => ConsentAuditRecord[];
  openWizard: (step?: OnboardingWizardStepId) => void;
  setWizardStep: (step: OnboardingWizardStepId) => void;
  completeWizard: () => void;
  skipWizard: () => void;
  startTour: () => void;
  stopTour: () => void;
  recordTourEvent: (event: TourCanvasEventKind) => void;
  completeActiveMilestone: () => void;
  skipActiveMilestone: () => void;
  resetLocalDataAndConsent: () => void;
  resetLayer11ForTesting: () => void;
}

const initialRoute = resolveInitialPublicRoute();

export const useLayer11Store = create<Layer11StoreState>((set) => {
  const applyOnboarding = (snapshot: OnboardingStateSnapshot) => {
    persistOnboarding(snapshot);
    set({ onboarding: snapshot });
  };
  return {
    publicRoute: initialRoute,
    partnerInquiryOpen: initialRoute === 'partner',
    partnerInquiries: [],
    consentPrefs: consentManager.getPreferences(),
    consentAuditLog: consentManager.listAuditLog(),
    onboarding: tourEngine.getSnapshot(),

    navigateRoute: (view) => {
      syncBrowserUrl(view);
      set({ publicRoute: view, partnerInquiryOpen: view === 'partner' });
    },

    setPartnerInquiryOpen: (open) =>
      set((s) => {
        const nextRoute = !open && s.publicRoute === 'partner' ? 'landing' : s.publicRoute;
        if (nextRoute !== s.publicRoute) syncBrowserUrl(nextRoute);
        return { partnerInquiryOpen: open, publicRoute: nextRoute };
      }),

    submitPartnerInquiry: (input) => {
      const code = `PTR-${Date.now().toString(36).slice(-4).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const record: PartnerInquiryRecord = {
        id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        confirmationCode: code,
        partnerType: input.partnerType,
        organizationName: input.organizationName.trim(),
        contactEmail: input.contactEmail.trim(),
        message: input.message.trim(),
        createdAt: Date.now(),
      };
      set((s) => ({ partnerInquiries: [record, ...s.partnerInquiries] }));
      useSpatialStore.getState().setToast(`Partner inquiry received · ${code}`);
      return record;
    },

    setConsentCategory: (category, granted, source = 'consent_center') => {
      const audit = consentManager.setPreference(category, granted, { userId: activeUserId(), source });
      const prefs = consentManager.getPreferences();
      enforceLiveConsent(prefs, [audit]);
      set({ consentPrefs: prefs, consentAuditLog: consentManager.listAuditLog() });
      return audit;
    },

    revokeAllOptional: (source = 'consent_center') => {
      const records = consentManager.revokeAllOptional({ userId: activeUserId(), source });
      const prefs = consentManager.getPreferences();
      enforceLiveConsent(prefs, records);
      set({ consentPrefs: prefs, consentAuditLog: consentManager.listAuditLog() });
      useSpatialStore.getState().setToast('All optional consent categories revoked');
      return records;
    },

    openWizard: (step) => applyOnboarding(tourEngine.openWizard(step)),
    setWizardStep: (step) => applyOnboarding(tourEngine.setWizardStep(step)),
    completeWizard: () => applyOnboarding(tourEngine.completeWizard()),
    skipWizard: () => applyOnboarding(tourEngine.skipWizard()),
    startTour: () => applyOnboarding(tourEngine.startTour()),
    stopTour: () => applyOnboarding(tourEngine.stopTour()),
    completeActiveMilestone: () => applyOnboarding(tourEngine.completeActiveMilestone()),
    skipActiveMilestone: () => applyOnboarding(tourEngine.skipActiveMilestone()),

    recordTourEvent: (event) => {
      const result = tourEngine.recordCanvasEvent(event);
      if (!result.matchedMilestoneId) return;
      applyOnboarding(result.snapshot);
      useSpatialStore.getState().setToast(
        result.snapshot.tourActive ? `Tour step complete (${result.snapshot.progressPct}%)` : 'Gesture Tour complete!',
      );
    },

    resetLocalDataAndConsent: () => {
      consentManager.reset();
      const prefs = consentManager.getPreferences();
      enforceLiveConsent(prefs, []);
      applyOnboarding(tourEngine.reset());
      useAuthVaultStore.getState().lockVault();
      if (typeof window !== 'undefined') {
        try { window.localStorage.clear(); } catch { /* ignore storage errors */ }
      }
      set({ partnerInquiries: [], consentPrefs: prefs, consentAuditLog: [] });
      useSpatialStore.getState().setToast('Local preferences, vault session, and tour state wiped');
    },

    resetLayer11ForTesting: () => {
      consentManager.reset();
      const prefs = consentManager.getPreferences();
      telemetryQueue.setEnabled(prefs.localTelemetryDiagnostics);
      useLayer10Store.getState().setConsent(toCommercialConsentPreferences(prefs));
      const nextRoute = resolveInitialPublicRoute();
      set({
        publicRoute: nextRoute, partnerInquiryOpen: nextRoute === 'partner', partnerInquiries: [],
        consentPrefs: prefs, consentAuditLog: [], onboarding: tourEngine.reset(),
      });
    },
  };
});

if (typeof window !== 'undefined') {
  commandBus.onCommand((entry) => {
    const state = useLayer11Store.getState();
    if (!state.onboarding.tourActive) return;
    if (entry.type === 'CAMERA_DIRECT' && entry.source === 'human') state.recordTourEvent('pan');
    else if (entry.type === 'SET_AXES' || entry.type === 'TRIP_DOCK_MUTATION') state.recordTourEvent('hud_explore');
  });

  (window as unknown as { __OASIS_ONBOARDING__?: Record<string, unknown> }).__OASIS_ONBOARDING__ = {
    getState: () => useLayer11Store.getState(),
    navigateRoute: (view: PublicRouteView) => useLayer11Store.getState().navigateRoute(view),
    setConsentCategory: (category: ConsentCategoryId, granted: boolean, source?: ConsentAuditRecord['source']) =>
      useLayer11Store.getState().setConsentCategory(category, granted, source),
    revokeAllOptional: (source?: ConsentAuditRecord['source']) => useLayer11Store.getState().revokeAllOptional(source),
    openWizard: (step?: OnboardingWizardStepId) => useLayer11Store.getState().openWizard(step),
    completeWizard: () => useLayer11Store.getState().completeWizard(),
    skipWizard: () => useLayer11Store.getState().skipWizard(),
    startTour: () => useLayer11Store.getState().startTour(),
    stopTour: () => useLayer11Store.getState().stopTour(),
    recordTourEvent: (event: TourCanvasEventKind) => useLayer11Store.getState().recordTourEvent(event),
    completeActiveMilestone: () => useLayer11Store.getState().completeActiveMilestone(),
    skipActiveMilestone: () => useLayer11Store.getState().skipActiveMilestone(),
  };
}
