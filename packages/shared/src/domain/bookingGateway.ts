import type { LodStage } from '../spatial/lod';
import type { MosaicItem } from '../types';
import type { HydratedLiveOffer } from './domainTypes';
import {
  buildSandboxLiveOffer,
  fetchLiveDuffelOffer,
  LIVE_OFFER_TTL_MS,
} from './duffelAdapter';

export interface HydrateOfferParams {
  lodStage: LodStage;
  compareOverlayOpen?: boolean;
  item: MosaicItem;
  duffelToken?: string;
  originIata?: string;
  destIata?: string;
  departureDate?: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

export interface HydrateOfferResult {
  allowed: boolean;
  offer?: HydratedLiveOffer;
  fromCache?: boolean;
  aborted?: boolean;
  reason?: string;
  fallbackReason?: string;
  networkCallsMade: number;
}

export interface BookingGatewayMetrics {
  blockedLod0To2Calls: number;
  liveNetworkCalls: number;
  cacheHits: number;
  abortedCalls: number;
}

const BLOCKED_LOD_STAGES = new Set<LodStage>(['LOD 0', 'LOD 1', 'LOD 2A', 'LOD 2B']);

/**
 * Strict Two-Tier `LOD 3+` Booking Gateway:
 * - Blocks all live/sandbox hydration calls at `LOD 0`..`LOD 2B` unless `compareOverlayOpen` is true.
 * - Serves 5-minute TTL cached offers at `LOD 3` / `LOD 4` / `CompareWorkbenchOverlay`.
 * - Tracks per-item `AbortController` handles to cancel in-flight requests on zoom-out.
 */
export class TwoTierBookingGateway {
  private readonly ttlMs: number;
  private readonly cache = new Map<string, HydratedLiveOffer>();
  private readonly inFlight = new Map<string, AbortController>();
  private blockedLod0To2Calls = 0;
  private liveNetworkCalls = 0;
  private cacheHits = 0;
  private abortedCalls = 0;

  constructor(options?: { ttlMs?: number }) {
    this.ttlMs = options?.ttlMs ?? LIVE_OFFER_TTL_MS;
  }

  async hydrateOffer(params: HydrateOfferParams): Promise<HydrateOfferResult> {
    const { lodStage, compareOverlayOpen = false, item, duffelToken } = params;
    const now = params.nowMs ?? Date.now();

    if (BLOCKED_LOD_STAGES.has(lodStage) && !compareOverlayOpen) {
      this.blockedLod0To2Calls += 1;
      return {
        allowed: false,
        reason:
          'Two-Tier API Gate: live offers strictly restricted to LOD 3+ or CompareWorkbenchOverlay',
        networkCallsMade: 0,
      };
    }

    const cached = this.cache.get(item.id);
    if (cached && cached.expiresAt > now) {
      this.cacheHits += 1;
      return {
        allowed: true,
        offer: cached,
        fromCache: true,
        networkCallsMade: 0,
      };
    }

    // Cancel any superseded in-flight request for this same item
    if (this.inFlight.has(item.id)) {
      this.cancelForItem(item.id);
    }

    const controller = new AbortController();
    this.inFlight.set(item.id, controller);

    try {
      if (duffelToken && duffelToken.trim().length > 0) {
        this.liveNetworkCalls += 1;
        const liveRes = await fetchLiveDuffelOffer({
          item,
          token: duffelToken,
          originIata: params.originIata,
          destIata: params.destIata,
          departureDate: params.departureDate,
          signal: controller.signal,
          fetchImpl: params.fetchImpl,
        });

        if (liveRes.aborted || controller.signal.aborted) {
          return {
            allowed: true,
            aborted: true,
            reason: liveRes.error ?? 'Hydration cancelled via AbortController',
            networkCallsMade: 1,
          };
        }

        if (liveRes.ok && liveRes.offer) {
          const ttlAdjusted: HydratedLiveOffer = {
            ...liveRes.offer,
            fetchedAt: now,
            expiresAt: now + this.ttlMs,
          };
          this.cache.set(item.id, ttlAdjusted);
          return {
            allowed: true,
            offer: ttlAdjusted,
            fromCache: false,
            networkCallsMade: 1,
          };
        }

        const fallbackOffer = buildSandboxLiveOffer(item, now);
        fallbackOffer.expiresAt = now + this.ttlMs;
        this.cache.set(item.id, fallbackOffer);
        return {
          allowed: true,
          offer: fallbackOffer,
          fromCache: false,
          fallbackReason: liveRes.error ?? 'Duffel live offer unavailable; served sandbox offer',
          networkCallsMade: 1,
        };
      }

      const sandboxOffer = buildSandboxLiveOffer(item, now);
      sandboxOffer.expiresAt = now + this.ttlMs;
      this.cache.set(item.id, sandboxOffer);
      return {
        allowed: true,
        offer: sandboxOffer,
        fromCache: false,
        networkCallsMade: 0,
      };
    } finally {
      if (this.inFlight.get(item.id) === controller) {
        this.inFlight.delete(item.id);
      }
    }
  }

  cancelForItem(itemId: string): boolean {
    const controller = this.inFlight.get(itemId);
    if (!controller) return false;
    this.inFlight.delete(itemId);
    controller.abort();
    this.abortedCalls += 1;
    return true;
  }

  cancelAllOnZoomOut(): number {
    let cancelled = 0;
    for (const [itemId, controller] of this.inFlight.entries()) {
      this.inFlight.delete(itemId);
      controller.abort();
      this.abortedCalls += 1;
      cancelled += 1;
    }
    return cancelled;
  }

  clearCache(): void {
    this.cache.clear();
  }

  getMetrics(): BookingGatewayMetrics {
    return {
      blockedLod0To2Calls: this.blockedLod0To2Calls,
      liveNetworkCalls: this.liveNetworkCalls,
      cacheHits: this.cacheHits,
      abortedCalls: this.abortedCalls,
    };
  }
}
