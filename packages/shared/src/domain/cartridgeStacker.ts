import type { AttributionChip, MosaicItem } from '../types';
import type { LoyaltyWalletProfile } from './domainTypes';
import { getPartnerCartridge, type PartnerCartridgeTierRule, type PartnerCartridgeV2 } from './partnerCartridgeRegistry';

export interface ActiveCartridgeSelection {
  overlayId: string;
  tierId: string;
  enabled?: boolean;
}

export type ExclusivePerkSlot =
  | 'breakfast_for_two'
  | 'property_experience_credit'
  | 'late_checkout'
  | 'room_upgrade'
  | 'resort_fee_waiver'
  | 'annual_statement_credit'
  | 'member_rate_discount';

export interface PerkCandidate {
  slot: ExclusivePerkSlot;
  sourceId: string;
  sourceLabel: string;
  valueUsd: number;
  exclusive: boolean;
  note: string;
}

export interface StackedCartridgeBreakdown {
  activeOverlayIds: string[];
  appliedPerks: PerkCandidate[];
  supersededPerks: Array<PerkCandidate & { supersededBy: string }>;
  totalCardAndStatementCreditsUsd: number;
  totalNonDoubleCountedPerksUsd: number;
  totalMemberDiscountUsd: number;
  totalStackedSavingsUsd: number;
  attributionChips: AttributionChip[];
  notes: string[];
}

const EXCLUSIVE_SLOTS: ReadonlySet<ExclusivePerkSlot> = new Set([
  'breakfast_for_two', 'property_experience_credit', 'late_checkout', 'room_upgrade', 'resort_fee_waiver',
]);

const round2 = (n: number): number => Math.round(n * 100) / 100;
const isLodgingItem = (item: MosaicItem): boolean => item.vertical === 'hotel' || item.vertical === 'resort';
const isBonvoyProperty = (item: MosaicItem): boolean =>
  Boolean(item.bonvoyBridge || item.aboundVilla || item.ring === 2) ||
  /marriott|bonvoy|ritz|westin|sheraton|st\.?\s*regis|w hotel|jw/i.test(item.title);
const isHiltonProperty = (item: MosaicItem): boolean =>
  /hilton|hgv|waldorf|conrad|curio|canopy|tapestry|doubletree|embassy/i.test(item.title);
const isHyattProperty = (item: MosaicItem): boolean =>
  /hyatt|andaz|alila|park hyatt|thompson/i.test(item.title);

function addPerk(
  list: PerkCandidate[], slot: ExclusivePerkSlot, sourceId: string, sourceLabel: string, valueUsd: number, note: string,
): void {
  if (valueUsd > 0) list.push({ slot, sourceId, sourceLabel, valueUsd: round2(valueUsd), exclusive: EXCLUSIVE_SLOTS.has(slot), note });
}

function addLinkedHotelPerks(
  list: PerkCandidate[], prefix: string, label: string, linkedTier: string, item: MosaicItem, nights: number,
): void {
  if (/gold/i.test(linkedTier) && /honors/i.test(linkedTier)) {
    const bfst = 40 * Math.min(nights, 7);
    addPerk(list, 'breakfast_for_two', `${prefix}:breakfast`, `${label} (${linkedTier})`, bfst, `${label} ${linkedTier}: -$${bfst} daily F&B breakfast credit`);
  } else if (/diamond/i.test(linkedTier)) {
    const bfst = 50 * Math.min(nights, 7);
    addPerk(list, 'breakfast_for_two', `${prefix}:breakfast`, `${label} (${linkedTier})`, bfst, `${label} ${linkedTier}: -$${bfst} Diamond breakfast & lounge`);
    addPerk(list, 'late_checkout', `${prefix}:late_checkout`, `${label} (${linkedTier})`, 45, `${label} ${linkedTier}: -$45 late checkout value`);
    addPerk(list, 'room_upgrade', `${prefix}:upgrade`, `${label} (${linkedTier})`, 65, `${label} ${linkedTier}: -$65 Diamond suite upgrade value`);
  } else if (/platinum|titanium|ambassador/i.test(linkedTier)) {
    const bfst = (item.bonvoyBridge?.eliteBreakfastIncluded === false ? 30 : 55) * Math.min(nights, 7);
    addPerk(list, 'breakfast_for_two', `${prefix}:breakfast`, `${label} (${linkedTier})`, bfst, `${label} ${linkedTier}: -$${bfst} daily breakfast & lounge`);
    addPerk(list, 'late_checkout', `${prefix}:late_checkout`, `${label} (${linkedTier})`, 50, `${label} ${linkedTier}: -$50 4 PM checkout (resort-dependent)`);
    addPerk(list, 'room_upgrade', `${prefix}:upgrade`, `${label} (${linkedTier})`, 65, `${label} ${linkedTier}: -$65 space-available suite upgrade value`);
  } else if (/gold/i.test(linkedTier)) {
    addPerk(list, 'late_checkout', `${prefix}:late_checkout`, `${label} (${linkedTier})`, 40, `${label}: -$40 late checkout (subject to availability)`);
  }
}

