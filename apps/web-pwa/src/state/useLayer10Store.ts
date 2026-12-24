import { create } from 'zustand';
import {
  buildAnonymizedAdTelemetry, buildMicroQuantileTreemap, BUILTIN_PARTNER_CARTRIDGES, createSweepstakesEntryReceipt,
  DEFAULT_COMMERCIAL_CONSENT, sanitizeAndCreateCommercialListing, SEEDED_SPONSORED_ENTRIES, validatePartnerCartridge,
  validateSweepstakesEligibility,
  type ActiveCartridgeSelection, type CommercialConsentPreferences, type CommercialListingSubmission,
  type MosaicItem, type PartnerCartridgeV2, type SponsoredCardMetadata, type SponsoredCatalogEntry,
  type SweepstakesEntryReceipt,
} from '@oasis/shared';
import { telemetryQueue } from '../runtime/telemetryQueue';
import { buildAttentionContext } from './attentionSignals';
import { useSpatialStore } from './useSpatialStore';

interface DesktopLayer10Bridge {
  marketplace?: {
    saveListing?: (record: {
      listingId: string; tripId: string; kind: SponsoredCardMetadata['kind'];
      disclosureLabel: string; sponsorName: string; payloadJson: string; createdAt: number;
    }) => Promise<unknown>;
    saveSweepstakesEntry?: (record: {
      entryId: string; sweepstakesId: string; tripId: string; itemId: string;
      confirmationCode: string; noPurchaseAck: boolean; enteredAt: number;
    }) => Promise<unknown>;
  };
  cartridges?: {
    saveCustom?: (record: {
      overlayId: string; brandName: string; schemaVersion: string; cartridgeJson: string;
    }) => Promise<unknown>;
  };
}

const getDesktop = (): DesktopLayer10Bridge | undefined =>
  typeof window !== 'undefined' ? (window as unknown as { oasisDesktop?: DesktopLayer10Bridge }).oasisDesktop : undefined;

const DEFAULT_ACTIVE_CARTRIDGES: ActiveCartridgeSelection[] = [
  { overlayId: 'partner:mvc_abound', tierId: 'Reserve', enabled: true },
  { overlayId: 'partner:hgv_max', tierId: 'Premier', enabled: false },
  { overlayId: 'partner:amex_fhr_chase_edit', tierId: 'Amex_FHR', enabled: false },
  { overlayId: 'partner:virtuoso_stars', tierId: 'Marriott_STARS_Luminous', enabled: false },
];

export interface SubmitListingResult {
  entry: SponsoredCatalogEntry;
  injectionDetected: boolean;
  strippedDirectives: string[];
}

export interface EnterSweepstakesResult {
  ok: boolean;
  reasons: string[];
  receipt: SweepstakesEntryReceipt | null;
}

export interface Layer10StoreState {
  consent: CommercialConsentPreferences;
  sponsoredEntries: SponsoredCatalogEntry[];
  dismissedCommercialIds: string[];
  sweepstakesReceipts: SweepstakesEntryReceipt[];
  activeSweepstakesItemId: string | null;
  submitListingOpen: boolean;
  activeCartridges: ActiveCartridgeSelection[];
  customCartridges: PartnerCartridgeV2[];

  setConsent: (patch: Partial<CommercialConsentPreferences>) => void;
  toggleAllSponsoredOptIn: (enabled: boolean) => void;
  setSubmitListingOpen: (open: boolean) => void;
  openSweepstakesDrawer: (itemId?: string | null) => void;
  closeSweepstakesDrawer: () => void;
  getCommercialMeta: (itemId: string) => SponsoredCardMetadata | null;
  isKindAllowedByConsent: (kind: SponsoredCardMetadata['kind']) => boolean;
  submitCommercialListing: (submission: CommercialListingSubmission) => SubmitListingResult;
  enterSweepstakes: (itemId: string) => EnterSweepstakesResult;
  dismissCommercialCard: (itemId: string) => void;
  toggleCartridge: (overlayId: string) => void;
  setCartridgeTier: (overlayId: string, tierId: string) => void;
  saveCustomCartridge: (draft: PartnerCartridgeV2) => { ok: boolean; errors: string[] };
  resetLayer10ForTesting: () => void;
}

