import type { MosaicItem } from '../types/entities';
import type {
  VaultCardItem,
  VaultEffectiveCostAdjustment,
  VaultGiftCardItem,
  VaultItem,
  VaultLoyaltyItem,
} from './vaultTypes';

const BRAND_GROUPS: Record<string, readonly string[]> = {
  marriott: [
    'marriott',
    'bonvoy',
    'mvc',
    'westin',
    'sheraton',
    'ritz-carlton',
    'ritz',
    'st. regis',
    'jw marriott',
    'w hotel',
  ],
  hyatt: ['hyatt', 'world of hyatt', 'andaz', 'park hyatt', 'alila', 'thompson'],
  hilton: ['hilton', 'waldorf', 'conrad', 'curio', 'honors'],
  airbnb: ['airbnb', 'airbnb_cabin'],
  delta: ['delta', 'skymiles'],
  united: ['united', 'mileageplus'],
  american: ['american', 'aadvantage'],
  uber: ['uber'],
};

const DEFAULT_POINT_VALUE_USD: Array<{ match: string; value: number }> = [
  { match: 'hyatt', value: 0.018 },
  { match: 'delta', value: 0.013 },
  { match: 'united', value: 0.013 },
  { match: 'american', value: 0.013 },
  { match: 'marriott', value: 0.0085 },
  { match: 'bonvoy', value: 0.0085 },
  { match: 'hilton', value: 0.005 },
];

function roundUsd(val: number): number {
  return Math.round(Math.max(0, val) * 100) / 100;
}

function buildItemHaystack(item: MosaicItem): string {
  return [
    item.title,
    item.location,
    item.region,
    item.vertical,
    item.summary,
    item.aboundVilla?.homeResortBrand ?? '',
    item.aboundVilla?.nearbyBonvoyHotelName ?? '',
    item.bonvoyBridge?.brand ?? '',
    ...item.perkBadges,
    ...item.goalTags,
  ]
    .join(' ')
    .toLowerCase();
}

function matchesMerchantOrProgram(name: string, item: MosaicItem, haystack: string): boolean {
  const lower = name.toLowerCase();
  for (const [brand, aliases] of Object.entries(BRAND_GROUPS)) {
    if (aliases.some((a) => lower.includes(a))) {
      if (brand === 'marriott' && (item.bonvoyBridge || item.aboundVilla)) return true;
      if (brand === 'airbnb' && item.vertical === 'airbnb_cabin') return true;
      if (aliases.some((a) => haystack.includes(a))) return true;
    }
  }
  const tokens = lower.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
  if (tokens.some((t) => haystack.includes(t))) return true;
  if (
    (lower.includes('resort') || lower.includes('hotel')) &&
    (item.vertical === 'resort' || item.vertical === 'hotel')
  ) {
    return true;
  }
  if (lower.includes('dining') && (item.vertical === 'experience' || haystack.includes('dining'))) {
    return true;
  }
  return false;
}

function resolvePointValue(programName: string, override?: number): number {
  if (typeof override === 'number' && override > 0) return override;
  const lower = programName.toLowerCase();
  for (const entry of DEFAULT_POINT_VALUE_USD) {
    if (lower.includes(entry.match)) return entry.value;
  }
  return 0.01;
}

function matchesCreditLabel(label: string, item: MosaicItem, haystack: string): boolean {
  const lower = label.toLowerCase();
  if (lower.includes('travel') || lower.includes('statement')) return true;
  if (
    (lower.includes('hotel') || lower.includes('resort')) &&
    (item.vertical === 'hotel' || item.vertical === 'resort')
  ) {
    return true;
  }
  if ((lower.includes('flight') || lower.includes('airline')) && item.vertical === 'private_jet') {
    return true;
  }
  if (lower.includes('cruise') && item.vertical === 'cruise') return true;
  if (lower.includes('dining') && (item.vertical === 'experience' || haystack.includes('dining'))) {
    return true;
  }
  return matchesMerchantOrProgram(label, item, haystack);
}

