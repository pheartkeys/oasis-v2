import type { AboundTierId, MosaicItem, TripDnaV2, TripSegment, UserArchetypeId } from '../types';
import type { FifoBucketKey, LoyaltyWalletProfile } from './domainTypes';
import { getMvcTierRule, inferMvcTierFromPoints, MVC_ABOUND_CARTRIDGE } from './mvcCartridge';

export interface ArchetypeQuickChip { id: string; label: string; promptOrAction: string; }
export interface ArchetypeChromeFlags {
  suppressMultiplayer: boolean; suppressCommissions: boolean;
  highlightFifoBar: boolean; showBackstageSwitch: boolean; expressDefault: boolean;
}
export interface ArchetypeExperienceConfig {
  archetype: UserArchetypeId; consoleTitle: string; consoleSubtitle: string;
  quickChips: ArchetypeQuickChip[]; chrome: ArchetypeChromeFlags;
}

const chip = (id: string, label: string, promptOrAction: string): ArchetypeQuickChip => ({ id, label, promptOrAction });
const round2 = (n: number): number => Math.round(n * 100) / 100;

const EXPERIENCE_CONFIGS: Record<UserArchetypeId, ArchetypeExperienceConfig> = {
  solo_traveler: {
    archetype: 'solo_traveler', consoleTitle: 'Solo Express Console',
    consoleSubtitle: 'Fast low-chrome personal taste precision, solo supplement waivers, and safe transit arrivals.',
    quickChips: [chip('solo-waiver', '0% Solo Supplement', 'Filter stays & cruises waiving solo supplements'), chip('solo-transit', 'Safe Late Arrival', 'Prioritize central 24/7 concierge stays <=20m transit'), chip('solo-pin', 'Express Quick Pin', 'Surface top personal effective-cost quick pins')],
    chrome: { suppressMultiplayer: true, suppressCommissions: true, highlightFifoBar: false, showBackstageSwitch: false, expressDefault: true },
  },
  solo_in_group: {
    archetype: 'solo_in_group', consoleTitle: 'Autonomy & Group Peer Console',
    consoleSubtitle: 'My View <-> Group View contrast, personal origin flight convergence, and private 1:1 DM @oasis safety.',
    quickChips: [chip('sig-contrast', 'My View <-> Group View', 'Contrast personal top picks with group consensus'), chip('sig-whisper', '1:1 DM @oasis Cap', 'Configure private @oasis Shuttle Diplomacy comfort cap'), chip('sig-escrow', 'Split-Pay Readiness', 'Audit personal origin convergence and individual escrow share')],
    chrome: { suppressMultiplayer: false, suppressCommissions: true, highlightFifoBar: false, showBackstageSwitch: false, expressDefault: false },
  },
  travel_agent: {
    archetype: 'travel_agent', consoleTitle: 'Luxury Advisor Mission Control',
    consoleSubtitle: 'Frontstage/Backstage partitioning, STARS & Virtuoso library, Closing Rooms, and Advisor Approval Mode.',
    quickChips: [chip('ta-consortium', 'STARS / Virtuoso Perks', 'Highlight CURATED_PREFERRED partners with $100 credit & breakfast'), chip('ta-closing', 'Closing Room Spotlight', 'Stage non-mutating guide_highlight compare bookmark for client view'), chip('ta-autopilot', 'Advisor Approval Queue', 'Review staged holds, Audibles, and Tier 3 client fare-delta gates')],
    chrome: { suppressMultiplayer: false, suppressCommissions: false, highlightFifoBar: false, showBackstageSwitch: true, expressDefault: false },
  },
  travel_coordinator: {
    archetype: 'travel_coordinator', consoleTitle: 'Corporate & Event Logistics Matrix',
    consoleSubtitle: '10–40 attendee multi-origin arrival waves, per-diem policy compliance, rooming equity, and split-folio CSV.',
    quickChips: [chip('tc-waves', 'Sync Arrival Waves', 'Cluster multi-origin flights into Wave A and Wave B transfers'), chip('tc-policy', 'Per-Diem Policy Audit', 'Prioritize refundable corporate fares and flag per-diem exceptions'), chip('tc-csv', 'Split-Folio CSV Export', 'Export corporate cost-center split-folio accounting ledger')],
    chrome: { suppressMultiplayer: false, suppressCommissions: true, highlightFifoBar: false, showBackstageSwitch: false, expressDefault: false },
  },
  vo_ts_vc_member: {
    archetype: 'vo_ts_vc_member', consoleTitle: 'Vacation Club Three-Ring Optimizer',
    consoleSubtitle: 'FIFO point-bucket survival (Holding -> Banked -> Current), Sun–Thu villa points + weekend bridge arbitrage.',
    quickChips: [chip('vo-fifo', 'FIFO Bucket Survival', 'Burn Holding & Banked Club Points first before banking cliff'), chip('vo-bridge', 'Sun–Thu + Weekend Bridge', 'Pair Ring 1 Sun–Thu villa points with Ring 2 weekend bridge'), chip('vo-lockoff', 'Lock-Off & II/RCI', 'Compare 2BR Lock-Off splits and Interval/RCI exchange options')],
    chrome: { suppressMultiplayer: false, suppressCommissions: true, highlightFifoBar: true, showBackstageSwitch: false, expressDefault: false },
  },
  vo_ts_vc_company_member: {
    archetype: 'vo_ts_vc_company_member', consoleTitle: 'VO Enterprise Yield & Retention Studio',
    consoleSubtitle: 'Portfolio Banking/Holding cliffs, 61-day churn villa fill matching, Three-Ring yield, and Tier 2 outreach.',
    quickChips: [chip('voe-cliffs', 'Banking & Holding Cliffs', 'Inspect owner cohorts within 30d Banking and 60d Holding cliffs'), chip('voe-churn', '61d Churn Villa Re-Fill', 'Match expiring owner points to 61-day cancellation-churn inventory'), chip('voe-outreach', 'Stage Tier 2 Outreach', 'Stage empathetic white-glove owner retention drafts for approval')],
    chrome: { suppressMultiplayer: false, suppressCommissions: true, highlightFifoBar: true, showBackstageSwitch: false, expressDefault: false },
  },
  oasis_company_member: {
    archetype: 'oasis_company_member', consoleTitle: 'Oasis Platform & AI Fleet Telemetry',
    consoleSubtitle: 'Tier 0/X/Y/Z delegation DAG traces, BYOS pool headroom & TTFT, Scout DOM savings, 60fps budget, and Cartridge QA.',
    quickChips: [chip('ops-dag', 'Tier 0/X/Y/Z DAG Traces', 'Inspect 4-stage model governance delegation mix and TTFT P50/P95'), chip('ops-scout', 'Scout DOM Distillation', 'Audit Tier X zero-tool DOM token savings vs 42KB raw HTML'), chip('ops-schema', 'Cartridge Schema Check', 'Verify live MVC Abound 7-tier Partner Cartridge invariants')],
    chrome: { suppressMultiplayer: false, suppressCommissions: true, highlightFifoBar: false, showBackstageSwitch: false, expressDefault: false },
  },
};

