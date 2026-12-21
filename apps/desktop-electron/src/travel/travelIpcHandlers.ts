import type Electron from 'electron';
import {
  probeDuffelAirlinesSmoke,
  TwoTierBookingGateway,
  type HydrateOfferResult,
  type LodStage,
  type MosaicItem,
} from '@oasis/shared';
import { redactSecretsFromText, type SecretStorageVault } from '../ai/secretStorage';

export interface HydrateLod3OfferIpcInput {
  lodStage: LodStage;
  compareOverlayOpen?: boolean;
  item: MosaicItem;
  originIata?: string;
  destIata?: string;
  departureDate?: string;
}

export interface SearchPlacesIpcInput {
  query: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
}

export interface SearchPlaceCandidate {
  id: string;
  name: string;
  address: string;
  lat?: number;
  lng?: number;
  rating?: number;
}

export interface SearchPlacesIpcResult {
  source: 'google_places_live' | 'offline_procedural';
  places: SearchPlaceCandidate[];
  error?: string;
}

const GOOGLE_PLACES_TEXT_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const PLACES_TIMEOUT_MS = 6_000;

function resolveSecret(vault: SecretStorageVault, key: string): string | undefined {
  const fromVault = vault.getSecret(key);
  if (fromVault && fromVault.trim()) return fromVault.trim();
  const fromEnv = process.env[key];
  return fromEnv && fromEnv.trim() ? fromEnv.trim() : undefined;
}

function redactMessage(vault: SecretStorageVault, text: string, extraSecret?: string): string {
  return vault.redactText(redactSecretsFromText(text, extraSecret ? [extraSecret] : undefined));
}

/**
 * Registers Electron IPC handlers for Travel Live Offers, Duffel health, and Places search:
 *  - `oasis:travel:hydrateLod3Offer`, `oasis:travel:cancelHydration`,
 *    `oasis:travel:probeDuffelHealth`, `oasis:travel:searchPlaces`
 */
export function registerTravelIpcHandlers(
  ipcMain: Electron.IpcMain,
  vault: SecretStorageVault,
  gateway?: TwoTierBookingGateway,
): void {
  const bookingGateway = gateway ?? new TwoTierBookingGateway();

  ipcMain.handle(
    'oasis:travel:hydrateLod3Offer',
    async (_event, req?: HydrateLod3OfferIpcInput): Promise<HydrateOfferResult> => {
      if (!req || !req.lodStage || !req.item || !req.item.id) {
        return { allowed: false, reason: 'Invalid hydrateLod3Offer payload: lodStage and item are required', networkCallsMade: 0 };
      }
      const duffelToken = resolveSecret(vault, 'DUFFEL_ACCESS_TOKEN');
      try {
        const res = await bookingGateway.hydrateOffer({
          lodStage: req.lodStage,
          compareOverlayOpen: Boolean(req.compareOverlayOpen),
          item: req.item,
          duffelToken,
          originIata: req.originIata,
          destIata: req.destIata,
          departureDate: req.departureDate,
        });
        return {
          ...res,
          reason: res.reason ? redactMessage(vault, res.reason, duffelToken) : undefined,
          fallbackReason: res.fallbackReason ? redactMessage(vault, res.fallbackReason, duffelToken) : undefined,
        };
      } catch (err) {
        return { allowed: false, reason: redactMessage(vault, err instanceof Error ? err.message : String(err), duffelToken), networkCallsMade: 0 };
      }
    },
  );

  ipcMain.handle('oasis:travel:cancelHydration', (_event, req?: string | { itemId?: string }) => {
    const itemId = typeof req === 'string' ? req.trim() : req?.itemId?.trim();
    if (itemId) {
      const cancelled = bookingGateway.cancelForItem(itemId);
      return { ok: true, mode: 'item' as const, itemId, cancelledCount: cancelled ? 1 : 0 };
    }
    return { ok: true, mode: 'all' as const, cancelledCount: bookingGateway.cancelAllOnZoomOut() };
  });

  ipcMain.handle('oasis:travel:probeDuffelHealth', async () => {
    const token = resolveSecret(vault, 'DUFFEL_ACCESS_TOKEN');
    if (!token) {
      return {
        configured: false,
        ok: false,
        status: 0,
        error: 'DUFFEL_ACCESS_TOKEN not configured (Sandbox Live Offers active)',
        latencyMs: 0,
      };
    }
    const result = await probeDuffelAirlinesSmoke(token);
    return {
      configured: true,
      ...result,
      error: result.error ? redactMessage(vault, result.error, token) : undefined,
    };
  });

  ipcMain.handle(
    'oasis:travel:searchPlaces',
    async (_event, req?: SearchPlacesIpcInput): Promise<SearchPlacesIpcResult> => {
      const query = typeof req?.query === 'string' ? req.query.trim() : '';
      const apiKey = resolveSecret(vault, 'GOOGLE_MAPS_API_KEY');
      if (!apiKey || !query) return { source: 'offline_procedural', places: [] };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PLACES_TIMEOUT_MS);
      try {
        const body: Record<string, unknown> = { textQuery: query, pageSize: 8 };
        if (typeof req?.lat === 'number' && typeof req?.lng === 'number') {
          const radius = Math.max(500, Math.min(50_000, (req.radiusKm ?? 15) * 1000));
          body.locationBias = { circle: { center: { latitude: req.lat, longitude: req.lng }, radius } };
        }
        const res = await fetch(GOOGLE_PLACES_TEXT_SEARCH_URL, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating',
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) return { source: 'offline_procedural', places: [], error: `Google Places HTTP ${res.status}` };
        const json = (await res.json()) as {
          places?: Array<{ id?: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number }; rating?: number }>;
        };
        const places: SearchPlaceCandidate[] = (json.places ?? []).map((p, idx) => ({
          id: p.id ?? `place-${idx}`,
          name: p.displayName?.text ?? query,
          address: p.formattedAddress ?? '',
          lat: p.location?.latitude,
          lng: p.location?.longitude,
          rating: p.rating,
        }));
        return { source: 'google_places_live', places };
      } catch (err) {
        return { source: 'offline_procedural', places: [], error: redactMessage(vault, err instanceof Error ? err.message : String(err), apiKey) };
      } finally {
        clearTimeout(timer);
      }
    },
  );
}
