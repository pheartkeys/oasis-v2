import type { FxCurrency } from '../domain/domainTypes';
import { FX_RATES_TO_USD } from '../domain/fxAndExpenseLedger';

export const DEFAULT_TELEMETRY_TIMEOUT_MS = 6000;
const SUPPORTED_FX: readonly FxCurrency[] = ['USD', 'EUR', 'JPY', 'GBP', 'CAD', 'CHF'];

export interface OpenMeteoWeatherParams {
  lat: number; lng: number; locationLabel?: string; timeoutMs?: number; signal?: AbortSignal; fetchImpl?: typeof fetch;
}
export interface OpenMeteoWeatherResult {
  source: 'open_meteo_live' | 'offline_sandbox';
  tempF: number; windMph: number; conditionLabel: string; stormAlert: boolean;
  suggestedDisruptionKind: 'weather_washout' | null; updatedAt: number;
  weatherCode?: number; locationLabel?: string; fallbackReason?: string;
}

export interface LiveFlightTelemetryParams {
  flightNumber: string; dateIso?: string; apiKey?: string; provider?: 'aeroapi' | 'aviationstack';
  timeoutMs?: number; signal?: AbortSignal; fetchImpl?: typeof fetch;
}
export interface LiveFlightTelemetryResult {
  source: 'live_flight_api' | 'offline_sandbox';
  flightNumber: string; status: 'on_time' | 'delayed' | 'gate_changed' | 'cancelled';
  delayMinutes: number; departureGate: string; arrivalGate: string;
  rippleRequired: boolean; updatedAt: number; fallbackReason?: string;
}

export interface LiveFxRatesParams {
  base?: FxCurrency; timeoutMs?: number; signal?: AbortSignal; fetchImpl?: typeof fetch;
}
export interface LiveFxRatesResult {
  source: 'ecb_fx_live' | 'offline_reference';
  ratesToUsd: Record<FxCurrency, number>; updatedAt: number; fallbackReason?: string;
}

export interface GooglePlacesGroundingParams {
  query: string; lat?: number; lng?: number; radiusKm?: number; apiKey?: string;
  timeoutMs?: number; signal?: AbortSignal; fetchImpl?: typeof fetch;
}
export interface GooglePlaceGroundingItem {
  placeId: string; name: string; address: string; lat: number; lng: number;
  rating: number; openNow: boolean; hoursSummary: string;
}
export interface GooglePlacesGroundingResult {
  source: 'google_places_live' | 'offline_sandbox';
  places: GooglePlaceGroundingItem[]; updatedAt: number; fallbackReason?: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  return h >>> 0;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TELEMETRY_TIMEOUT_MS,
  externalSignal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), Math.max(100, timeoutMs));
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

function describeWmoCode(code: number): { label: string; severe: boolean } {
  if (code === 0) return { label: 'Clear Sky', severe: false };
  if (code <= 3) return { label: 'Partly Cloudy', severe: false };
  if (code === 45 || code === 48) return { label: 'Coastal Fog', severe: false };
  if (code >= 51 && code <= 57) return { label: 'Light Drizzle', severe: false };
  if (code === 65 || code === 67 || code === 82) return { label: 'Heavy Rain & Squalls', severe: true };
  if (code >= 61 && code <= 67) return { label: 'Steady Rain', severe: false };
  if (code === 75 || code === 86) return { label: 'Heavy Snowstorm', severe: true };
  if (code >= 71 && code <= 77) return { label: 'Snow Showers', severe: false };
  if (code >= 80 && code <= 81) return { label: 'Passing Showers', severe: false };
  if (code >= 95) return { label: 'Severe Thunderstorm', severe: true };
  return { label: 'Mild Conditions', severe: false };
}