export function getArchetypeExperienceConfig(archetype: UserArchetypeId): ArchetypeExperienceConfig {
  return EXPERIENCE_CONFIGS[archetype];
}

export interface SoloTravelerConsoleState {
  expressModeRecommended: boolean; singleSupplementWaiverItems: MosaicItem[];
  safeLateArrivalItems: MosaicItem[]; tasteDriftSummary: string; quickPinPicks: MosaicItem[];
}

export function computeSoloTravelerConsoleState(
  items: readonly MosaicItem[], segments: readonly TripSegment[], tripDna: TripDnaV2,
): SoloTravelerConsoleState {
  const totalNights = segments.reduce((sum, seg) => {
    const diff = (Date.parse(seg.checkOut) - Date.parse(seg.checkIn)) / 86_400_000;
    return sum + (Number.isFinite(diff) && diff > 0 ? Math.round(diff) : 1);
  }, 0);
  const expressModeRecommended = totalNights <= 4;
  const bySavings = [...items].sort((a, b) => b.price - b.effectiveCost - (a.price - a.effectiveCost) || a.effectiveCost - b.effectiveCost);
  const strictWaivers = bySavings.filter((i) => /solo|single|waiv|credit|breakfast/i.test(`${i.perkBadges.join(' ')} ${i.summary}`) || i.specs.bedrooms <= 1 || i.effectiveCost <= i.price * 0.9);
  const singleSupplementWaiverItems = (strictWaivers.length > 0 ? strictWaivers : bySavings).slice(0, 6);
  const strictSafe = [...items]
    .filter((i) => (i.miniMap.transitMin <= 22 || i.distanceToCenterMi <= 3.5) && Boolean(i.specs.conciergePhone) && (i.traitPhysics.stepFreeEntry || i.rating >= 4.5))
    .sort((a, b) => a.miniMap.transitMin - b.miniMap.transitMin || b.rating - a.rating);
  const safeLateArrivalItems = (strictSafe.length > 0 ? strictSafe : [...items].sort((a, b) => a.distanceToCenterMi - b.distanceToCenterMi)).slice(0, 6);
  const goals = tripDna.tripConstitution.goals;
  const goalSet = new Set(goals.map((g) => g.toLowerCase()));
  const pinnedIds = new Set(segments.map((s) => s.itemId));
  const scoreSolo = (i: MosaicItem): number => i.goalTags.filter((t) => goalSet.has(t.toLowerCase())).length * 25 + i.rating * 15 - i.effectiveCost * 0.03;
  const quickPinPicks = [...items].filter((i) => !pinnedIds.has(i.id)).sort((a, b) => scoreSolo(b) - scoreSolo(a)).slice(0, 4);
  const matched = goals.filter((g) => items.some((i) => i.goalTags.some((t) => t.toLowerCase() === g.toLowerCase())));
  const paceLabel = tripDna.tripConstitution.pace <= 0.38 ? 'restorative' : tripDna.tripConstitution.pace >= 0.7 ? 'high-tempo' : 'balanced';
  const tasteDriftSummary = `Solo ${paceLabel} profile: ${matched.length}/${Math.max(1, goals.length)} personal goals covered (${goals.join(', ') || 'Effective Value'}); ${expressModeRecommended ? 'Express <=4-night lane active' : `${totalNights}-night itinerary active`}.`;
  return { expressModeRecommended, singleSupplementWaiverItems, safeLateArrivalItems, tasteDriftSummary, quickPinPicks };
}