function addCreditOnce(
  list: PerkCandidate[], seen: Set<string>, key: string, sourceId: string, label: string, amt: number, note: string,
): void {
  if (amt > 0 && !seen.has(key)) {
    seen.add(key);
    addPerk(list, 'annual_statement_credit', sourceId, label, amt, note);
  }
}

function collectCartridgeCandidates(
  cartridge: PartnerCartridgeV2, tier: PartnerCartridgeTierRule, item: MosaicItem,
  wallet: LoyaltyWalletProfile, nights: number, list: PerkCandidate[], creditSeen: Set<string>,
): void {
  if (!isLodgingItem(item)) return;
  const retailPrice = Math.max(0, item.price);
  const id = cartridge.overlayId;
  const discPct = tier.ownerCashRentalDiscountPercent.min;

  if (id === 'partner:mvc_abound') {
    if (isBonvoyProperty(item)) addLinkedHotelPerks(list, `cartridge:${id}`, 'MVC Abound', tier.linkedHotelTier, item, nights);
    if ((item.ring === 1 || item.ring === 2 || item.aboundVilla || item.bonvoyBridge) && discPct > 0 && retailPrice > 0) {
      const disc = round2(retailPrice * (discPct / 100));
      addPerk(list, 'member_rate_discount', `cartridge:${id}:owner_cash_discount`, `MVC Abound ${tier.tierId} Owner Discount`, disc, `MVC Abound ${tier.tierId}: -$${disc} (${discPct}% owner cash rental discount)`);
    }
    return;
  }

  if (id === 'partner:hgv_max') {
    addLinkedHotelPerks(list, `cartridge:${id}`, 'HGV Max', tier.linkedHotelTier, item, nights);
    if ((item.ring === 1 || item.ring === 2 || isHiltonProperty(item)) && discPct > 0 && retailPrice > 0) {
      const disc = round2(retailPrice * (discPct / 100));
      addPerk(list, 'member_rate_discount', `cartridge:${id}:open_season_discount`, `HGV Max ${tier.tierId} Open Season`, disc, `HGV Max ${tier.tierId}: -$${disc} (${discPct}% cash rental discount)`);
    }
    return;
  }

  if (id === 'partner:amex_fhr_chase_edit') {
    const hasFhr = tier.tierId === 'Amex_FHR' || tier.tierId === 'Dual_FHR_Edit';
    const hasEdit = tier.tierId === 'Chase_The_Edit' || tier.tierId === 'Dual_FHR_Edit';
    const qualifiesThc = tier.tierId !== 'Amex_THC' || nights >= 2;
    const label = hasFhr ? 'Amex FHR' : hasEdit ? 'Chase The Edit' : 'Amex THC';
    if (qualifiesThc) addPerk(list, 'property_experience_credit', `cartridge:${id}:${tier.tierId}:credit`, label, 100, `${tier.tierId}: -$100 property experience credit`);
    if (hasFhr || hasEdit) {
      const bfst = 45 * Math.min(nights, 5);
      addPerk(list, 'breakfast_for_two', `cartridge:${id}:${tier.tierId}:breakfast`, label, bfst, `${tier.tierId}: -$${bfst} daily breakfast for 2`);
      addPerk(list, 'room_upgrade', `cartridge:${id}:${tier.tierId}:upgrade`, label, 75, `${tier.tierId}: -$75 room upgrade value (when available)`);
    }
    if (hasFhr) addPerk(list, 'late_checkout', `cartridge:${id}:fhr:late_checkout`, 'Amex FHR (Guaranteed 4 PM)', 60, 'Amex FHR: -$60 guaranteed 4 PM late checkout');
    if ((hasFhr || (tier.tierId === 'Amex_THC' && nights >= 2)) && retailPrice >= 250) {
      const amt = wallet.hasAmexPlatinum ? Math.min(Math.max(0, wallet.amexFhrCreditRemainingUsd), 200) : 200;
      addCreditOnce(list, creditSeen, 'amex_fhr_annual', `cartridge:${id}:amex_annual_credit`, 'Amex Prepaid Hotel Credit', amt, `Amex Platinum FHR: -$${round2(amt)} prepaid hotel credit`);
    }
    if (hasEdit) {
      const amt = wallet.hasChaseSapphireReserve ? Math.min(Math.max(0, wallet.csrTravelCreditRemainingUsd), 300) : 250;
      addCreditOnce(list, creditSeen, 'csr_travel_annual', `cartridge:${id}:edit_annual_credit`, 'Chase Travel / Edit Credit', amt, `Chase The Edit: -$${round2(amt)} annual hotel/travel statement credit`);
    }
    return;
  }

  if (id === 'partner:virtuoso_stars') {
    const isBellini = tier.tierId === 'Belmond_Bellini';
    const isFspp = tier.tierId === 'Four_Seasons_Preferred';
    const expCredit = isBellini ? 200 : 100;
    const bfst = (isBellini || isFspp ? 55 : 45) * Math.min(nights, 7);
    const upgradeVal = isFspp ? 110 : isBellini ? 95 : 80;
    const label = tier.tierId.replace(/_/g, ' ');
    addPerk(list, 'property_experience_credit', `cartridge:${id}:${tier.tierId}:credit`, label, expCredit, `${tier.tierId}: -$${expCredit} preferred partner credit${isBellini ? ' (eligible for Bellini stay voucher)' : ''}`);
    addPerk(list, 'breakfast_for_two', `cartridge:${id}:${tier.tierId}:breakfast`, label, bfst, `${tier.tierId}: -$${bfst} complimentary daily breakfast`);
    addPerk(list, 'room_upgrade', `cartridge:${id}:${tier.tierId}:upgrade`, label, upgradeVal, `${tier.tierId}: -$${upgradeVal} VIP upgrade priority`);
    addPerk(list, 'late_checkout', `cartridge:${id}:${tier.tierId}:late_checkout`, label, 50, `${tier.tierId}: -$50 preferred late checkout`);
    return;
  }

  addLinkedHotelPerks(list, `cartridge:${id}`, cartridge.brandName, tier.linkedHotelTier, item, nights);
  if (discPct > 0 && retailPrice > 0) {
    const disc = round2(retailPrice * (discPct / 100));
    addPerk(list, 'member_rate_discount', `cartridge:${id}:member_discount`, `${cartridge.brandName} Member Discount`, disc, `${cartridge.brandName} ${tier.tierId}: -$${disc} (${discPct}% member rate discount)`);
  }
}

