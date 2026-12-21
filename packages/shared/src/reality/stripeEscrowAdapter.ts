import type { FxCurrency } from '../domain/domainTypes';
import type { LodStage } from '../spatial/lod';
import type { OpaquePaymentToken } from '../types';

export const STRIPE_API_BASE = 'https://api.stripe.com/v1';

const BLOCKED_LOD_STAGES = new Set<LodStage>(['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B']);
const OPAQUE_OASIS_TOKEN_REGEX = /^tok_oasis_[a-zA-Z0-9_-]{4,64}$/;
const RAW_PAN_REGEX = /(?:\d[ -]*){13,19}/;
const FORBIDDEN_PCI_KEYS = new Set(['cardNumber', 'pan', 'cvv', 'cvc', 'securityCode', 'rawCard', 'card_number']);

export interface LodCommerceGateParams {
  lodStage: LodStage;
  compareOverlayOpen?: boolean;
  inCheckout?: boolean;
}

/**
 * Enforces the strict LOD 3+ Commerce Gate.
 * Throws `LOD_COMMERCE_GATE_BLOCKED` during `LOD 0–2B` unless Compare Overlay or Checkout is open.
 */
export function assertLod3PlusCommerceGate(params: LodCommerceGateParams): void {
  if (BLOCKED_LOD_STAGES.has(params.lodStage) && !params.compareOverlayOpen && !params.inCheckout) {
    throw new Error(
      `LOD_COMMERCE_GATE_BLOCKED: Live commerce/escrow calls are forbidden at ${params.lodStage}; zoom to LOD 3+ or open Compare/Checkout`,
    );
  }
}

export function assertPciSafeOpaqueToken(rawToken: unknown, shareContext?: Record<string, unknown>): OpaquePaymentToken {
  if (shareContext) {
    for (const [k, v] of Object.entries(shareContext)) {
      if (FORBIDDEN_PCI_KEYS.has(k)) {
        throw new Error(`PCI_DSS_VIOLATION: Forbidden raw payment field "${k}" rejected`);
      }
      if (typeof v === 'string' && RAW_PAN_REGEX.test(v)) {
        throw new Error(`PCI_DSS_VIOLATION: Raw 13-19 digit PAN detected in field "${k}"`);
      }
    }
  }
  if (typeof rawToken !== 'string' || RAW_PAN_REGEX.test(rawToken) || !OPAQUE_OASIS_TOKEN_REGEX.test(rawToken)) {
    throw new Error('PCI_DSS_VIOLATION: StripeEscrowAdapter accepts ONLY OpaquePaymentToken (tok_oasis_*) without raw PAN/CVV');
  }
  return rawToken as OpaquePaymentToken;
}

export interface StripeEscrowIntentRecord {
  intentId: string;
  orderId: string;
  tripId: string;
  participantUserId: string;
  amountUsd: number;
  currency: FxCurrency;
  paymentToken: OpaquePaymentToken;
  captureMethod: 'manual';
  status: 'requires_capture' | 'captured' | 'canceled';
  source: 'stripe_live' | 'stripe_sandbox';
  createdAt: number;
  updatedAt: number;
}

export interface StripeEscrowShareInput {
  participantUserId: string;
  amountUsd: number;
  currency?: FxCurrency;
  paymentToken: OpaquePaymentToken | string;
}

export interface AuthorizeSplitPaymentParams extends LodCommerceGateParams {
  orderId: string;
  tripId: string;
  shares: StripeEscrowShareInput[];
  stripeSecretKey?: string;
  fetchImpl?: typeof fetch;
}

export interface CaptureAllIntentsParams {
  orderId: string;
  tier3ApprovalToken?: string;
  stripeSecretKey?: string;
  simulatePartialFailure?: boolean;
  failAtIndex?: number;
  fetchImpl?: typeof fetch;
}

export interface CaptureAllIntentsResult {
  ok: boolean;
  rolledBack: boolean;
  capturedIds: string[];
  canceledIds: string[];
  error?: string;
}

export interface CancelAllIntentsParams {
  orderId: string;
  stripeSecretKey?: string;
  fetchImpl?: typeof fetch;
}

export interface CancelAllIntentsResult {
  orderId: string;
  canceledIds: string[];
  intents: StripeEscrowIntentRecord[];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Stripe Manual-Capture Split-Pay Escrow Adapter.
 * Strictly enforces LOD 3+ Commerce Gate, PCI-DSS `tok_oasis_*` tokenization, and atomic rollback on partial capture failure.
 */
export class StripeEscrowAdapter {
  private readonly intentsByOrder = new Map<string, StripeEscrowIntentRecord[]>();
  private seq = 1;