export interface SoloInGroupConsoleState {
  personalTopPicks: MosaicItem[]; groupTopPicks: MosaicItem[]; divergenceScorePct: number;
  originBadge: string; comfortCapStatus: string; splitPayReadinessLabel: string;
}

export function computeSoloInGroupConsoleState(params: {
  items: readonly MosaicItem[]; activeUserId: string; personalOriginIata: string;
  anonymousComfortCap: number | null; votesByItemId: Record<string, { upvotes: string[]; vetoes: string[] }>; personalShareUsd: number;
}): SoloInGroupConsoleState {
  const { items, activeUserId, personalOriginIata, anonymousComfortCap, votesByItemId, personalShareUsd } = params;
  const scorePersonal = (it: MosaicItem): number => {
    const up = (votesByItemId[it.id]?.upvotes ?? []).includes(activeUserId) ? 40 : 0;
    const capBonus = anonymousComfortCap === null ? 0 : it.effectiveCost <= anonymousComfortCap ? 25 : -30;
    return up + capBonus + it.rating * 10 - it.effectiveCost * 0.015;
  };
  const personalTopPicks = [...items].filter((i) => !(votesByItemId[i.id]?.vetoes ?? []).includes(activeUserId)).sort((a, b) => scorePersonal(b) - scorePersonal(a) || a.id.localeCompare(b.id)).slice(0, 4);
  const scoreGroup = (it: MosaicItem): number => (votesByItemId[it.id]?.upvotes.length ?? 0) * 25 - (votesByItemId[it.id]?.vetoes.length ?? 0) * 55 + it.rating * 10 - it.price * 0.01;
  const groupTopPicks = [...items].sort((a, b) => scoreGroup(b) - scoreGroup(a) || a.id.localeCompare(b.id)).slice(0, 4);
  const pSet = new Set(personalTopPicks.map((i) => i.id));
  const denom = Math.max(1, Math.max(pSet.size, groupTopPicks.length));
  const overlap = groupTopPicks.filter((i) => pSet.has(i.id)).length;
  const leadShift = personalTopPicks[0]?.id && groupTopPicks[0]?.id && personalTopPicks[0].id !== groupTopPicks[0].id ? 15 : 0;
  const divergenceScorePct = items.length === 0 ? 0 : Math.min(100, Math.round((1 - overlap / denom) * 100 + (overlap === denom ? leadShift : 0)));
  const originBadge = `${personalOriginIata.trim().toUpperCase() || 'ORD'} Origin Convergence`;
  const comfortCapStatus = anonymousComfortCap === null ? 'Private 1:1 DM @oasis comfort cap unset' : personalShareUsd <= anonymousComfortCap ? `Within private @oasis cap ($${Math.round(personalShareUsd)} <= $${Math.round(anonymousComfortCap)})` : `Exceeds private @oasis cap by $${Math.round(personalShareUsd - anonymousComfortCap)} — Shuttle Diplomacy active`;
  const splitPayReadinessLabel = anonymousComfortCap !== null && personalShareUsd > anonymousComfortCap ? `Hold: $${Math.round(personalShareUsd)} share exceeds private cap` : `Ready: $${Math.round(personalShareUsd)} individual Split-Pay escrow share`;
  return { personalTopPicks, groupTopPicks, divergenceScorePct, originBadge, comfortCapStatus, splitPayReadinessLabel };
}