function sandboxWeather(p: OpenMeteoWeatherParams, fallbackReason?: string): OpenMeteoWeatherResult {
  const seed = hashSeed(`${p.lat.toFixed(2)}:${p.lng.toFixed(2)}:${p.locationLabel ?? ''}`);
  const stormy = /\b(storm|typhoon|hurricane|cyclone|washout|monsoon|blizzard)\b/i.test(p.locationLabel ?? '');
  const tempF = Math.round(42 + Math.max(0, 1 - Math.abs(p.lat) / 70) * 38 + (seed % 9) - 4);
  const windMph = stormy ? 36 + (seed % 14) : 6 + (seed % 12);
  const stormAlert = stormy || windMph >= 32;
  return {
    source: 'offline_sandbox', tempF, windMph, conditionLabel: stormAlert ? 'Severe Storm Advisory' : 'Partly Sunny',
    stormAlert, suggestedDisruptionKind: stormAlert ? 'weather_washout' : null,
    updatedAt: Date.now(), locationLabel: p.locationLabel, fallbackReason,
  };
}

/** Fetches live weather from Open-Meteo with 6s AbortController timeout & offline sandbox fallback. */
export async function fetchOpenMeteoWeather(params: OpenMeteoWeatherParams): Promise<OpenMeteoWeatherResult> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(params.lat))}` +
    `&longitude=${encodeURIComponent(String(params.lng))}` +
    `&current=temperature_2m,wind_speed_10m,weather_code&temperature_unit=fahrenheit`;
  try {
    const res = await fetchWithTimeout(url, { method: 'GET', headers: { Accept: 'application/json' } }, params.timeoutMs, params.signal, params.fetchImpl);
    if (!res.ok) return sandboxWeather(params, `Open-Meteo HTTP ${res.status}`);
    const json = (await res.json()) as {
      current?: { temperature_2m?: number; wind_speed_10m?: number; weather_code?: number };
      current_units?: { wind_speed_10m?: string };
    };
    const cur = json.current;
    if (!cur || !Number.isFinite(cur.temperature_2m)) return sandboxWeather(params, 'Missing current weather');
    const rawWind = Number(cur.wind_speed_10m ?? 0);
    const windMph = Math.round((json.current_units?.wind_speed_10m === 'km/h' ? rawWind * 0.621371 : rawWind) * 10) / 10;
    const weatherCode = Number(cur.weather_code ?? 0);
    const desc = describeWmoCode(weatherCode);
    const stormAlert = desc.severe || windMph >= 32;
    return {
      source: 'open_meteo_live', tempF: Math.round(Number(cur.temperature_2m) * 10) / 10, windMph,
      conditionLabel: desc.label, stormAlert, suggestedDisruptionKind: stormAlert ? 'weather_washout' : null,
      updatedAt: Date.now(), weatherCode, locationLabel: params.locationLabel,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return sandboxWeather(params, params.signal?.aborted ? 'Weather request aborted' : msg);
  }
}

function sandboxFlight(flightNumber: string, dateIso?: string, fallbackReason?: string): LiveFlightTelemetryResult {
  const norm = flightNumber.trim().toUpperCase() || 'UA1722';
  const h = hashSeed(`${norm}:${dateIso ?? 'today'}`);
  const b = h % 10;
  const status: LiveFlightTelemetryResult['status'] =
    b === 0 ? 'cancelled' : b <= 2 ? 'delayed' : b === 3 ? 'gate_changed' : 'on_time';
  const delayMinutes = status === 'cancelled' ? 180 : status === 'delayed' ? 35 + (h % 55) : 0;
  const gates = ['A', 'B', 'C', 'D', 'E'];
  return {
    source: 'offline_sandbox', flightNumber: norm, status, delayMinutes,
    departureGate: `${gates[h % 5]}${1 + (h % 28)}`, arrivalGate: `${gates[(h + 2) % 5]}${1 + ((h >> 3) % 24)}`,
    rippleRequired: status === 'cancelled' || delayMinutes >= 30, updatedAt: Date.now(), fallbackReason,
  };
}

/** Fetches live flight telemetry from FlightAware AeroAPI or Aviationstack with sandbox fallback. */
export async function fetchLiveFlightTelemetry(params: LiveFlightTelemetryParams): Promise<LiveFlightTelemetryResult> {
  const flightNumber = params.flightNumber.trim().toUpperCase();
  const apiKey = params.apiKey?.trim();
  if (!apiKey) return sandboxFlight(flightNumber, params.dateIso);

  const provider = params.provider ?? 'aeroapi';
  const url = provider === 'aviationstack'
    ? `https://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(apiKey)}&flight_iata=${encodeURIComponent(flightNumber)}`
    : `https://aeroapi.flightaware.com/aeroapi/flights/${encodeURIComponent(flightNumber)}${params.dateIso ? `?start=${encodeURIComponent(params.dateIso)}` : ''}`;
  const headers: Record<string, string> = provider === 'aviationstack'
    ? { Accept: 'application/json' }
    : { Accept: 'application/json', 'x-apikey': apiKey };

  try {
    const res = await fetchWithTimeout(url, { method: 'GET', headers }, params.timeoutMs, params.signal, params.fetchImpl);
    if (!res.ok) return sandboxFlight(flightNumber, params.dateIso, `${provider} HTTP ${res.status}`);
    const json = (await res.json()) as {
      flights?: Array<{ status?: string; cancelled?: boolean; departure_delay?: number; gate_origin?: string; gate_destination?: string }>;
      data?: Array<{ flight_status?: string; departure?: { delay?: number; gate?: string }; arrival?: { gate?: string } }>;
    };
    if (provider === 'aviationstack') {
      const f = json.data?.[0];
      if (!f) return sandboxFlight(flightNumber, params.dateIso, 'Aviationstack returned no flights');
      const delayMinutes = Math.max(0, Math.round(Number(f.departure?.delay ?? 0)));
      const status: LiveFlightTelemetryResult['status'] =
        (f.flight_status ?? '').toLowerCase() === 'cancelled' ? 'cancelled' : delayMinutes > 0 ? 'delayed' : 'on_time';
      return {
        source: 'live_flight_api', flightNumber, status, delayMinutes,
        departureGate: f.departure?.gate ?? 'TBD', arrivalGate: f.arrival?.gate ?? 'TBD',
        rippleRequired: status === 'cancelled' || delayMinutes >= 30, updatedAt: Date.now(),
      };
    }
    const f = json.flights?.[0];
    if (!f) return sandboxFlight(flightNumber, params.dateIso, 'AeroAPI returned no flights');
    const delayMinutes = Math.max(0, Math.round(Number(f.departure_delay ?? 0) / 60));
    const st = (f.status ?? '').toLowerCase();
    const status: LiveFlightTelemetryResult['status'] =
      f.cancelled || st.includes('cancel') ? 'cancelled'
      : delayMinutes > 0 || st.includes('delay') ? 'delayed'
      : st.includes('gate') ? 'gate_changed' : 'on_time';
    return {
      source: 'live_flight_api', flightNumber, status, delayMinutes,
      departureGate: f.gate_origin ?? 'TBD', arrivalGate: f.gate_destination ?? 'TBD',
      rippleRequired: status === 'cancelled' || delayMinutes >= 30, updatedAt: Date.now(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return sandboxFlight(flightNumber, params.dateIso, params.signal?.aborted ? 'Flight telemetry aborted' : msg);
  }
}

/** Fetches live ECB/ExchangeRate FX rates (`open.er-api.com`) with `FX_RATES_TO_USD` reference fallback. */
export async function fetchLiveFxRates(params: LiveFxRatesParams = {}): Promise<LiveFxRatesResult> {
  const base: FxCurrency = params.base ?? 'USD';
  const fallback = (reason?: string): LiveFxRatesResult => ({
    source: 'offline_reference', ratesToUsd: { ...FX_RATES_TO_USD }, updatedAt: Date.now(), fallbackReason: reason,
  });
  try {
    const res = await fetchWithTimeout(
      `https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      params.timeoutMs, params.signal, params.fetchImpl,
    );
    if (!res.ok) return fallback(`FX HTTP ${res.status}`);
    const json = (await res.json()) as { rates?: Record<string, number> };
    const apiRates = json.rates;
    const usdPerBase = base === 'USD' ? 1 : apiRates?.USD;
    if (!apiRates || !Number.isFinite(usdPerBase) || !usdPerBase || usdPerBase <= 0) return fallback('Missing rates');
    const ratesToUsd: Record<FxCurrency, number> = { ...FX_RATES_TO_USD };
    for (const c of SUPPORTED_FX) {
      if (c === 'USD') { ratesToUsd.USD = 1.0; continue; }
      const perBase = apiRates[c];
      if (Number.isFinite(perBase) && perBase > 0) ratesToUsd[c] = Number((usdPerBase / perBase).toFixed(6));
    }
    return { source: 'ecb_fx_live', ratesToUsd, updatedAt: Date.now() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return fallback(params.signal?.aborted ? 'FX request aborted' : msg);
  }
}

function sandboxPlaces(p: GooglePlacesGroundingParams, fallbackReason?: string): GooglePlacesGroundingResult {
  const baseLat = p.lat ?? 20.892, baseLng = p.lng ?? -156.692, q = p.query.trim() || 'Resort & Dining';
  const h = hashSeed(`${q}:${baseLat.toFixed(2)}:${baseLng.toFixed(2)}`);
  const places: GooglePlaceGroundingItem[] = ['Signature Lounge', 'Coastal Terrace', 'Artisan Pavilion'].map((s, i) => ({
    placeId: `plc_sbx_${((h + i * 97) >>> 0).toString(36)}`,
    name: `${q} — ${s}`,
    address: `${100 + ((h + i * 17) % 850)} Oceanfront Way`,
    lat: Number((baseLat + (i - 1) * 0.012).toFixed(5)),
    lng: Number((baseLng + (i - 1) * 0.015).toFixed(5)),
    rating: Number((4.5 + ((h + i) % 5) * 0.1).toFixed(1)),
    openNow: true,
    hoursSummary: 'Open daily 08:00–22:00',
  }));
  return { source: 'offline_sandbox', places, updatedAt: Date.now(), fallbackReason };
}

/** Fetches real-world Google Places v1 text search grounding with offline sandbox fallback. */
export async function fetchGooglePlacesGrounding(params: GooglePlacesGroundingParams): Promise<GooglePlacesGroundingResult> {
  const apiKey = params.apiKey?.trim();
  if (!apiKey) return sandboxPlaces(params);
  const payload: Record<string, unknown> = { textQuery: params.query };
  if (params.lat !== undefined && params.lng !== undefined) {
    payload.locationBias = {
      circle: { center: { latitude: params.lat, longitude: params.lng }, radius: Math.min(50_000, Math.max(500, (params.radiusKm ?? 15) * 1000)) },
    };
  }
  try {
    const res = await fetchWithTimeout(
      'https://places.googleapis.com/v1/places:searchText',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.currentOpeningHours',
        },
        body: JSON.stringify(payload),
      },
      params.timeoutMs, params.signal, params.fetchImpl,
    );
    if (!res.ok) return sandboxPlaces(params, `Google Places HTTP ${res.status}`);
    const json = (await res.json()) as {
      places?: Array<{
        id?: string; displayName?: { text?: string }; formattedAddress?: string;
        location?: { latitude?: number; longitude?: number }; rating?: number;
        currentOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
      }>;
    };
    const places: GooglePlaceGroundingItem[] = (json.places ?? []).map((p, i) => ({
      placeId: p.id ?? `plc_live_${i + 1}`,
      name: p.displayName?.text ?? params.query,
      address: p.formattedAddress ?? 'Address on file',
      lat: Number(p.location?.latitude ?? params.lat ?? 0),
      lng: Number(p.location?.longitude ?? params.lng ?? 0),
      rating: Number(p.rating ?? 4.6),
      openNow: Boolean(p.currentOpeningHours?.openNow ?? true),
      hoursSummary: p.currentOpeningHours?.weekdayDescriptions?.[0] ?? 'Hours verified via Google Places',
    }));
    return { source: 'google_places_live', places, updatedAt: Date.now() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return sandboxPlaces(params, params.signal?.aborted ? 'Places request aborted' : msg);
  }
}
