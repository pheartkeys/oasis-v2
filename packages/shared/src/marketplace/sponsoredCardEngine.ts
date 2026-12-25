import { runZeroToolExtractionSandbox, sanitizeUntrustedPayload } from '../governance/untrustedSandbox';
import { enforceCommercialViewportDensityCap } from '../intelligence/attentionGovernor';
import { CapabilityBit, computeItemCapabilityMask } from '../spatial/columnarCatalog';
import type { MosaicItem, Vertical } from '../types';
import type {
  AnonymizedAdTelemetryEvent, CommercialCardKind, CommercialListingSubmission,
  DisclosureLabel, MarketplaceSuppressionContext, SponsoredCardMetadata, SponsoredCatalogEntry,
} from './marketplaceTypes';

const VERTICAL_MEDIA: Record<Vertical, { img: string; grad: string }> = {
  resort: { img: 'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=900&q=80', grad: 'linear-gradient(135deg, #7fd3d8 0%, #bfe6dc 55%, #f6dfb8 100%)' },
  hotel: { img: 'https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=900&q=80', grad: 'linear-gradient(135deg, #c9bfe6 0%, #e0d3ea 55%, #f3dfcb 100%)' },
  cruise: { img: 'https://images.unsplash.com/photo-1548574505-5e239809ee19?auto=format&fit=crop&w=900&q=80', grad: 'linear-gradient(135deg, #7fb6e3 0%, #a9d2ee 55%, #d8edf7 100%)' },
  private_jet: { img: 'https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=900&q=80', grad: 'linear-gradient(135deg, #b8c4d6 0%, #d2dae6 55%, #f0e2c8 100%)' },
  airbnb_cabin: { img: 'https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?auto=format&fit=crop&w=900&q=80', grad: 'linear-gradient(135deg, #a3cdb0 0%, #c7dfc6 55%, #ead9bd 100%)' },
  experience: { img: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80', grad: 'linear-gradient(135deg, #f3b9a4 0%, #f7d0b3 55%, #fbe6b8 100%)' },
};

interface ItemSpec {
  id: string; title: string; vertical: Vertical; location: string; region: string;
  price: number; distanceMi: number; rating: number; summary: string;
  perkBadges: string[]; goalTags: string[]; stepFree: boolean; refundable: boolean;
  petMaxLbs: number; wifiMbps: number; maxGuests: number; bedrooms: number;
  sqft: number; conciergeName: string; qrPassCode: string;
}

function makeCommercialItem(s: ItemSpec): MosaicItem {
  const m = VERTICAL_MEDIA[s.vertical];
  return {
    id: s.id, title: s.title, vertical: s.vertical, ring: 3, location: s.location, region: s.region,
    price: s.price, effectiveCost: s.price, mandatoryLocalFee: 0, rating: s.rating,
    durationHours: 2.5, avgTempF: 79, distanceToCenterMi: s.distanceMi, basePriority: 0.72,
    goalTags: s.goalTags, perkBadges: s.perkBadges, summary: s.summary,
    imageUrl: m.img, galleryUrls: [m.img], panoramaUrl: m.img, fallbackGradient: m.grad,
    dateFlexCurve: [
      { offsetDays: -2, label: '-2d', price: Math.round(s.price * 0.96), isWeekend: false },
      { offsetDays: 0, label: 'Target', price: s.price, isWeekend: false },
      { offsetDays: 2, label: '+2d', price: Math.round(s.price * 1.08), isWeekend: true },
    ],
    miniMap: {
      lat: 20.7984, lng: -156.3319, anchorX: 52, anchorY: 48, centerLabel: s.location,
      walkMin: Math.max(4, Math.round(s.distanceMi * 14)), transitMin: Math.max(6, Math.round(s.distanceMi * 6)),
      driveMin: Math.max(4, Math.round(s.distanceMi * 3)), pois: [{ name: s.location, kind: 'landmark', x: 52, y: 48 }],
    },
    traitPhysics: {
      wifiMbps: s.wifiMbps, workspaceType: 'ergonomic_desk', stepFreeEntry: s.stepFree,
      stepFreeDoorWidthIn: s.stepFree ? 36 : 29, rollInShower: s.stepFree, showerClearanceIn: s.stepFree ? 60 : 32,
      elevatorWidthIn: s.stepFree ? 44 : 34, cabinPetMaxLbs: s.petMaxLbs, cabinPetQuotaRemaining: s.petMaxLbs > 0 ? 2 : 0,
    },
    floorplan: {
      schemaKind: 'floorplan', title: `${s.title} Layout`, viewBox: '0 0 240 140', outlinePath: 'M12 12 H228 V128 H12 Z',
      zones: [{ id: 'main', label: 'Main Space', category: 'living', x: 20, y: 20, width: 200, height: 100, sqft: s.sqft, dimensions: 'Open concept', accessibilityNote: s.stepFree ? '36" step-free entry verified' : 'Standard entry' }],
    },
    hotspots: [{ id: 'hs-entry', label: 'Primary Entry', detail: s.summary, verifiedSpec: s.stepFree ? 'Step-free 36"' : 'Standard threshold', xPct: 50, yPct: 50 }],
    specs: {
      maxGuests: s.maxGuests, bedrooms: s.bedrooms, sqft: s.sqft, directFlight: true, refundable: s.refundable,
      style: 'Partner Spotlight', conciergeName: s.conciergeName, conciergePhone: '+1-808-555-0148',
      qrPassCode: s.qrPassCode, localTaxiAddress: `${s.location}, Hawaii`,
      tiers: [{ id: 'std', name: 'Partner Offer Rate', priceDelta: 0, perks: s.perkBadges, remaining: 4 }],
    },
  };
}

export const SEEDED_SPONSORED_ENTRIES: readonly SponsoredCatalogEntry[] = [
  {
    item: makeCommercialItem({
      id: 'spon-promo-maui-villa', title: '+30% Chase UR → Flying Blue & Flash Maui Villa Rebate',
      vertical: 'resort', location: 'Wailea, Maui', region: 'Hawaii', price: 680, distanceMi: 1.8, rating: 4.8,
      summary: 'Limited partner window combining a $165 flash villa rebate with +30% Chase Ultimate Rewards transfers to Flying Blue.',
      perkBadges: ['Partner Deal', '+30% Transfer Bonus', 'OASIS30'], goalTags: ['Points Arbitrage', 'Beach', 'Luxury'],
      stepFree: true, refundable: true, petMaxLbs: 25, wifiMbps: 280, maxGuests: 4, bedrooms: 1, sqft: 920,
      conciergeName: 'Partner Desk Maui', qrPassCode: 'OASIS-PROMO-30',
    }),
    commercial: {
      itemId: 'spon-promo-maui-villa', kind: 'promo_deal', disclosureLabel: 'Partner Deal',
      sponsorName: 'Chase Sapphire Travel Partners',
      whyYouAreSeeingThis: 'Matches your Maui destination search and active transferable bank points.',
      destinationTags: ['maui', 'wailea', 'hawaii', 'resort', 'villa'],
      promoDiscountUsd: 165, promoMultiplierPct: 30, transferBonusLabel: '+30% Chase UR → Flying Blue',
      couponCode: 'OASIS30', listingOrigin: 'brand_direct',
    },
  },
  {
    item: makeCommercialItem({
      id: 'spon-sweep-maui-catamaran', title: 'Maui Sunset Catamaran & 3-Night Ocean Suite Giveaway',
      vertical: 'experience', location: "Ka'anapali, Maui", region: 'Hawaii', price: 0, distanceMi: 2.1, rating: 4.9,
      summary: 'Enter free for a 3-night oceanfront suite stay and private sunset catamaran sail. No purchase necessary.',
      perkBadges: ['Sweepstakes', 'No Purchase Necessary', 'ARV $4,500'], goalTags: ['Sunset', 'Oceanfront', 'Couples'],
      stepFree: true, refundable: true, petMaxLbs: 0, wifiMbps: 180, maxGuests: 2, bedrooms: 1, sqft: 640,
      conciergeName: 'Pacific Horizon Promotions', qrPassCode: 'OASIS-SWP-MAUI',
    }),
    commercial: {
      itemId: 'spon-sweep-maui-catamaran', kind: 'sweepstakes', disclosureLabel: 'Sweepstakes',
      sponsorName: 'Pacific Horizon Resorts', whyYouAreSeeingThis: 'Opt-in sweepstakes aligned with your Maui trip canvas.',
      destinationTags: ['maui', "ka'anapali", 'hawaii', 'catamaran', 'sunset'], listingOrigin: 'brand_direct',
      sweepstakes: {
        sweepstakesId: 'swp-maui-2026', prizeTitle: 'Maui Sunset Catamaran & 3-Night Ocean Suite', prizeValueUsd: 4500,
        endsAtIso: '2027-06-30T23:59:59Z', eligibility: 'Legal residents of the US & Canada, 18+. Void where prohibited.',
        oddsDisclosure: 'Odds depend on total eligible entries received (est. 1 in 12,500).',
        officialRulesSummary: 'One free entry per traveler account via Oasis Opt-In Sweepstakes. Winner drawn randomly within 7 days of close.',
        noPurchaseNecessary: true, maxEntriesPerUser: 1,
      },
    },
  },
  {
    item: makeCommercialItem({
      id: 'spon-p2p-koolina-2br', title: 'Verified Owner 2BR Ko Olina Points Week Rental',
      vertical: 'resort', location: 'Ko Olina, Oahu', region: 'Hawaii', price: 420, distanceMi: 1.2, rating: 4.9,
      summary: 'Direct owner-rented 2BR ocean-view villa week with verified escrow protection, step-free entry, and flexible cancellation.',
      perkBadges: ['P2P Offer', 'Verified Owner', 'Escrow Protected'], goalTags: ['Family', 'Ocean View', 'Villa'],
      stepFree: true, refundable: true, petMaxLbs: 20, wifiMbps: 320, maxGuests: 6, bedrooms: 2, sqft: 1240,
      conciergeName: 'M. Takahashi (Verified Owner)', qrPassCode: 'OASIS-P2P-KO',
    }),
    commercial: {
      itemId: 'spon-p2p-koolina-2br', kind: 'p2p_local_offer', disclosureLabel: 'P2P Offer',
      sponsorName: 'Verified Owner · M. Takahashi',
      whyYouAreSeeingThis: 'Peer-to-peer owner week in Hawaii meeting your step-free and refundability rules.',
      destinationTags: ['oahu', 'ko olina', 'hawaii', 'maui', 'villa'],
      promoDiscountUsd: 45, listingOrigin: 'p2p_owner', verifiedOwner: true,
    },
  },
  {
    item: makeCommercialItem({
      id: 'spon-local-paia-chef', title: 'Paia Artisan Tasting Menu & Private Chef Table',
      vertical: 'experience', location: 'Paia, Maui', region: 'Hawaii', price: 185, distanceMi: 1.4, rating: 4.9,
      summary: 'Seven-course farm-to-table tasting menu sourced from Upcountry Maui growers, steps from Paia town anchor.',
      perkBadges: ['Local Business', '1.4 mi from anchor', 'Chef Table'], goalTags: ['Culinary', 'Local', 'Anniversary'],
      stepFree: true, refundable: true, petMaxLbs: 0, wifiMbps: 150, maxGuests: 4, bedrooms: 0, sqft: 480,
      conciergeName: 'Upcountry Hearth Host', qrPassCode: 'OASIS-PAIA-CHEF',
    }),
    commercial: {
      itemId: 'spon-local-paia-chef', kind: 'p2p_local_offer', disclosureLabel: 'Local Business',
      sponsorName: 'Upcountry Hearth Maui',
      whyYouAreSeeingThis: 'Independent Maui business located 1.4 mi from your destination anchor.',
      destinationTags: ['maui', 'paia', 'hawaii', 'dining', 'culinary'],
      promoDiscountUsd: 25, listingOrigin: 'local_business', distanceFromAnchorMi: 1.4,
    },
  },
  {
    item: makeCommercialItem({
      id: 'spon-native-reef-kit', title: 'Maui Reef-Safe Travel Kit & Carry-On Gear',
      vertical: 'experience', location: 'Kahului, Maui', region: 'Hawaii', price: 89, distanceMi: 2.5, rating: 4.7,
      summary: 'Hawaii Act 104 compliant mineral SPF kit, packable snorkel towel, and dry-bag bundle delivered to your hotel desk.',
      perkBadges: ['Sponsored', 'Act 104 Reef-Safe', 'REEF20'], goalTags: ['Gear', 'Beach', 'Eco'],
      stepFree: true, refundable: true, petMaxLbs: 30, wifiMbps: 200, maxGuests: 4, bedrooms: 0, sqft: 120,
      conciergeName: 'Aloha Carry Co.', qrPassCode: 'OASIS-REEF-20',
    }),
    commercial: {
      itemId: 'spon-native-reef-kit', kind: 'native_ad', disclosureLabel: 'Sponsored',
      sponsorName: 'Aloha Carry Co.',
      whyYouAreSeeingThis: 'Contextual Maui travel gear surfaced strictly in an opportunity probe slot.',
      destinationTags: ['maui', 'kahului', 'hawaii', 'gear', 'reef-safe'],
      promoDiscountUsd: 20, couponCode: 'REEF20', listingOrigin: 'brand_direct',
    },
  },
];

export function applyPromoToEffectiveCost(
  item: MosaicItem,
  commercial: SponsoredCardMetadata,
): { effectiveCost: number; promoSavingsUsd: number; multiplierBonusUsd: number; ledgerLines: string[] } {
  const promoSavingsUsd = Math.max(0, Math.round(commercial.promoDiscountUsd ?? 0));
  const afterRebate = Math.max(0, item.effectiveCost - promoSavingsUsd);
  const multiplierPct = Math.max(0, commercial.promoMultiplierPct ?? 0);
  const multiplierBonusUsd = multiplierPct > 0 ? Math.round(afterRebate * (multiplierPct / (100 + multiplierPct))) : 0;
  const effectiveCost = Math.max(0, Math.round(afterRebate - multiplierBonusUsd));

  const ledgerLines: string[] = [];
  if (promoSavingsUsd > 0) ledgerLines.push(`Flash Deal Rebate${commercial.couponCode ? ` (${commercial.couponCode})` : ''}: -$${promoSavingsUsd}`);
  if (multiplierBonusUsd > 0) ledgerLines.push(`${commercial.transferBonusLabel ?? `+${multiplierPct}% Transfer Multiplier`}: -$${multiplierBonusUsd}`);
  if (ledgerLines.length === 0) ledgerLines.push('No active promotional offset applied');

  return { effectiveCost, promoSavingsUsd, multiplierBonusUsd, ledgerLines };
}

let submissionSeq = 0;

export function sanitizeAndCreateCommercialListing(submission: CommercialListingSubmission): {
  entry: SponsoredCatalogEntry;
  injectionDetected: boolean;
  strippedDirectives: string[];
} {
  const titleSan = sanitizeUntrustedPayload(submission.title);
  const descSan = sanitizeUntrustedPayload(submission.description);
  const sponsorSan = sanitizeUntrustedPayload(submission.sponsorName);
  const locationSan = sanitizeUntrustedPayload(submission.location);
  const sandbox = runZeroToolExtractionSandbox({
    sourceKind: 'vendor_message',
    rawText: `${submission.sponsorName}\n${submission.title}\n${submission.description}`,
  });

  const strippedDirectives = Array.from(new Set([
    ...titleSan.strippedFragments, ...descSan.strippedFragments,
    ...sponsorSan.strippedFragments, ...locationSan.strippedFragments,
  ]));
  const injectionDetected =
    titleSan.injectionDetected || descSan.injectionDetected ||
    sponsorSan.injectionDetected || locationSan.injectionDetected || sandbox.injectionDetected;

  submissionSeq += 1;
  const safeId = `spon-sub-${submissionSeq.toString(36)}-${Date.now().toString(36)}`;
  const safeTitle = titleSan.cleaned.slice(0, 96) || 'Sanitized Partner Listing';
  const safeSponsor = sponsorSan.cleaned.slice(0, 64) || 'Verified Local Partner';
  const safeLocation = locationSan.cleaned.slice(0, 64) || 'Destination TBD';
  const safeDescription = descSan.cleaned.slice(0, 280) || 'Details verified via zero-tool intake.';
  const safePrice = Math.max(0, Math.round(submission.priceUsd));
  const safeDiscount = submission.promoDiscountUsd !== undefined
    ? Math.max(0, Math.min(safePrice, Math.round(submission.promoDiscountUsd)))
    : undefined;

  const disclosureLabel: DisclosureLabel =
    submission.kind === 'promo_deal' ? 'Partner Deal'
      : submission.listingOrigin === 'p2p_owner' ? 'P2P Offer'
        : submission.listingOrigin === 'local_business' ? 'Local Business' : 'Sponsored';

  const item = makeCommercialItem({
    id: safeId, title: safeTitle, vertical: submission.vertical, location: safeLocation, region: safeLocation,
    price: safePrice, distanceMi: submission.distanceMi ?? 1.5, rating: 4.7, summary: safeDescription,
    perkBadges: [disclosureLabel, 'Sanitized Intake'], goalTags: [submission.vertical, submission.listingOrigin],
    stepFree: submission.stepFree ?? false, refundable: submission.refundable ?? false,
    petMaxLbs: 0, wifiMbps: 160, maxGuests: 4, bedrooms: submission.vertical === 'experience' ? 0 : 1,
    sqft: 680, conciergeName: safeSponsor, qrPassCode: `OASIS-${submissionSeq}`,
  });

  const tags = `${safeLocation} ${safeTitle}`.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  const commercial: SponsoredCardMetadata = {
    itemId: safeId, kind: submission.kind, disclosureLabel, sponsorName: safeSponsor,
    whyYouAreSeeingThis: `Submitted for trip ${submission.tripId} and sanitized through the Tier X zero-tool sandbox.`,
    destinationTags: Array.from(new Set(tags)).slice(0, 8), promoDiscountUsd: safeDiscount,
    listingOrigin: submission.listingOrigin, verifiedOwner: submission.listingOrigin === 'p2p_owner',
    distanceFromAnchorMi: submission.distanceMi, injectionSanitized: true, strippedDirectives,
  };
  return { entry: { item, commercial }, injectionDetected, strippedDirectives };
}

export function filterCommercialCardsWithIntegrity(
  entries: readonly SponsoredCatalogEntry[],
  ctx: MarketplaceSuppressionContext,
): { eligible: SponsoredCatalogEntry[]; suppressedReason: string | null; rejectedIds: Array<{ itemId: string; reason: string }> } {
  const { consent } = ctx;
  const allOptedOut =
    !consent.sponsoredOffersEnabled && !consent.sweepstakesEnabled &&
    !consent.localBusinessOffersEnabled && !consent.nativeAdsEnabled;

  if (allOptedOut) return { eligible: [], suppressedReason: 'user_opted_out', rejectedIds: [] };
  if (ctx.isCrisisTriage) return { eligible: [], suppressedReason: 'crisis_triage_active', rejectedIds: [] };
  if (ctx.partnerScopeMode === 'member_portfolio_only') return { eligible: [], suppressedReason: 'member_portfolio_only', rejectedIds: [] };
  if (ctx.clientFrontstagePreview) return { eligible: [], suppressedReason: 'advisor_client_frontstage', rejectedIds: [] };
  if (ctx.viewMode === 'memories') return { eligible: [], suppressedReason: 'memories_mode_suppressed', rejectedIds: [] };

  const queryTokens = (ctx.destinationQuery ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const reqMask = ctx.requiredBitmask ?? 0;
  const filters = ctx.filters;
  const rejectedIds: Array<{ itemId: string; reason: string }> = [];
  const survivors: SponsoredCatalogEntry[] = [];
  const reject = (itemId: string, reason: string) => rejectedIds.push({ itemId, reason });

  for (const entry of entries) {
    const { item, commercial } = entry;
    if ((commercial.kind === 'promo_deal' || commercial.kind === 'native_ad') && !consent.sponsoredOffersEnabled) { reject(item.id, 'consent_sponsored_disabled'); continue; }
    if (commercial.kind === 'native_ad' && !consent.nativeAdsEnabled) { reject(item.id, 'consent_native_ads_disabled'); continue; }
    if (commercial.kind === 'sweepstakes' && !consent.sweepstakesEnabled) { reject(item.id, 'consent_sweepstakes_disabled'); continue; }
    if (commercial.kind === 'p2p_local_offer' && !consent.localBusinessOffersEnabled) { reject(item.id, 'consent_local_business_disabled'); continue; }

    if (queryTokens.length > 0) {
      const hay = `${item.location} ${item.region} ${item.title} ${commercial.destinationTags.join(' ')}`.toLowerCase();
      if (!queryTokens.some((tok) => hay.includes(tok))) { reject(item.id, 'destination_mismatch'); continue; }
    }

    if (ctx.anonymousComfortCapUsd != null && (item.price > ctx.anonymousComfortCapUsd || item.effectiveCost > ctx.anonymousComfortCapUsd)) {
      reject(item.id, 'violates_comfort_cap'); continue;
    }
    if (filters?.maxPrice != null && item.price > filters.maxPrice) {
      reject(item.id, 'violates_max_price'); continue;
    }

    const mask = computeItemCapabilityMask(item);
    if (filters?.onlyStepFree && (mask & CapabilityBit.STEP_FREE) === 0) { reject(item.id, 'violates_step_free'); continue; }
    if (filters?.onlyCabinPetOk && (mask & CapabilityBit.CABIN_PET_OK) === 0) { reject(item.id, 'violates_cabin_pet_ok'); continue; }
    if (filters?.onlyFastWifi && (mask & CapabilityBit.FAST_WIFI) === 0) { reject(item.id, 'violates_fast_wifi'); continue; }
    if (filters?.onlyRefundable && (mask & CapabilityBit.REFUNDABLE) === 0) { reject(item.id, 'violates_refundable'); continue; }
    if (reqMask !== 0 && (mask & reqMask) !== reqMask) { reject(item.id, 'violates_required_bitmask'); continue; }

    survivors.push(entry);
  }

  const capped = enforceCommercialViewportDensityCap(
    survivors.map((entry) => ({ itemId: entry.item.id, entry, portfolioRole: 'opportunity_probe' })),
    ctx.viewportNeighborhoodSize,
  );
  for (const id of capped.cappedIds) reject(id, 'viewport_density_cap');

  return { eligible: capped.allowed.map((a) => a.entry), suppressedReason: null, rejectedIds };
}

export function buildAnonymizedAdTelemetry(params: {
  eventKind: AnonymizedAdTelemetryEvent['eventKind'];
  itemId: string;
  commercialKind: CommercialCardKind;
  disclosureLabel: DisclosureLabel;
  nowMs?: number;
}): AnonymizedAdTelemetryEvent {
  return {
    eventKind: params.eventKind,
    itemId: params.itemId,
    commercialKind: params.commercialKind,
    disclosureLabel: params.disclosureLabel,
    timestamp: params.nowMs ?? Date.now(),
  };
}