const COORDINATOR_ORIGINS = ['ORD', 'JFK', 'LAX', 'SFO', 'AUS', 'BOS', 'SEA', 'MIA'] as const;
const DEPARTMENTS = ['Engineering', 'Product', 'Operations', 'Finance', 'Field Solutions', 'Customer Success'] as const;
const FIRST_NAMES = ['Avery', 'Jordan', 'Morgan', 'Taylor', 'Riley', 'Casey', 'Quinn', 'Cameron', 'Skyler', 'Reese'] as const;
const LAST_NAMES = ['Chen', 'Patel', 'Rivera', 'Okafor', 'Lindqvist', 'Bennett', 'Nakamura', 'Vasquez'] as const;

export interface CoordinatorAttendeeRow {
  attendeeId: string; attendeeName: string; department: string; costCenter: string;
  originIata: (typeof COORDINATOR_ORIGINS)[number]; arrivalWave: 'Wave A: 11:00–12:15' | 'Wave B: 12:30–13:45';
  roomAssignment: string; refundableCorporateFare: boolean; airfareUsd: number; nightlyLodgingUsd: number;
  dailyPerDiemUsd: number; totalCorporateCostUsd: number; perDiemCompliant: boolean; complianceNote: string;
}
export interface CoordinatorLogisticsMatrix {
  destination: string; attendeeCount: number; perDiemCapUsd: number; origins: string[];
  waveCounts: Record<'Wave A: 11:00–12:15' | 'Wave B: 12:30–13:45', number>;
  compliantCount: number; exceptionCount: number; totalCorporateCostUsd: number; attendees: CoordinatorAttendeeRow[];
}