function injectItemIntoSpatialStore(item: MosaicItem): void {
  const sp = useSpatialStore.getState();
  if (sp.items.some((existing) => existing.id === item.id)) return;
  const nextItems = [...sp.items, item];
  const nextReqId = sp.layoutRequestSeq + 1;
  const nextLayout = buildMicroQuantileTreemap({
    requestId: nextReqId, items: nextItems, xAxis: sp.xAxis, yAxis: sp.yAxis,
    effectiveCostMode: sp.effectiveCostMode, searchMode: sp.searchMode, filters: sp.filters,
    eliminatedIds: sp.eliminatedIds, constitution: sp.tripDna.tripConstitution, saliencePolicy: sp.saliencePolicy,
    attention: buildAttentionContext(),
  });
  useSpatialStore.setState({ items: nextItems, layout: nextLayout, layoutRequestSeq: nextReqId });
}

const cloneDefaultCartridges = (): ActiveCartridgeSelection[] => DEFAULT_ACTIVE_CARTRIDGES.map((c) => ({ ...c }));

function recordAdTelemetry(
  eventKind: 'commercial_impression' | 'commercial_click' | 'commercial_dismiss' | 'sweepstakes_enter',
  meta: SponsoredCardMetadata,
): void {
  const payload = buildAnonymizedAdTelemetry({
    eventKind, itemId: meta.itemId, commercialKind: meta.kind, disclosureLabel: meta.disclosureLabel,
  });
  telemetryQueue.record(eventKind, {
    itemId: payload.itemId, commercialKind: payload.commercialKind,
    disclosureLabel: payload.disclosureLabel, timestamp: payload.timestamp,
  });
}

