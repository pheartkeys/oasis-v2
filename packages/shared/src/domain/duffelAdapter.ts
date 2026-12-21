import type { LodStage } from '../spatial/lod';
import { assertLod3PlusCommerceGate } from '../reality/stripeEscrowAdapter';
import type { MosaicItem } from '../types';
import type { FxCurrency, HydratedLiveOffer } from './domainTypes';

export const DUFFEL_API_BASE = 'https://api.duffel.com';
export const DUFFEL_API_VERSION = 'v2';
export const LIVE_OFFER_TTL_MS = 5 * 60 * 1000;

export interface DuffelAirlinesSmokeResult {
  ok: boolean;
  status: number;
  airlineName?: string;
  iataCode?: string;
  error?: string;
  latencyMs: number;
}

export interface DuffelLiveOfferFetchResult {
  ok: boolean;
  status: number;
  offer?: HydratedLiveOffer;
  aborted?: boolean;
  error?: string;
}

const VALID_FX = new Set<FxCurrency>(['USD', 'EUR', 'JPY', 'GBP', 'CAD', 'CHF']);
const toFxCurrency = (raw?: string): FxCurrency => {
  const upper = (raw ?? 'USD').toUpperCase() as FxCurrency;
  return VALID_FX.has(upper) ? upper : 'USD';
};

function deterministicHash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36).padStart(7, '0');
}

/** Smoke probe hitting `GET https://api.duffel.com/air/airlines?limit=1` with `Duffel-Version: v2`. */
export async function probeDuffelAirlinesSmoke(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DuffelAirlinesSmokeResult> {
  const started = Date.now();
  if (!token?.trim()) return { ok: false, status: 0, error: 'Missing Duffel API bearer token', latencyMs: 0 };

  try {
    const res = await fetchImpl(`${DUFFEL_API_BASE}/air/airlines?limit=1`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        'Duffel-Version': DUFFEL_API_VERSION,
        Accept: 'application/json',
      },
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { ok: false, status: res.status, error: `Duffel smoke probe HTTP ${res.status}`, latencyMs };
    const json = (await res.json()) as { data?: Array<{ name?: string; iata_code?: string }> };
    const first = json.data?.[0];
    return { ok: true, status: res.status, airlineName: first?.name, iataCode: first?.iata_code, latencyMs };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - started };
  }
}

/** Calls Duffel API v2 (`POST /air/offer_requests`) or returns clean structured error metadata. */
export async function fetchLiveDuffelOffer(params: {
  item: MosaicItem;
  token: string;
  originIata?: string;
  destIata?: string;
  departureDate?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<DuffelLiveOfferFetchResult> {
  const fetchFn = params.fetchImpl ?? fetch;
  if (!params.token?.trim()) return { ok: false, status: 0, error: 'Missing Duffel API bearer token' };

  const origin = (params.originIata ?? 'ORD').toUpperCase();
  const destination = (params.destIata ?? 'OGG').toUpperCase();
  const departureDate = params.departureDate ?? new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);

  try {
    const res = await fetchFn(`${DUFFEL_API_BASE}/air/offer_requests`, {
      method: 'POST',
      signal: params.signal,
      headers: {
        Authorization: `Bearer ${params.token.trim()}`,
        'Duffel-Version': DUFFEL_API_VERSION,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        data: {
          slices: [{ origin, destination, departure_date: departureDate }],
          passengers: [{ type: 'adult' }],
          cabin_class: params.item.vertical === 'private_jet' ? 'business' : 'economy',
        },
      }),
    });

    if (!res.ok) return { ok: false, status: res.status, error: `Duffel offer_requests HTTP ${res.status}` };

    const body = (await res.json()) as {
      data?: {
        id?: string;
        offers?: Array<{
          id?: string;
          total_amount?: string;
          total_currency?: string;
          conditions?: { refund_before_departure?: { allowed?: boolean } };
        }>;
      };
    };

    const top = body.data?.offers?.[0];
    const fetchedAt = Date.now();
    const parsedFare = top?.total_amount ? Number(top.total_amount) : params.item.price;
    const offer: HydratedLiveOffer = {
      itemId: params.item.id,
      source: 'duffel_live',
      fetchedAt,
      expiresAt: fetchedAt + LIVE_OFFER_TTL_MS,
      offerId: top?.id ?? body.data?.id ?? `off_duffel_${deterministicHash(params.item.id)}`,
      baseFare: Number.isFinite(parsedFare) ? Math.round(parsedFare * 100) / 100 : params.item.price,
      mandatoryLocalFee: params.item.mandatoryLocalFee,
      currency: toFxCurrency(top?.total_currency),
      refundable: top?.conditions?.refund_before_departure?.allowed ?? params.item.specs.refundable,
      seatsOrRoomsLeft: Math.max(1, params.item.specs.tiers[0]?.remaining ?? 4),
      tiers: params.item.specs.tiers.map((t) => ({ ...t })),
    };
    return { ok: true, status: res.status, offer };
  } catch (err) {
    const aborted = (err instanceof Error && err.name === 'AbortError') || Boolean(params.signal?.aborted);
    return {
      ok: false,
      status: 0,
      aborted,
      error: aborted ? 'Duffel offer request aborted' : err instanceof Error ? err.message : String(err),
    };
  }
}

