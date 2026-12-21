import type {
  AboundTierId,
  LiveInventoryTier,
  OpaquePaymentToken,
  PointBuckets,
  TripSegment,
  VillaLayoutType,
} from '../types';

export type FxCurrency = 'USD' | 'EUR' | 'JPY' | 'GBP' | 'CAD' | 'CHF';
export type TripGraphIssueSeverity = 'info' | 'warning' | 'critical';
export type TripGraphIssueKind =
  | 'dateline_arrival_mismatch'
  | 'mct_violation'
  | 'coterminal_transfer'
  | 'self_transfer_baggage_risk'
  | 'luggage_checkin_gap'
  | 'ics_busy_overlap';

export interface TripGraphSegmentInput extends TripSegment {
  originIata?: string;
  destIata?: string;
  originTimezone?: string;
  destTimezone?: string;
  departIso?: string;
  arriveIso?: string;
  arrivalDayOffset?: number;
  pnrLocator?: string;
  isSelfTransfer?: boolean;
  checkInHour?: number;
  checkOutHour?: number;
  isFlight?: boolean;
}

export interface IcsBusyWindow {
  id: string;
  title: string;
  startIso: string;
  endIso: string;
}

export interface TripGraphIssue {
  id: string;
  kind: TripGraphIssueKind;
  severity: TripGraphIssueSeverity;
  segmentIds: string[];
  title: string;
  detail: string;
  suggestedFix?: string;
  gapMinutes?: number;
}

export interface TripGraphValidationResult {
  valid: boolean;
  issues: TripGraphIssue[];
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  totalMinutesSpan: number;
  checkedSegments: number;
}

export interface BranchGraphComparison {
  branchAId: string;
  branchBId: string;
  branchAName: string;
  branchBName: string;
  branchAValidation: TripGraphValidationResult;
  branchBValidation: TripGraphValidationResult;
  branchANetCost: number;
  branchBNetCost: number;
  costDeltaUsd: number;
  recommendedBranchId: string;
  recommendationReason: string;
}

export interface SharedExpenseEntry {
  id: string;
  tripId: string;
  title: string;
  paidByUserId: string;
  amount: number;
  currency: FxCurrency;
  splitAmongUserIds: string[];
  createdAt: number;
  category?: string;
}

export interface IouSettlement {
  fromUserId: string;
  toUserId: string;
  amount: number;
  currency: FxCurrency;
}

export interface FeeTaxonomyBreakdown {
  upfrontFare: { amount: number; currency: FxCurrency; displayAmount: number; displayCurrency: FxCurrency; pointsEligible: true };
  mandatoryPayAtPropertyTax: { amount: number; currency: FxCurrency; displayAmount: number; displayCurrency: FxCurrency; pointsEligible: false };
  totalAllInDisplay: number;
  displayCurrency: FxCurrency;
}

export interface HydratedLiveOffer {
  itemId: string;
  source: 'duffel_live' | 'sandbox_live';
  fetchedAt: number;
  expiresAt: number;
  offerId: string;
  baseFare: number;
  mandatoryLocalFee: number;
  currency: FxCurrency;
  refundable: boolean;
  seatsOrRoomsLeft: number;
  tiers: LiveInventoryTier[];
}

export type SplitPayMode = 'equal' | 'bedroom_equity' | 'custom_percentage' | 'asymmetric_item_sponsor';

export interface SplitPayParticipant {
  userId: string;
  name: string;
  roomTier?: 'master_king' | 'guest_queen' | 'studio_lockoff';
  customPct?: number;
  sponsoredItemIds?: string[];
  vaultCardTokenHandle?: OpaquePaymentToken;
}

export interface SplitPayShare {
  userId: string;
  name: string;
  sharePct: number;
  baseShareUsd: number;
  sponsoredAmountUsd: number;
  amountUsd: number;
}

