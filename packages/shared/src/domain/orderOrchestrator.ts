import type { LodStage } from '../spatial/lod';
import {
  StripeEscrowAdapter,
  type CaptureAllIntentsResult,
  type StripeEscrowIntentRecord,
} from '../reality/stripeEscrowAdapter';
import type { OpaquePaymentToken, TripSegment } from '../types';
import { mintOpaquePaymentToken } from '../types';
import type {
  AirlineECredit,
  EscrowOrderRecord,
  SegmentHoldPlan,
  SplitPayMode,
  SplitPayParticipant,
  SplitPayShare,
} from './domainTypes';

const BEDROOM_WEIGHTS: Record<NonNullable<SplitPayParticipant['roomTier']>, number> = {
  master_king: 1.35,
  guest_queen: 1.0,
  studio_lockoff: 0.75,
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const sanitizeTokenPart = (raw: string): string =>
  raw.replace(/[^a-zA-Z0-9]/g, '').replace(/\d{6,}/g, (d) => d.slice(0, 4)).slice(0, 12) || 'acct';
const isAirOrCharter = (seg: TripSegment): boolean =>
  seg.vertical === 'private_jet' || /\b(flight|air|airlines|jet|charter)\b/i.test(seg.title);

/** Computes participant shares across equal, bedroom_equity, custom_percentage, and asymmetric_item_sponsor. */
export function computeSplitPayShares(
  segments: TripSegment[],
  participants: SplitPayParticipant[],
  mode: SplitPayMode,
): SplitPayShare[] {
  if (participants.length === 0) return [];
  const totalUsd = round2(segments.reduce((sum, s) => sum + Math.max(0, s.price), 0));
  if (totalUsd <= 0) {
    return participants.map((p) => ({
      userId: p.userId, name: p.name, sharePct: round2(100 / participants.length),
      baseShareUsd: 0, sponsoredAmountUsd: 0, amountUsd: 0,
    }));
  }

  if (mode === 'asymmetric_item_sponsor') {
    const sponsoredByUser = new Map<string, number>();
    let sharedPoolUsd = 0;
    for (const seg of segments) {
      const sponsor = participants.find(
        (p) => p.sponsoredItemIds?.includes(seg.itemId) || p.sponsoredItemIds?.includes(seg.id),
      );
      if (sponsor) {
        sponsoredByUser.set(sponsor.userId, (sponsoredByUser.get(sponsor.userId) ?? 0) + Math.max(0, seg.price));
      } else {
        sharedPoolUsd += Math.max(0, seg.price);
      }
    }
    const totalPoolCents = Math.round(sharedPoolUsd * 100);
    const baseCents = Math.floor(totalPoolCents / participants.length);
    let rem = totalPoolCents - baseCents * participants.length;
    return participants.map((p) => {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem -= 1;
      const baseShareUsd = round2((baseCents + extra) / 100);
      const sponsoredAmountUsd = round2(sponsoredByUser.get(p.userId) ?? 0);
      const amountUsd = round2(baseShareUsd + sponsoredAmountUsd);
      return { userId: p.userId, name: p.name, sharePct: round2((amountUsd / totalUsd) * 100), baseShareUsd, sponsoredAmountUsd, amountUsd };
    });
  }

  let weights =
    mode === 'equal'
      ? participants.map(() => 1)
      : mode === 'bedroom_equity'
        ? participants.map((p) => (p.roomTier ? BEDROOM_WEIGHTS[p.roomTier] : 1.0))
        : participants.map((p) => Math.max(0, p.customPct ?? 0));
  if (weights.reduce((a, b) => a + b, 0) <= 0) weights = participants.map(() => 1);

  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const totalCents = Math.round(totalUsd * 100);
  let assignedCents = 0;
  return participants.map((p, idx) => {
    const ratio = weights[idx] / totalWeight;
    const cents = idx === participants.length - 1 ? totalCents - assignedCents : Math.round(totalCents * ratio);
    assignedCents += cents;
    const amountUsd = round2(cents / 100);
    return { userId: p.userId, name: p.name, sharePct: round2(ratio * 100), baseShareUsd: amountUsd, sponsoredAmountUsd: 0, amountUsd };
  });
}

/**
 * Atomic checkout & post-booking servicing orchestrator:
 * - Stages `supplier_gds_hold` vs. PCI-isolated `tok_oasis_share_*` `preauth_escrow`
 * - Rejects issuance without a valid `tier3_approved_*` human confirmation token
 * - Rolls back partial failures cleanly (voiding issued segments & releasing escrows)
 * - Supports post-booking date shifts & segment cancellations issuing residual `AirlineECredit`s.
 */
export interface AtomicStripeEscrowResult {
  order: EscrowOrderRecord;
  authorizedIntents: StripeEscrowIntentRecord[];
  captureResult: CaptureAllIntentsResult;
}

export class OrderOrchestrator {
  private readonly orders = new Map<string, EscrowOrderRecord>();
  private readonly eCredits: AirlineECredit[] = [];
  private readonly defaultStripeAdapter = new StripeEscrowAdapter();
  private seq = 1;

  stageOrder(params: {
    tripId: string;
    segments: TripSegment[];
    participants: SplitPayParticipant[];
    splitMode: SplitPayMode;
    orderId?: string;
  }): EscrowOrderRecord {
    const orderId = params.orderId ?? `ord_oasis_${this.seq++}`;
    const shares = computeSplitPayShares(params.segments, params.participants, params.splitMode);
    const totalAmountUsd = round2(params.segments.reduce((s, seg) => s + Math.max(0, seg.price), 0));
    const now = Date.now();
    const activeParticipants = params.participants.length > 0
      ? params.participants
      : [{ userId: 'primary', name: 'Primary Traveler' }];

    const segmentPlans: SegmentHoldPlan[] = params.segments.map((seg, segIdx) => ({
      segmentId: seg.id,
      itemId: seg.itemId,
      title: seg.title,
      holdType: isAirOrCharter(seg) ? 'supplier_gds_hold' : 'preauth_escrow',
      amountUsd: round2(Math.max(0, seg.price)),
      paymentTokens: activeParticipants.map((p, pIdx) =>
        p.vaultCardTokenHandle ??
        mintOpaquePaymentToken(`share_${sanitizeTokenPart(p.userId)}_${segIdx + 1}_${pIdx + 1}_${this.seq++}`),
      ),
      status: 'staged',
      checkIn: seg.checkIn,
      checkOut: seg.checkOut,
    }));

    const record: EscrowOrderRecord = {
      orderId, tripId: params.tripId, status: 'staged', splitMode: params.splitMode,
      totalAmountUsd, participants: params.participants.map((p) => ({ ...p })), shares,
      segmentPlans, issuedSegmentIds: [], voidedSegmentIds: [], releasedEscrowTokens: [],
      createdAt: now, updatedAt: now,
    };
    this.orders.set(orderId, record);
    return record;
  }

  issueAtomicOrder(params: {
    orderId: string;
    tier3HumanApprovalToken?: string;
    simulatePartialFailure?: boolean;
    failAtSegmentIndex?: number;
  }): EscrowOrderRecord {
    const token = params.tier3HumanApprovalToken;
    if (!token || !token.startsWith('tier3_approved_')) {
      throw new Error('Tier 3 Human Approval Gate REJECTED: valid tier3_approved_* token required');
    }
    const order = this.orders.get(params.orderId);
    if (!order) throw new Error(`Order "${params.orderId}" not found`);

    const failIndex = params.simulatePartialFailure
      ? (params.failAtSegmentIndex ?? Math.max(0, order.segmentPlans.length - 1))
      : -1;

    const issuedSoFar: SegmentHoldPlan[] = [];
    for (let i = 0; i < order.segmentPlans.length; i++) {
      const plan = order.segmentPlans[i];
      if (i === failIndex) {
        const voidedSegmentIds = issuedSoFar.map((prev) => {
          prev.status = 'voided';
          return prev.segmentId;
        });
        const releasedEscrowTokens: OpaquePaymentToken[] = [];
        for (const segPlan of order.segmentPlans) {
          if (segPlan.status !== 'voided') segPlan.status = 'released';
          releasedEscrowTokens.push(...segPlan.paymentTokens);
        }
        order.status = 'rolled_back';
        order.issuedSegmentIds = [];
        order.voidedSegmentIds = voidedSegmentIds;
        order.releasedEscrowTokens = releasedEscrowTokens;
        order.failureReason = `Atomic rollback triggered on segment "${plan.segmentId}" (${plan.title})`;
        order.updatedAt = Date.now();
        return order;
      }
      plan.status = 'issued';
      plan.pnrOrConfirmation = `OAS${String(this.seq++).padStart(4, '0')}`;
      issuedSoFar.push(plan);
    }

    order.status = 'issued';
    order.issuedSegmentIds = issuedSoFar.map((s) => s.segmentId);
    order.voidedSegmentIds = [];
    order.releasedEscrowTokens = [];
    order.failureReason = undefined;
    order.updatedAt = Date.now();
    return order;
  }

  async issueAtomicOrderWithStripeEscrow(params: {
    orderId: string; lodStage: LodStage; tier3HumanApprovalToken?: string;
    compareOverlayOpen?: boolean; inCheckout?: boolean; stripeSecretKey?: string;
    stripeAdapter?: StripeEscrowAdapter; simulatePartialFailure?: boolean; failAtIndex?: number;
    fetchImpl?: typeof fetch;
  }): Promise<AtomicStripeEscrowResult> {
    const token = params.tier3HumanApprovalToken;
    if (!token?.startsWith('tier3_approved_')) {
      throw new Error('Tier 3 Human Approval Gate REJECTED: valid tier3_approved_* token required');
    }
    const order = this.orders.get(params.orderId);
    if (!order) throw new Error(`Order "${params.orderId}" not found`);

    const adapter = params.stripeAdapter ?? this.defaultStripeAdapter;
    const byUser = new Map(order.participants.map((p) => [p.userId, p]));
    const stagedTokens = order.segmentPlans[0]?.paymentTokens ?? [];
    const baseShares = order.shares.length > 0
      ? order.shares
      : [{ userId: 'primary', name: 'Primary Traveler', sharePct: 100, baseShareUsd: order.totalAmountUsd, sponsoredAmountUsd: 0, amountUsd: order.totalAmountUsd }];
    const shares = baseShares.map((s, idx) => ({
      participantUserId: s.userId,
      amountUsd: s.amountUsd,
      currency: 'USD' as const,
      paymentToken: byUser.get(s.userId)?.vaultCardTokenHandle ?? stagedTokens[idx] ??
        mintOpaquePaymentToken(`share_${sanitizeTokenPart(s.userId)}_${idx + 1}_${this.seq++}`),
    }));

    const authorizedIntents = await adapter.authorizeSplitPaymentIntents({
      orderId: order.orderId, tripId: order.tripId, shares, lodStage: params.lodStage,
      compareOverlayOpen: params.compareOverlayOpen, inCheckout: params.inCheckout,
      stripeSecretKey: params.stripeSecretKey, fetchImpl: params.fetchImpl,
    });
    const captureResult = await adapter.captureAllAuthorizedIntents({
      orderId: order.orderId, tier3ApprovalToken: token, stripeSecretKey: params.stripeSecretKey,
      simulatePartialFailure: params.simulatePartialFailure, failAtIndex: params.failAtIndex, fetchImpl: params.fetchImpl,
    });

    if (!captureResult.ok) {
      const releasedEscrowTokens: OpaquePaymentToken[] = [];
      for (const segPlan of order.segmentPlans) {
        segPlan.status = 'released';
        releasedEscrowTokens.push(...segPlan.paymentTokens);
      }
      order.status = 'rolled_back';
      order.issuedSegmentIds = [];
      order.voidedSegmentIds = [];
      order.releasedEscrowTokens = releasedEscrowTokens;
      order.failureReason = captureResult.error ?? 'Stripe split-pay escrow capture rollback';
      order.updatedAt = Date.now();
      return { order, authorizedIntents, captureResult };
    }

    for (const segPlan of order.segmentPlans) {
      segPlan.status = 'issued';
      segPlan.pnrOrConfirmation = `OAS${String(this.seq++).padStart(4, '0')}`;
    }
    order.status = 'issued';
    order.issuedSegmentIds = order.segmentPlans.map((s) => s.segmentId);
    order.voidedSegmentIds = [];
    order.releasedEscrowTokens = [];
    order.failureReason = undefined;
    order.updatedAt = Date.now();
    return { order, authorizedIntents, captureResult };
  }

  shiftOrderSegmentDates(orderId: string, segmentId: string, nextCheckIn: string, nextCheckOut: string): SegmentHoldPlan {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`Order "${orderId}" not found`);
    const plan = order.segmentPlans.find((s) => s.segmentId === segmentId);
    if (!plan) throw new Error(`Segment "${segmentId}" not found in order "${orderId}"`);
    plan.checkIn = nextCheckIn;
    plan.checkOut = nextCheckOut;
    order.updatedAt = Date.now();
    return plan;
  }

  cancelOrderSegment(orderId: string, segmentId: string): AirlineECredit {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`Order "${orderId}" not found`);
    const plan = order.segmentPlans.find((s) => s.segmentId === segmentId);
    if (!plan) throw new Error(`Segment "${segmentId}" not found in order "${orderId}"`);

    plan.status = 'cancelled';
    order.issuedSegmentIds = order.issuedSegmentIds.filter((id) => id !== segmentId);
    order.status = 'partially_cancelled';
    order.updatedAt = Date.now();

    const now = Date.now();
    const credit: AirlineECredit = {
      id: `ecredit_${this.seq++}`,
      orderId, segmentId, title: `Residual credit: ${plan.title}`,
      amountUsd: plan.amountUsd, currency: 'USD',
      issuedAt: now, expiresAt: now + 365 * 86_400_000, status: 'available',
    };
    this.eCredits.push(credit);
    return credit;
  }

  getOrder(orderId: string): EscrowOrderRecord | undefined { return this.orders.get(orderId); }
  listOrders(): EscrowOrderRecord[] { return Array.from(this.orders.values()); }
  listECredits(): AirlineECredit[] { return [...this.eCredits]; }
}