/** Pure deterministic 5-minute TTL Live Offer Sandbox for offline/keyless runs. */
export function buildSandboxLiveOffer(item: MosaicItem, nowMs: number = Date.now()): HydratedLiveOffer {
  const hash = deterministicHash(`${item.id}:${item.price}:${item.ring}`);
  const seats = Math.max(1, item.specs.tiers.reduce((min, t) => Math.min(min, t.remaining), 6));
  return {
    itemId: item.id,
    source: 'sandbox_live',
    fetchedAt: nowMs,
    expiresAt: nowMs + LIVE_OFFER_TTL_MS,
    offerId: `off_sbx_${hash}`,
    baseFare: Math.round(item.price * 100) / 100,
    mandatoryLocalFee: Math.round(item.mandatoryLocalFee * 100) / 100,
    currency: 'USD',
    refundable: item.specs.refundable,
    seatsOrRoomsLeft: seats,
    tiers: item.specs.tiers.map((t) => ({ ...t, perks: [...t.perks] })),
  };
}

export interface DuffelPassengerInput {
  id?: string; given_name: string; family_name: string; born_on?: string;
  email?: string; phone_number?: string; title?: string; gender?: 'm' | 'f';
}
export interface DuffelLifecycleGateParams {
  lodStage: LodStage; compareOverlayOpen?: boolean; inCheckout?: boolean;
  token?: string; signal?: AbortSignal; fetchImpl?: typeof fetch;
}
export interface DuffelHoldOrderResult {
  ok: boolean; status: number; source: 'duffel_live' | 'duffel_sandbox';
  orderId: string; bookingReference: string; paymentRequiredBy: string;
  totalAmount: number; currency: FxCurrency; orderStatus: 'held'; error?: string;
}
export interface DuffelPaymentResult {
  ok: boolean; status: number; source: 'duffel_live' | 'duffel_sandbox';
  orderId: string; paymentId: string; amountUsd: number; currency: FxCurrency;
  orderStatus: 'confirmed'; error?: string;
}
export interface DuffelCancellationResult {
  ok: boolean; status: number; source: 'duffel_live' | 'duffel_sandbox';
  orderId: string; cancellationId: string; refundAmount: number; currency: FxCurrency;
  orderStatus: 'cancelled'; error?: string;
}
export interface DuffelOrderChangeSliceInput {
  origin: string; destination: string; departureDate: string; removeSliceId?: string;
}
export interface DuffelOrderChangeResult {
  ok: boolean; status: number; source: 'duffel_live' | 'duffel_sandbox';
  orderId: string; changeRequestId: string; changeStatus: 'pending' | 'quoted';
  slicesCount: number; error?: string;
}

function assertDuffelTier3Approval(tier3ApprovalToken?: string): void {
  if (!tier3ApprovalToken?.startsWith('tier3_approved_')) {
    throw new Error('Tier 3 Human Approval Gate REJECTED: valid tier3_approved_* token required for Duffel order action');
  }
}