function bestCardMultiplierForItem(card: VaultCardItem, item: MosaicItem, haystack: string): number {
  let best = 1;
  for (const rule of card.rewardMultipliers) {
    const cat = rule.category.toLowerCase();
    const isMatch =
      cat === 'all' ||
      cat === 'general' ||
      cat === 'travel' ||
      cat === item.vertical ||
      ((cat === 'hotel' || cat === 'hotels' || cat === 'resort') &&
        (item.vertical === 'hotel' || item.vertical === 'resort')) ||
      ((cat === 'flight' || cat === 'flights' || cat === 'airlines') &&
        item.vertical === 'private_jet') ||
      (cat === 'dining' && (item.vertical === 'experience' || haystack.includes('dining'))) ||
      matchesMerchantOrProgram(cat, item, haystack);
    if (isMatch && rule.multiplier > best) {
      best = rule.multiplier;
    }
  }
  return best;
}

export function computeVaultEffectiveCostAdjustment(
  items: readonly VaultItem[],
  item: MosaicItem,
): VaultEffectiveCostAdjustment {
  const haystack = buildItemHaystack(item);
  const basePrice = Math.max(0, item.price);
  let remaining = basePrice;
  let giftCardOffsetUsd = 0;
  let loyaltyOffsetUsd = 0;
  let cardCreditOffsetUsd = 0;
  const notes: string[] = [];

  for (const v of items) {
    if (v.category !== 'gift_card' || remaining <= 0) continue;
    const gc = v as VaultGiftCardItem;
    if (gc.remainingBalanceUsd <= 0) continue;
    if (gc.expiresAt && Date.parse(gc.expiresAt) < Date.now()) continue;
    if (!matchesMerchantOrProgram(gc.merchant, item, haystack)) continue;
    const applied = roundUsd(Math.min(remaining, gc.remainingBalanceUsd));
    if (applied > 0) {
      giftCardOffsetUsd = roundUsd(giftCardOffsetUsd + applied);
      remaining = roundUsd(remaining - applied);
      notes.push(`Gift card (${gc.merchant}): -$${applied}`);
    }
  }

  for (const v of items) {
    if (v.category !== 'loyalty' || remaining <= 0) continue;
    const loy = v as VaultLoyaltyItem;
    if (!matchesMerchantOrProgram(loy.programName, item, haystack)) continue;
    const isStay =
      item.vertical === 'hotel' || item.vertical === 'resort' || item.vertical === 'airbnb_cabin';
    const fnaValue = isStay && loy.freeNightAwards > 0 ? Math.min(remaining, 350) : 0;
    const ptsValue = loy.pointsBalance * resolvePointValue(loy.programName, loy.pointValueUsd);
    const applied = roundUsd(Math.min(remaining, fnaValue + ptsValue));
    if (applied > 0) {
      loyaltyOffsetUsd = roundUsd(loyaltyOffsetUsd + applied);
      remaining = roundUsd(remaining - applied);
      notes.push(`${loy.programName} (${loy.eliteTier}): -$${applied}`);
    }
  }

  let bestMultiplier = 0;
  let bestCardName = '';
  for (const v of items) {
    if (v.category !== 'card') continue;
    const card = v as VaultCardItem;
    for (const credit of card.annualCredits) {
      if (remaining <= 0 || credit.remainingUsd <= 0) continue;
      if (!matchesCreditLabel(credit.label, item, haystack)) continue;
      const applied = roundUsd(Math.min(remaining, credit.remainingUsd));
      if (applied > 0) {
        cardCreditOffsetUsd = roundUsd(cardCreditOffsetUsd + applied);
        remaining = roundUsd(remaining - applied);
        notes.push(`${card.nickname} (${credit.label}): -$${applied}`);
      }
    }
    const mult = bestCardMultiplierForItem(card, item, haystack);
    if (mult > bestMultiplier) {
      bestMultiplier = mult;
      bestCardName = card.nickname;
    }
  }

  const totalVaultOffsetUsd = roundUsd(
    Math.min(basePrice, giftCardOffsetUsd + loyaltyOffsetUsd + cardCreditOffsetUsd),
  );
  const netCashOutlay = roundUsd(Math.max(0, basePrice - totalVaultOffsetUsd));
  const rewardPointsEarned = bestMultiplier > 0 ? Math.round(netCashOutlay * bestMultiplier) : 0;
  if (rewardPointsEarned > 0 && bestCardName) {
    notes.push(`${bestCardName}: +${rewardPointsEarned} pts (${bestMultiplier}x on $${netCashOutlay})`);
  }

  return {
    giftCardOffsetUsd,
    loyaltyOffsetUsd,
    cardCreditOffsetUsd,
    totalVaultOffsetUsd,
    rewardPointsEarned,
    notes,
  };
}