export function buildCoordinatorLogisticsMatrix(params: {
  destination: string; perDiemCapUsd?: number; attendeeCount?: number;
}): CoordinatorLogisticsMatrix {
  const attendeeCount = Math.min(40, Math.max(10, Math.round(params.attendeeCount ?? 16)));
  const perDiemCapUsd = Math.max(120, Math.round(params.perDiemCapUsd ?? 375));
  const destination = params.destination.trim() || 'Chicago';
  const waveCounts: CoordinatorLogisticsMatrix['waveCounts'] = { 'Wave A: 11:00–12:15': 0, 'Wave B: 12:30–13:45': 0 };
  const attendees: CoordinatorAttendeeRow[] = [];
  for (let i = 0; i < attendeeCount; i += 1) {
    const originIata = COORDINATOR_ORIGINS[i % COORDINATOR_ORIGINS.length];
    const isWest = originIata === 'LAX' || originIata === 'SFO' || originIata === 'SEA';
    const arrivalWave = isWest ? 'Wave B: 12:30–13:45' : 'Wave A: 11:00–12:15';
    waveCounts[arrivalWave] += 1;
    const airfareUsd = 410 + (isWest ? 135 : 65) + (i % 4) * 28;
    const nightlyLodgingUsd = 235 + (i % 5) * 22;
    const dailyPerDiemUsd = nightlyLodgingUsd + 75;
    const perDiemCompliant = dailyPerDiemUsd <= perDiemCapUsd;
    const totalCorporateCostUsd = airfareUsd + dailyPerDiemUsd * 3;
    attendees.push({
      attendeeId: `ATT-${String(i + 1).padStart(3, '0')}`, attendeeName: `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[i % LAST_NAMES.length]}`,
      department: DEPARTMENTS[i % DEPARTMENTS.length], costCenter: `CC-${210 + (i % 6) * 15}`,
      originIata, arrivalWave, roomAssignment: `Room ${401 + i}`, refundableCorporateFare: i % 5 !== 4,
      airfareUsd, nightlyLodgingUsd, dailyPerDiemUsd, totalCorporateCostUsd, perDiemCompliant,
      complianceNote: perDiemCompliant ? 'Within corporate per-diem policy' : `Per-diem over cap by $${dailyPerDiemUsd - perDiemCapUsd}/day`,
    });
  }
  const compliantCount = attendees.filter((a) => a.perDiemCompliant).length;
  const totalCorporateCostUsd = attendees.reduce((s, a) => s + a.totalCorporateCostUsd, 0);
  return { destination, attendeeCount, perDiemCapUsd, origins: [...new Set(attendees.map((a) => a.originIata))], waveCounts, compliantCount, exceptionCount: attendeeCount - compliantCount, totalCorporateCostUsd, attendees };
}

export function exportCoordinatorSplitFolioCsv(matrix: CoordinatorLogisticsMatrix): string {
  const esc = (v: string | number | boolean): string => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const header = 'AttendeeId,AttendeeName,Department,CostCenter,Destination,OriginIata,ArrivalWave,RoomAssignment,RefundableCorporateFare,AirfareUsd,NightlyLodgingUsd,DailyPerDiemUsd,PerDiemCapUsd,PerDiemCompliant,TotalCorporateCostUsd,ComplianceNote';
  const rows = matrix.attendees.map((a) => [a.attendeeId, a.attendeeName, a.department, a.costCenter, matrix.destination, a.originIata, a.arrivalWave, a.roomAssignment, a.refundableCorporateFare, a.airfareUsd, a.nightlyLodgingUsd, a.dailyPerDiemUsd, matrix.perDiemCapUsd, a.perDiemCompliant, a.totalCorporateCostUsd, a.complianceNote].map(esc).join(','));
  return [header, ...rows].join('\n');
}

export interface VoMemberConsoleState {
  effectiveTierId: AboundTierId; linkedHotelTier: string;
  fifoSurvival: {
    holdingAccount: number; bankedExpiring: number; currentUseYear: number; borrowableNextYear: number;
    totalAvailablePoints: number; urgentExpiringPoints: number; duesValueAtRiskUsd: number; fifoBurnOrder: FifoBucketKey[];
  };
  bankingDeadlineDays: number; holdingAccountWindowDays: number;
  sunThuBridgeItems: MosaicItem[]; lockOffUnitCount: number; exchangeNetworkTags: string[];
}