async function postDuffelV2(
  path: string,
  token: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number; data?: Record<string, unknown>; error?: string }> {
  try {
    const res = await fetchImpl(`${DUFFEL_API_BASE}${path}`, {
      method: 'POST', signal,
      headers: {
        Authorization: `Bearer ${token.trim()}`, 'Duffel-Version': DUFFEL_API_VERSION,
        'Content-Type': 'application/json', Accept: 'application/json',
      },
      body: JSON.stringify({ data: payload }),
    });
    if (!res.ok) return { ok: false, status: res.status, error: `Duffel ${path} HTTP ${res.status}` };
    const json = (await res.json()) as { data?: Record<string, unknown> };
    return { ok: true, status: res.status, data: json.data };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Creates a Duffel v2 hold order (`POST /air/orders`, `type: 'hold'`) gated strictly behind LOD 3+. */
export async function createDuffelHoldOrder(
  params: DuffelLifecycleGateParams & {
    offerId: string; passengers: DuffelPassengerInput[]; totalAmount?: number; currency?: FxCurrency;
  },
): Promise<DuffelHoldOrderResult> {
  assertLod3PlusCommerceGate(params);
  const currency = params.currency ?? 'USD';
  const fallbackAmount = Math.round((params.totalAmount ?? 1250) * 100) / 100;
  const holdUntil = new Date(Date.now() + 24 * 3_600_000).toISOString();
  const h = deterministicHash(`${params.offerId}:${params.passengers.length}`);
  if (!params.token?.trim()) {
    return {
      ok: true, status: 201, source: 'duffel_sandbox', orderId: `ord_duffel_sbx_${h}`,
      bookingReference: `SB${h.slice(0, 4).toUpperCase()}`, paymentRequiredBy: holdUntil,
      totalAmount: fallbackAmount, currency, orderStatus: 'held',
    };
  }
  const res = await postDuffelV2('/air/orders', params.token, { type: 'hold', selected_offers: [params.offerId], passengers: params.passengers }, params.signal, params.fetchImpl);
  if (!res.ok) {
    return { ok: false, status: res.status, source: 'duffel_live', orderId: '', bookingReference: '', paymentRequiredBy: holdUntil, totalAmount: fallbackAmount, currency, orderStatus: 'held', error: res.error };
  }
  const d = res.data ?? {};
  const parsedAmt = d.total_amount ? Number(d.total_amount) : fallbackAmount;
  const ps = d.payment_status as { payment_required_by?: string } | undefined;
  return {
    ok: true, status: res.status, source: 'duffel_live',
    orderId: String(d.id ?? `ord_duffel_${h}`), bookingReference: String(d.booking_reference ?? `DF${h.slice(0, 4).toUpperCase()}`),
    paymentRequiredBy: String(ps?.payment_required_by ?? holdUntil),
    totalAmount: Number.isFinite(parsedAmt) ? Math.round(parsedAmt * 100) / 100 : fallbackAmount,
    currency: toFxCurrency(typeof d.total_currency === 'string' ? d.total_currency : currency), orderStatus: 'held',
  };
}

/** Pays & confirms a held Duffel v2 order (`POST /air/payments`) behind LOD 3+ & `tier3_approved_*`. */
export async function payAndConfirmDuffelOrder(
  params: DuffelLifecycleGateParams & { orderId: string; amountUsd: number; currency?: FxCurrency; tier3ApprovalToken?: string },
): Promise<DuffelPaymentResult> {
  assertLod3PlusCommerceGate(params);
  assertDuffelTier3Approval(params.tier3ApprovalToken);
  const currency = params.currency ?? 'USD';
  const amountUsd = Math.round(Math.max(0, params.amountUsd) * 100) / 100;
  const h = deterministicHash(`pay:${params.orderId}:${amountUsd}`);
  if (!params.token?.trim()) {
    return { ok: true, status: 201, source: 'duffel_sandbox', orderId: params.orderId, paymentId: `pay_duffel_sbx_${h}`, amountUsd, currency, orderStatus: 'confirmed' };
  }
  const res = await postDuffelV2('/air/payments', params.token, { order_id: params.orderId, payment: { type: 'balance', amount: amountUsd.toFixed(2), currency } }, params.signal, params.fetchImpl);
  if (!res.ok) {
    return { ok: false, status: res.status, source: 'duffel_live', orderId: params.orderId, paymentId: '', amountUsd, currency, orderStatus: 'confirmed', error: res.error };
  }
  return { ok: true, status: res.status, source: 'duffel_live', orderId: params.orderId, paymentId: String(res.data?.id ?? `pay_duffel_${h}`), amountUsd, currency, orderStatus: 'confirmed' };
}

/** Cancels a Duffel v2 order (`POST /air/order_cancellations`) behind LOD 3+ & `tier3_approved_*`. */
export async function cancelDuffelOrder(
  params: DuffelLifecycleGateParams & { orderId: string; refundAmountFallback?: number; currency?: FxCurrency; tier3ApprovalToken?: string },
): Promise<DuffelCancellationResult> {
  assertLod3PlusCommerceGate(params);
  assertDuffelTier3Approval(params.tier3ApprovalToken);
  const currency = params.currency ?? 'USD';
  const fallbackRefund = Math.round(Math.max(0, params.refundAmountFallback ?? 0) * 100) / 100;
  const h = deterministicHash(`cancel:${params.orderId}`);
  if (!params.token?.trim()) {
    return { ok: true, status: 201, source: 'duffel_sandbox', orderId: params.orderId, cancellationId: `ore_sbx_${h}`, refundAmount: fallbackRefund, currency, orderStatus: 'cancelled' };
  }
  const res = await postDuffelV2('/air/order_cancellations', params.token, { order_id: params.orderId }, params.signal, params.fetchImpl);
  if (!res.ok) {
    return { ok: false, status: res.status, source: 'duffel_live', orderId: params.orderId, cancellationId: '', refundAmount: 0, currency, orderStatus: 'cancelled', error: res.error };
  }
  const parsedRefund = res.data?.refund_amount ? Number(res.data.refund_amount) : fallbackRefund;
  return {
    ok: true, status: res.status, source: 'duffel_live', orderId: params.orderId,
    cancellationId: String(res.data?.id ?? `ore_${h}`),
    refundAmount: Number.isFinite(parsedRefund) ? Math.round(parsedRefund * 100) / 100 : fallbackRefund,
    currency: toFxCurrency(typeof res.data?.refund_currency === 'string' ? res.data.refund_currency : currency),
    orderStatus: 'cancelled',
  };
}

/** Requests a Duffel v2 order change (`POST /air/order_change_requests`) behind LOD 3+ & `tier3_approved_*`. */
export async function requestDuffelOrderChange(
  params: DuffelLifecycleGateParams & { orderId: string; slices: DuffelOrderChangeSliceInput[]; tier3ApprovalToken?: string },
): Promise<DuffelOrderChangeResult> {
  assertLod3PlusCommerceGate(params);
  assertDuffelTier3Approval(params.tier3ApprovalToken);
  const h = deterministicHash(`chg:${params.orderId}:${params.slices.length}`);
  if (!params.token?.trim()) {
    return { ok: true, status: 201, source: 'duffel_sandbox', orderId: params.orderId, changeRequestId: `ocr_sbx_${h}`, changeStatus: 'quoted', slicesCount: params.slices.length };
  }
  const remove = params.slices.filter((s) => s.removeSliceId).map((s) => ({ slice_id: s.removeSliceId }));
  const add = params.slices.map((s) => ({ origin: s.origin.toUpperCase(), destination: s.destination.toUpperCase(), departure_date: s.departureDate }));
  const res = await postDuffelV2('/air/order_change_requests', params.token, { order_id: params.orderId, slices: { remove, add } }, params.signal, params.fetchImpl);
  if (!res.ok) {
    return { ok: false, status: res.status, source: 'duffel_live', orderId: params.orderId, changeRequestId: '', changeStatus: 'pending', slicesCount: params.slices.length, error: res.error };
  }
  return { ok: true, status: res.status, source: 'duffel_live', orderId: params.orderId, changeRequestId: String(res.data?.id ?? `ocr_${h}`), changeStatus: 'quoted', slicesCount: params.slices.length };
}