  async authorizeSplitPaymentIntents(params: AuthorizeSplitPaymentParams): Promise<StripeEscrowIntentRecord[]> {
    assertLod3PlusCommerceGate(params);
    if (!params.shares?.length) throw new Error('StripeEscrowAdapter requires at least one participant share');

    const validated = params.shares.map((share) => {
      const paymentToken = assertPciSafeOpaqueToken(share.paymentToken, share as unknown as Record<string, unknown>);
      if (!Number.isFinite(share.amountUsd) || share.amountUsd < 0) {
        throw new Error(`Invalid share amountUsd for participant "${share.participantUserId}"`);
      }
      return { ...share, paymentToken, currency: (share.currency ?? 'USD') as FxCurrency };
    });

    const key = params.stripeSecretKey?.trim();
    const fetchFn = params.fetchImpl ?? fetch;
    const created: StripeEscrowIntentRecord[] = [];
    this.intentsByOrder.set(params.orderId, created);

    for (let i = 0; i < validated.length; i++) {
      const share = validated[i];
      const now = Date.now();
      const amountUsd = round2(share.amountUsd);
      if (key) {
        const body = new URLSearchParams({
          amount: String(Math.max(50, Math.round(amountUsd * 100))),
          currency: share.currency.toLowerCase(),
          capture_method: 'manual',
          'metadata[orderId]': params.orderId,
          'metadata[tripId]': params.tripId,
          'metadata[participantUserId]': share.participantUserId,
          'metadata[oasisPaymentToken]': share.paymentToken,
        });
        try {
          const res = await fetchFn(`${STRIPE_API_BASE}/payment_intents`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
          });
          if (!res.ok) throw new Error(`Stripe PaymentIntent authorization failed HTTP ${res.status}`);
          const json = (await res.json()) as { id?: string };
          created.push({
            intentId: json.id ?? `pi_live_${params.orderId}_${this.seq++}`,
            orderId: params.orderId, tripId: params.tripId, participantUserId: share.participantUserId,
            amountUsd, currency: share.currency, paymentToken: share.paymentToken,
            captureMethod: 'manual', status: 'requires_capture', source: 'stripe_live', createdAt: now, updatedAt: now,
          });
        } catch (err) {
          await this.cancelAllAuthorizedIntents({ orderId: params.orderId, stripeSecretKey: key, fetchImpl: fetchFn });
          throw err;
        }
      } else {
        created.push({
          intentId: `pi_oasis_sbx_${params.orderId}_${i + 1}_${this.seq++}`,
          orderId: params.orderId, tripId: params.tripId, participantUserId: share.participantUserId,
          amountUsd, currency: share.currency, paymentToken: share.paymentToken,
          captureMethod: 'manual', status: 'requires_capture', source: 'stripe_sandbox', createdAt: now, updatedAt: now,
        });
      }
    }
    return created.map((rec) => ({ ...rec }));
  }

  async captureAllAuthorizedIntents(params: CaptureAllIntentsParams): Promise<CaptureAllIntentsResult> {
    if (!params.tier3ApprovalToken?.startsWith('tier3_approved_')) {
      throw new Error('Tier 3 Human Approval Gate REJECTED: valid tier3_approved_* token required for escrow capture');
    }
    const intents = this.intentsByOrder.get(params.orderId);
    if (!intents?.length) throw new Error(`No authorized Stripe escrow intents found for order "${params.orderId}"`);

    const key = params.stripeSecretKey?.trim();
    const fetchFn = params.fetchImpl ?? fetch;
    const failIdx = params.simulatePartialFailure ? (params.failAtIndex ?? Math.max(0, intents.length - 1)) : -1;
    const capturedIds: string[] = [];

    const rollback = async (error: string): Promise<CaptureAllIntentsResult> => {
      const cancelRes = await this.cancelAllAuthorizedIntents({ orderId: params.orderId, stripeSecretKey: key, fetchImpl: fetchFn });
      return { ok: false, rolledBack: true, capturedIds, canceledIds: cancelRes.canceledIds, error };
    };

    for (let i = 0; i < intents.length; i++) {
      const intent = intents[i];
      if (intent.status !== 'requires_capture') continue;
      if (i === failIdx) {
        return rollback(`Stripe escrow capture failed on intent "${intent.intentId}" (${intent.participantUserId}); rolled back remaining intents`);
      }
      if (key && intent.source === 'stripe_live') {
        try {
          const res = await fetchFn(`${STRIPE_API_BASE}/payment_intents/${encodeURIComponent(intent.intentId)}/capture`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          });
          if (!res.ok) return rollback(`Stripe capture HTTP ${res.status} on intent "${intent.intentId}"; rolled back remaining intents`);
        } catch (err) {
          return rollback(err instanceof Error ? err.message : String(err));
        }
      }
      intent.status = 'captured';
      intent.updatedAt = Date.now();
      capturedIds.push(intent.intentId);
    }
    return { ok: true, rolledBack: false, capturedIds, canceledIds: [] };
  }

  async cancelAllAuthorizedIntents(params: CancelAllIntentsParams): Promise<CancelAllIntentsResult> {
    const intents = this.intentsByOrder.get(params.orderId) ?? [];
    const key = params.stripeSecretKey?.trim();
    const fetchFn = params.fetchImpl ?? fetch;
    const canceledIds: string[] = [];

    for (const intent of intents) {
      if (intent.status !== 'requires_capture') continue;
      if (key && intent.source === 'stripe_live') {
        try {
          await fetchFn(`${STRIPE_API_BASE}/payment_intents/${encodeURIComponent(intent.intentId)}/cancel`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          });
        } catch {
          // Best-effort remote cancellation; local escrow state still marked canceled
        }
      }
      intent.status = 'canceled';
      intent.updatedAt = Date.now();
      canceledIds.push(intent.intentId);
    }
    return { orderId: params.orderId, canceledIds, intents: intents.map((rec) => ({ ...rec })) };
  }

  getIntentsForOrder(orderId: string): StripeEscrowIntentRecord[] {
    return (this.intentsByOrder.get(orderId) ?? []).map((rec) => ({ ...rec }));
  }
}