export function computeVoMemberConsoleState(wallet: LoyaltyWalletProfile, items: readonly MosaicItem[]): VoMemberConsoleState {
  const reqRule = getMvcTierRule(wallet.mvcAboundTier ?? 'Owner');
  const devQual = wallet.mvcDeveloperQualifying ?? !reqRule.requiresDeveloperQualifying;
  const tierRule = reqRule.requiresDeveloperQualifying && !devQual ? inferMvcTierFromPoints(reqRule.minAnnualPoints, false) : reqRule;
  const b = wallet.mvcPointBuckets ?? {};
  const holdingAccount = Math.max(0, b.holdingAccount ?? 0);
  const bankedExpiring = Math.max(0, b.bankedExpiring ?? 0);
  const currentUseYear = Math.max(0, b.currentUseYear ?? 0);
  const borrowableNextYear = Math.max(0, b.borrowableNextYear ?? 0);
  const urgentExpiringPoints = holdingAccount + bankedExpiring;
  const feePerPt = MVC_ABOUND_CARTRIDGE.valuationBaselines.maintenanceFeePerPoint;
  const sunThuBridgeItems = [...items].filter((i) => i.ring === 1 || i.ring === 2 || Boolean(i.aboundVilla || i.bonvoyBridge)).sort((a, b) => a.ring - b.ring || a.effectiveCost - b.effectiveCost).slice(0, 8);
  const lockOffUnitCount = items.filter((i) => i.aboundVilla?.villaLayouts.includes('2BR Lock-Off')).length;
  const exchangeNetworkTags = [...MVC_ABOUND_CARTRIDGE.exchangeNetworks.map((n) => `${n} (II)`), 'RCI Exchange Network'];
  return {
    effectiveTierId: tierRule.tierId, linkedHotelTier: tierRule.linkedHotelTier,
    fifoSurvival: { holdingAccount, bankedExpiring, currentUseYear, borrowableNextYear, totalAvailablePoints: urgentExpiringPoints + currentUseYear + borrowableNextYear, urgentExpiringPoints, duesValueAtRiskUsd: round2(urgentExpiringPoints * feePerPt), fifoBurnOrder: [...MVC_ABOUND_CARTRIDGE.fifoBurnOrder] },
    bankingDeadlineDays: tierRule.bankingDeadlineDaysBeforeUseYearEnd, holdingAccountWindowDays: tierRule.holdingAccountWindowDays,
    sunThuBridgeItems, lockOffUnitCount, exchangeNetworkTags,
  };
}

export interface VoOwnerCohortRow {
  cohortId: string; cohortLabel: 'Banking Cliff <=30d' | 'Holding Account Rescue <=60d' | '61d Churn Re-Fill' | 'Unengaged Resale/Owner';
  windowDays: number; ownerCount: number; expiringPoints: number; duesAtRiskUsd: number;
  eligibleTiers: AboundTierId[]; recommendedAction: string;
}
export interface VoEnterpriseYieldState {
  cohorts: VoOwnerCohortRow[]; ring1PointsPct: number; ring2BridgePct: number; ring3CashPct: number;
  churnVillaMatches: Array<{ itemId: string; title: string; location: string; churnWindowDays: number; sunThuPtsPerNight: number }>;
  cartridgeSummary: { overlayId: string; tierCount: number; maintenanceFeePerPointUsd: number; duesBaselineLabel: string; effectiveYear: string };
  outreachDrafts: Array<{ draftId: string; cohortLabel: VoOwnerCohortRow['cohortLabel']; autonomyTier: 2; approvalStatus: 'staged_tier2_approval'; subject: string; body: string }>;
}