export const useLayer10Store = create<Layer10StoreState>((set, get) => ({
  consent: { ...DEFAULT_COMMERCIAL_CONSENT },
  sponsoredEntries: [...SEEDED_SPONSORED_ENTRIES],
  dismissedCommercialIds: [],
  sweepstakesReceipts: [],
  activeSweepstakesItemId: null,
  submitListingOpen: false,
  activeCartridges: cloneDefaultCartridges(),
  customCartridges: [],

  setConsent: (patch) => set((s) => ({ consent: { ...s.consent, ...patch } })),

  toggleAllSponsoredOptIn: (enabled) => {
    set({
      consent: {
        sponsoredOffersEnabled: enabled, sweepstakesEnabled: enabled,
        localBusinessOffersEnabled: enabled, nativeAdsEnabled: enabled,
      },
    });
    useSpatialStore.getState().setToast(
      enabled ? 'Sponsored offers & sweepstakes enabled' : 'All commercial offers hidden (opted out)',
    );
  },

  setSubmitListingOpen: (submitListingOpen) => set({ submitListingOpen }),

  openSweepstakesDrawer: (itemId) => {
    if (itemId) { set({ activeSweepstakesItemId: itemId }); return; }
    const first = get().sponsoredEntries.find((e) => e.commercial.kind === 'sweepstakes');
    set({ activeSweepstakesItemId: first?.item.id ?? null });
  },

  closeSweepstakesDrawer: () => set({ activeSweepstakesItemId: null }),

  getCommercialMeta: (itemId) => get().sponsoredEntries.find((e) => e.item.id === itemId)?.commercial ?? null,

  isKindAllowedByConsent: (kind) => {
    const { consent } = get();
    if (kind === 'promo_deal') return consent.sponsoredOffersEnabled;
    if (kind === 'native_ad') return consent.sponsoredOffersEnabled && consent.nativeAdsEnabled;
    if (kind === 'sweepstakes') return consent.sweepstakesEnabled;
    return consent.localBusinessOffersEnabled;
  },

  submitCommercialListing: (submission) => {
    const result = sanitizeAndCreateCommercialListing(submission);
    set((s) => ({ sponsoredEntries: [result.entry, ...s.sponsoredEntries] }));
    injectItemIntoSpatialStore(result.entry.item);
    void getDesktop()?.marketplace?.saveListing?.({
      listingId: result.entry.item.id, tripId: submission.tripId, kind: result.entry.commercial.kind,
      disclosureLabel: result.entry.commercial.disclosureLabel, sponsorName: result.entry.commercial.sponsorName,
      payloadJson: JSON.stringify(result.entry), createdAt: Date.now(),
    });
    useSpatialStore.getState().setToast(
      result.injectionDetected
        ? `Sanitized listing added (${result.strippedDirectives.length} injected directive(s) stripped)`
        : `Added "${result.entry.item.title}" to spatial canvas`,
    );
    return result;
  },

  enterSweepstakes: (itemId) => {
    const state = get();
    const entry = state.sponsoredEntries.find((e) => e.item.id === itemId);
    const details = entry?.commercial.sweepstakes;
    if (!entry || !details) return { ok: false, reasons: ['Sweepstakes entry not found.'], receipt: null };
    const existingEntryCount = state.sweepstakesReceipts.filter((r) => r.sweepstakesId === details.sweepstakesId).length;
    const elig = validateSweepstakesEligibility(details, { existingEntryCount });
    if (!elig.eligible) {
      useSpatialStore.getState().setToast(elig.reasons[0] ?? 'Not eligible to enter sweepstakes');
      return { ok: false, reasons: elig.reasons, receipt: null };
    }
    const receipt = createSweepstakesEntryReceipt({ details, itemId, tripId: useSpatialStore.getState().activeTripId });
    set((s) => ({ sweepstakesReceipts: [...s.sweepstakesReceipts, receipt] }));
    recordAdTelemetry('sweepstakes_enter', entry.commercial);
    void getDesktop()?.marketplace?.saveSweepstakesEntry?.({
      entryId: receipt.entryId, sweepstakesId: receipt.sweepstakesId, tripId: receipt.tripId,
      itemId: receipt.itemId, confirmationCode: receipt.confirmationCode,
      noPurchaseAck: receipt.noPurchaseNecessaryAcknowledged, enteredAt: receipt.enteredAt,
    });
    useSpatialStore.getState().setToast(`Entered sweepstakes · Receipt ${receipt.confirmationCode}`);
    return { ok: true, reasons: [], receipt };
  },

  dismissCommercialCard: (itemId) => {
    const meta = get().getCommercialMeta(itemId);
    if (meta) recordAdTelemetry('commercial_dismiss', meta);
    set((s) => ({
      dismissedCommercialIds: s.dismissedCommercialIds.includes(itemId)
        ? s.dismissedCommercialIds
        : [...s.dismissedCommercialIds, itemId],
    }));
  },

  toggleCartridge: (overlayId) =>
    set((s) => {
      if (s.activeCartridges.some((c) => c.overlayId === overlayId)) {
        return {
          activeCartridges: s.activeCartridges.map((c) =>
            c.overlayId === overlayId ? { ...c, enabled: c.enabled === false } : c,
          ),
        };
      }
      const def =
        s.customCartridges.find((c) => c.overlayId === overlayId) ??
        BUILTIN_PARTNER_CARTRIDGES.find((c) => c.overlayId === overlayId);
      return {
        activeCartridges: [...s.activeCartridges, { overlayId, tierId: def?.tiers[0]?.tierId ?? 'Default', enabled: true }],
      };
    }),

  setCartridgeTier: (overlayId, tierId) =>
    set((s) => {
      if (!s.activeCartridges.some((c) => c.overlayId === overlayId)) {
        return { activeCartridges: [...s.activeCartridges, { overlayId, tierId, enabled: true }] };
      }
      return {
        activeCartridges: s.activeCartridges.map((c) => (c.overlayId === overlayId ? { ...c, tierId } : c)),
      };
    }),

  saveCustomCartridge: (draft) => {
    const validation = validatePartnerCartridge(draft);
    if (!validation.valid) return { ok: false, errors: validation.errors };
    const cloned = JSON.parse(JSON.stringify(draft)) as PartnerCartridgeV2;
    set((s) => ({
      customCartridges: [cloned, ...s.customCartridges.filter((c) => c.overlayId !== cloned.overlayId)],
      activeCartridges: s.activeCartridges.some((c) => c.overlayId === cloned.overlayId)
        ? s.activeCartridges
        : [...s.activeCartridges, { overlayId: cloned.overlayId, tierId: cloned.tiers[0].tierId, enabled: false }],
    }));
    void getDesktop()?.cartridges?.saveCustom?.({
      overlayId: cloned.overlayId, brandName: cloned.brandName,
      schemaVersion: cloned.schemaVersion, cartridgeJson: JSON.stringify(cloned),
    });
    useSpatialStore.getState().setToast(`Saved custom cartridge ${cloned.overlayId}`);
    return { ok: true, errors: [] };
  },

  resetLayer10ForTesting: () =>
    set({
      consent: { ...DEFAULT_COMMERCIAL_CONSENT }, sponsoredEntries: [...SEEDED_SPONSORED_ENTRIES],
      dismissedCommercialIds: [], sweepstakesReceipts: [], activeSweepstakesItemId: null,
      submitListingOpen: false, activeCartridges: cloneDefaultCartridges(), customCartridges: [],
    }),
}));
