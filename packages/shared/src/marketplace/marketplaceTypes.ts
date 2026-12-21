import type { MosaicItem, SearchFilters, Vertical, ViewMode } from '../types';

export type CommercialCardKind = 'promo_deal' | 'sweepstakes' | 'p2p_local_offer' | 'native_ad';

export type DisclosureLabel =
  | 'Sponsored'
  | 'Partner Deal'
  | 'Local Business'
  | 'P2P Offer'
  | 'Sweepstakes';

export interface CommercialConsentPreferences {
  sponsoredOffersEnabled: boolean;
  sweepstakesEnabled: boolean;
  localBusinessOffersEnabled: boolean;
  nativeAdsEnabled: boolean;
}

/**
 * Local demo default until Layer 11's `OptInConsentCenter` overrides preferences.
 */
export const DEFAULT_COMMERCIAL_CONSENT: CommercialConsentPreferences = {
  sponsoredOffersEnabled: true,
  sweepstakesEnabled: true,
  localBusinessOffersEnabled: true,
  nativeAdsEnabled: true,
};

export interface SweepstakesDetails {
  sweepstakesId: string;
  prizeTitle: string;
  prizeValueUsd: number;
  endsAtIso: string;
  eligibility: string;
  oddsDisclosure: string;
  officialRulesSummary: string;
  noPurchaseNecessary: true;
  maxEntriesPerUser: number;
}

export interface SponsoredCardMetadata {
  itemId: string;
  kind: CommercialCardKind;
  disclosureLabel: DisclosureLabel;
  sponsorName: string;
  whyYouAreSeeingThis: string;
  destinationTags: string[];
  promoDiscountUsd?: number;
  promoMultiplierPct?: number;
  transferBonusLabel?: string;
  couponCode?: string;
  sweepstakes?: SweepstakesDetails;
  listingOrigin?: 'p2p_owner' | 'local_business' | 'brand_direct';
  verifiedOwner?: boolean;
  distanceFromAnchorMi?: number;
  injectionSanitized?: boolean;
  strippedDirectives?: string[];
}

export interface SponsoredCatalogEntry {
  item: MosaicItem;
  commercial: SponsoredCardMetadata;
}

export interface SweepstakesEntryReceipt {
  entryId: string;
  sweepstakesId: string;
  itemId: string;
  tripId: string;
  enteredAt: number;
  confirmationCode: string;
  noPurchaseNecessaryAcknowledged: true;
}

export interface CommercialListingSubmission {
  tripId: string;
  kind: 'p2p_local_offer' | 'promo_deal';
  listingOrigin: 'p2p_owner' | 'local_business' | 'brand_direct';
  sponsorName: string;
  title: string;
  location: string;
  vertical: Vertical;
  priceUsd: number;
  promoDiscountUsd?: number;
  description: string;
  distanceMi?: number;
  stepFree?: boolean;
  refundable?: boolean;
}

export interface MarketplaceSuppressionContext {
  viewMode: ViewMode;
  isCrisisTriage: boolean;
  partnerScopeMode: 'all_market_enriched' | 'member_portfolio_only';
  clientFrontstagePreview: boolean;
  consent: CommercialConsentPreferences;
  anonymousComfortCapUsd?: number | null;
  filters?: Partial<SearchFilters>;
  requiredBitmask?: number;
  destinationQuery?: string;
  viewportNeighborhoodSize?: number;
}

export interface AnonymizedAdTelemetryEvent {
  eventKind:
    | 'commercial_impression'
    | 'commercial_click'
    | 'commercial_dismiss'
    | 'sweepstakes_enter';
  itemId: string;
  commercialKind: CommercialCardKind;
  disclosureLabel: DisclosureLabel;
  timestamp: number;
}