export function computeVoEnterpriseYieldState(items: readonly MosaicItem[]): VoEnterpriseYieldState {
  const feePerPt = MVC_ABOUND_CARTRIDGE.valuationBaselines.maintenanceFeePerPoint;
  const churnDays = MVC_ABOUND_CARTRIDGE.watcherTriggers.cancellationChurnWindowDays;
  const bankingAlertDays = Math.max(...MVC_ABOUND_CARTRIDGE.watcherTriggers.bankingCliffAlertDays);
  const holdingDays = getMvcTierRule('Owner').holdingAccountWindowDays;
  const cohorts: VoOwnerCohortRow[] = [
    { cohortId: 'coh-banking-30d', cohortLabel: 'Banking Cliff <=30d', windowDays: bankingAlertDays, ownerCount: 142, expiringPoints: 418_000, duesAtRiskUsd: round2(418_000 * feePerPt), eligibleTiers: MVC_ABOUND_CARTRIDGE.tiers.filter((t) => t.autoBankOptInPercent === 0).map((t) => t.tierId), recommendedAction: 'Stage 1-tap banking reminder or Sun–Thu villa short-stay rescue' },
    { cohortId: 'coh-holding-60d', cohortLabel: 'Holding Account Rescue <=60d', windowDays: holdingDays, ownerCount: 89, expiringPoints: 264_500, duesAtRiskUsd: round2(264_500 * feePerPt), eligibleTiers: ['Select', 'Executive', 'Presidential', 'Reserve'], recommendedAction: 'Match FIFO #1 Holding points to <=60d resort openings with tier discount' },
    { cohortId: 'coh-churn-61d', cohortLabel: '61d Churn Re-Fill', windowDays: churnDays, ownerCount: 64, expiringPoints: 312_000, duesAtRiskUsd: round2(312_000 * feePerPt), eligibleTiers: MVC_ABOUND_CARTRIDGE.tiers.filter((t) => t.preferredWaitlistPriority !== null).map((t) => t.tierId), recommendedAction: 'Backfill 61-day cancellation-churn villas via waitlist priority tiers' },
    { cohortId: 'coh-resale-unengaged', cohortLabel: 'Unengaged Resale/Owner', windowDays: getMvcTierRule('Owner').bankingDeadlineDaysBeforeUseYearEnd, ownerCount: 215, expiringPoints: 530_000, duesAtRiskUsd: round2(530_000 * feePerPt), eligibleTiers: ['Owner', 'Select'], recommendedAction: 'Offer educational Three-Ring dues-vs.-cash walkthrough without sales pressure' },
  ];
  const r1 = items.filter((i) => i.ring === 1).length;
  const r2 = items.filter((i) => i.ring === 2).length;
  const ring1PointsPct = items.length > 0 ? Math.round((r1 / items.length) * 100) : 46;
  const ring2BridgePct = items.length > 0 ? Math.round((r2 / items.length) * 100) : 28;
  const ring3CashPct = Math.max(0, 100 - ring1PointsPct - ring2BridgePct);
  const churnVillaMatches = items.filter((i) => i.ring === 1 || Boolean(i.aboundVilla)).slice(0, 5).map((i) => ({ itemId: i.id, title: i.title, location: i.location, churnWindowDays: churnDays, sunThuPtsPerNight: i.aboundVilla?.sunThuPtsPerNight ?? 2400 }));
  const leadVilla = churnVillaMatches[0]?.title ?? 'Marriott Maui Ocean Club';
  const outreachDrafts = cohorts.slice(0, 3).map((c) => ({
    draftId: `outreach-${c.cohortId}`, cohortLabel: c.cohortLabel, autonomyTier: 2 as const, approvalStatus: 'staged_tier2_approval' as const,
    subject: `White-Glove Abound Portfolio Option: ${c.cohortLabel} (${leadVilla})`,
    body: `Empathetic concierge hold staged for ${c.ownerCount} owners (${c.expiringPoints.toLocaleString()} pts / $${c.duesAtRiskUsd.toLocaleString()} dues value) matching ${leadVilla} within ${c.windowDays}d.`,
  }));
  return { cohorts, ring1PointsPct, ring2BridgePct, ring3CashPct, churnVillaMatches, cartridgeSummary: { overlayId: MVC_ABOUND_CARTRIDGE.overlayId, tierCount: MVC_ABOUND_CARTRIDGE.tiers.length, maintenanceFeePerPointUsd: feePerPt, duesBaselineLabel: `$${feePerPt.toFixed(4)}/pt`, effectiveYear: MVC_ABOUND_CARTRIDGE.effectiveYear }, outreachDrafts };
}