/** Stacks multiple Partner Cartridges + wallet elite perks with strict exclusive-slot deduplication. */
export function stackPartnerCartridges(params: {
  item: MosaicItem;
  wallet: LoyaltyWalletProfile;
  activeCartridges: readonly ActiveCartridgeSelection[];
  nights?: number;
  customCartridges?: readonly PartnerCartridgeV2[];
}): StackedCartridgeBreakdown {
  const { item, wallet, activeCartridges, customCartridges } = params;
  const nights = Math.max(1, params.nights ?? (item.vertical === 'experience' ? 1 : 5));
  const retailPrice = Math.max(0, item.price);
  const mandatoryLocalFee = Math.max(0, item.mandatoryLocalFee);
  const isLodging = isLodgingItem(item);

  const candidates: PerkCandidate[] = [];
  const activeOverlayIds: string[] = [];
  const creditSeen = new Set<string>();

  for (const sel of activeCartridges) {
    if (sel.enabled === false) continue;
    const cartridge = customCartridges?.find((c) => c.overlayId === sel.overlayId) ?? getPartnerCartridge(sel.overlayId);
    if (!cartridge) continue;
    if (!activeOverlayIds.includes(cartridge.overlayId)) activeOverlayIds.push(cartridge.overlayId);
    const tier = cartridge.tiers.find((t) => t.tierId === sel.tierId) ?? cartridge.tiers[0];
    collectCartridgeCandidates(cartridge, tier, item, wallet, nights, candidates, creditSeen);
  }

  if (wallet.hasChaseSapphireReserve && wallet.csrTravelCreditRemainingUsd > 0) {
    const csr = Math.min(wallet.csrTravelCreditRemainingUsd, 300);
    addCreditOnce(candidates, creditSeen, 'csr_travel_annual', 'wallet:csr', 'Chase Sapphire Reserve', csr, `Chase Sapphire Reserve: -$${round2(csr)} travel statement credit`);
  }
  if (wallet.hasAmexPlatinum && isLodging && retailPrice >= 250 && wallet.amexFhrCreditRemainingUsd > 0) {
    const fhr = Math.min(wallet.amexFhrCreditRemainingUsd, 200);
    addCreditOnce(candidates, creditSeen, 'amex_fhr_annual', 'wallet:amex_fhr', 'Amex Platinum FHR', fhr, `Amex Platinum FHR: -$${round2(fhr)} prepaid hotel credit`);
  }
  if (isLodging && isBonvoyProperty(item) && wallet.marriottBonvoyTier !== 'None') {
    addLinkedHotelPerks(candidates, 'wallet:bonvoy', 'Marriott Bonvoy', `Bonvoy_${wallet.marriottBonvoyTier}`, item, nights);
  }
  if (isLodging && wallet.hyattTier === 'Globalist' && mandatoryLocalFee > 0 && (isHyattProperty(item) || item.ring === 3)) {
    addPerk(candidates, 'resort_fee_waiver', 'wallet:hyatt_globalist', 'World of Hyatt Globalist', mandatoryLocalFee, `World of Hyatt Globalist: -$${round2(mandatoryLocalFee)} resort fee waived`);
  }

  const appliedPerks: PerkCandidate[] = [];
  const supersededPerks: Array<PerkCandidate & { supersededBy: string }> = [];
  const bySlot = new Map<ExclusivePerkSlot, PerkCandidate[]>();
  for (const c of candidates) {
    const group = bySlot.get(c.slot) ?? [];
    group.push(c);
    bySlot.set(c.slot, group);
  }

  for (const [slot, group] of bySlot.entries()) {
    if (!EXCLUSIVE_SLOTS.has(slot)) { appliedPerks.push(...group); continue; }
    const winner = group.reduce((best, cur) => (cur.valueUsd > best.valueUsd ? cur : best));
    appliedPerks.push(winner);
    for (const cand of group) {
      if (cand.sourceId !== winner.sourceId) supersededPerks.push({ ...cand, supersededBy: winner.sourceId });
    }
  }

  const rawCredits = appliedPerks.filter((p) => p.slot === 'annual_statement_credit').reduce((s, p) => s + p.valueUsd, 0);
  const totalCardAndStatementCreditsUsd = round2(Math.min(retailPrice, rawCredits));
  const totalNonDoubleCountedPerksUsd = round2(appliedPerks.filter((p) => EXCLUSIVE_SLOTS.has(p.slot)).reduce((s, p) => s + p.valueUsd, 0));
  const totalMemberDiscountUsd = round2(appliedPerks.filter((p) => p.slot === 'member_rate_discount').reduce((s, p) => s + p.valueUsd, 0));
  const totalStackedSavingsUsd = round2(totalCardAndStatementCreditsUsd + totalNonDoubleCountedPerksUsd + totalMemberDiscountUsd);

  const denom = Math.max(1, totalStackedSavingsUsd);
  const attributionChips: AttributionChip[] = [];
  if (totalCardAndStatementCreditsUsd > 0) attributionChips.push({ key: 'stack:credits', label: `Credits -$${totalCardAndStatementCreditsUsd}`, dimension: 'effectiveCost', weightShare: round2(totalCardAndStatementCreditsUsd / denom) });
  if (totalNonDoubleCountedPerksUsd > 0) attributionChips.push({ key: 'stack:perks', label: `Perks -$${totalNonDoubleCountedPerksUsd}`, dimension: 'perkValue', weightShare: round2(totalNonDoubleCountedPerksUsd / denom) });
  if (totalMemberDiscountUsd > 0) attributionChips.push({ key: 'stack:member_discount', label: `Member -$${totalMemberDiscountUsd}`, dimension: 'pointEfficiency', weightShare: round2(totalMemberDiscountUsd / denom) });

  const notes = appliedPerks.map((p) => p.note);
  if (supersededPerks.length > 0) notes.push(`Deduplicated ${supersededPerks.length} overlapping exclusive perk(s) to prevent double-counting.`);

  return {
    activeOverlayIds, appliedPerks, supersededPerks,
    totalCardAndStatementCreditsUsd, totalNonDoubleCountedPerksUsd, totalMemberDiscountUsd, totalStackedSavingsUsd,
    attributionChips, notes,
  };
}
