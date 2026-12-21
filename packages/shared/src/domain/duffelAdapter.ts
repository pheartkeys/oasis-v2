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