export interface SegmentHoldPlan {
  segmentId: string;
  itemId: string;
  title: string;
  holdType: 'supplier_gds_hold' | 'preauth_escrow';
  amountUsd: number;
  paymentTokens: OpaquePaymentToken[];
  status: 'staged' | 'issued' | 'voided' | 'released' | 'cancelled';
  checkIn: string;
  checkOut: string;
  pnrOrConfirmation?: string;
}

export interface EscrowOrderRecord {
  orderId: string;
  tripId: string;
  status: 'staged' | 'issued' | 'rolled_back' | 'partially_cancelled';
  splitMode: SplitPayMode;
  totalAmountUsd: number;
  participants: SplitPayParticipant[];
  shares: SplitPayShare[];
  segmentPlans: SegmentHoldPlan[];
  issuedSegmentIds: string[];
  voidedSegmentIds: string[];
  releasedEscrowTokens: OpaquePaymentToken[];
  createdAt: number;
  updatedAt: number;
  failureReason?: string;
}

export interface AirlineECredit {
  id: string; orderId: string; segmentId: string; title: string;
  amountUsd: number; currency: FxCurrency; issuedAt: number; expiresAt: number;
  status: 'available' | 'redeemed';
}

export interface LoyaltyWalletProfile {
  hasChaseSapphireReserve: boolean; csrTravelCreditRemainingUsd: number;
  hasAmexPlatinum: boolean; amexFhrCreditRemainingUsd: number;
  marriottBonvoyTier: 'None' | 'Silver' | 'Gold' | 'Platinum' | 'Titanium' | 'Ambassador';
  bonvoyPointsBalance: number; bonvoyFnaCount: number; bonvoyFnaMaxPts: number;
  hyattTier: 'None' | 'Discoverist' | 'Explorist' | 'Globalist';
  airlineEliteTier: 'None' | 'Silver' | 'Gold' | 'Platinum' | 'Executive';
  mvcAboundTier?: AboundTierId; mvcDeveloperQualifying?: boolean; mvcPointBuckets?: PointBuckets;
}

export interface EffectiveCostBreakdown {
  itemId: string; retailPrice: number; mandatoryLocalFee: number;
  cardCreditOffset: number; elitePerkValue: number; pointsOrFnaOffset: number;
  giftCardOffset?: number; vaultLoyaltyOffset?: number;
  netEffectiveCost: number; savingsTotal: number; notes: string[];
}

export type FifoBucketKey = 'holdingAccount' | 'bankedExpiring' | 'currentUseYearPastBanking' | 'currentUseYearBankable' | 'ownerCashDiscountOrBorrow';

export interface FifoBurnStep {
  bucket: FifoBucketKey; pointsBurned: number; duesEquivalentUsd: number; remainingInBucket: number; note: string;
}

export interface FifoBurnPlan {
  requestedTierId: AboundTierId; effectiveTierId: AboundTierId;
  grossPointsRequired: number; discountPercentApplied: number; netPointsRequired: number;
  totalPointsCovered: number; shortfallPoints: number; duesEquivalentUsd: number;
  steps: FifoBurnStep[]; notes: string[];
}

export interface SplitStayArbitrageOption {
  optionId: 'option_a' | 'option_b' | 'option_c';
  label: string; subtitle: string; villaLayout: VillaLayoutType;
  recommended: boolean; recommendationReason?: string;
  roomMoves: number; requiresRoomContinuityRequest: boolean;
  clubPointsUsed: number; bonvoyPointsUsed: number;
  cashOutOfPocketUsd: number; duesEquivalentUsd: number; marginalTaxUsd: number;
  totalEffectiveUsd: number; ownerCashDiscountPctApplied: number; highlights: string[];
}

export interface ProactiveWatcherAlert {
  id: string; tripId: string;
  category: 'banking_cliff' | 'holding_rescue' | 'last_minute_reprice' | 'cancellation_churn_61d' | 'cash_price_drop';
  severity: 'info' | 'warning' | 'critical';
  title: string; detail: string; expectedValueUsd: number;
  daysRemaining: number; itemId?: string; actionLabel: string;
}