export interface OasisFleetOpsState {
  delegationMix: { tier0Count: number; tierXCount: number; tierYCount: number; tierZCount: number; tier0Pct: number; tierXPct: number; tierYPct: number; tierZPct: number };
  poolHeadroomPct: number; p50TtftMs: number; p95TtftMs: number;
  scoutPagesAudited: number; rawHtmlBaselineBytes: number; rawHtmlBaselineTokens: number; avgDistilledTokens: number; tokenSavingsPct: number;
  fpsEstimate: number; frameBudgetMs: number; measuredFrameMs: number;
  cartridgeValidation: { valid: boolean; tierCount: number; schemaVersion: string; overlayId: string };
}

export function computeOasisFleetOpsState(params: {
  dagTracesCount: number; poolHeadroomPct: number; scoutPagesAudited: number; avgDistilledTokens: number; fpsEstimate?: number;
}): OasisFleetOpsState {
  const traces = Math.max(0, Math.round(params.dagTracesCount));
  const tier0Count = Math.round(traces * 0.42);
  const tierXCount = Math.round(traces * 0.24);
  const tierYCount = Math.round(traces * 0.24);
  const tierZCount = Math.max(0, traces - tier0Count - tierXCount - tierYCount);
  const poolHeadroomPct = Math.min(100, Math.max(0, round2(params.poolHeadroomPct)));
  const p50TtftMs = Math.round(180 + (100 - poolHeadroomPct) * 2.1);
  const p95TtftMs = Math.round(p50TtftMs * 2.35 + (100 - poolHeadroomPct) * 3.1);
  const rawHtmlBaselineBytes = 42_000;
  const rawHtmlBaselineTokens = 10_500;
  const avgDistilledTokens = params.avgDistilledTokens > 0 ? Math.min(params.avgDistilledTokens, 900) : 520;
  const tokenSavingsPct = round2(((rawHtmlBaselineTokens - avgDistilledTokens) / rawHtmlBaselineTokens) * 100);
  const fpsEstimate = params.fpsEstimate && params.fpsEstimate > 0 ? params.fpsEstimate : 60;
  const frameBudgetMs = round2(Math.min(16.67, 1000 / Math.max(60, fpsEstimate)));
  const measuredFrameMs = round2(1000 / fpsEstimate);
  const tierCount = MVC_ABOUND_CARTRIDGE.tiers.length;
  const valid = tierCount === 7 && MVC_ABOUND_CARTRIDGE.overlayId === 'partner:mvc_abound' && Boolean(MVC_ABOUND_CARTRIDGE.schemaVersion) && MVC_ABOUND_CARTRIDGE.fifoBurnOrder[0] === 'holdingAccount' && getMvcTierRule('Reserve').requiresDeveloperQualifying && getMvcTierRule('Pinnacle').requiresDeveloperQualifying;
  return {
    delegationMix: { tier0Count, tierXCount, tierYCount, tierZCount, tier0Pct: 42, tierXPct: 24, tierYPct: 24, tierZPct: 10 },
    poolHeadroomPct, p50TtftMs, p95TtftMs, scoutPagesAudited: Math.max(0, Math.round(params.scoutPagesAudited)),
    rawHtmlBaselineBytes, rawHtmlBaselineTokens, avgDistilledTokens, tokenSavingsPct, fpsEstimate, frameBudgetMs, measuredFrameMs,
    cartridgeValidation: { valid, tierCount, schemaVersion: MVC_ABOUND_CARTRIDGE.schemaVersion, overlayId: MVC_ABOUND_CARTRIDGE.overlayId },
  };
}
