import {
  runZeroToolExtractionSandbox,
  sanitizeUntrustedPayload,
} from '../governance/untrustedSandbox';
import {
  EntityResolver,
  computeNameJaccardSimilarity,
} from '../intelligence/entityResolver';
import type { MosaicItem, TierXExtractionResult, TripSegment, Vertical } from '../types';
import type {
  ConnectedInboxAccount,
  InboundBookingEmail,
  ParsedInboundConfirmation,
} from './digitalLifeTypes';

const DEFAULT_INBOX_TIMEOUT_MS = 6000;
const CONFIRMATION_STOPWORDS = new Set([
  'CONFIRMED', 'DETAILS', 'SUMMARY', 'RECEIPT', 'BELOW', 'ABOVE',
  'EMAIL', 'NUMBER', 'PLEASE', 'THANKS', 'THANK', 'GUEST', 'STAY', 'BOOKING',
]);
const EMAIL_PREFIX_RE = /^(?:fwd?|re|confirmation|booking\s+confirmation|reservation\s+confirmed|itinerary)[:\s-]+/i;

const slugify = (raw: string, fallback = 'item'): string =>
  raw.toLowerCase().trim().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || fallback;

function addDaysIso(dateStr: string, offsetDays: number): string {
  const base = Date.parse(`${dateStr.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(base) ? new Date(base + offsetDays * 86_400_000).toISOString().slice(0, 10) : dateStr.slice(0, 10);
}

function mapToCatalogVertical(raw: string, text: string): Vertical {
  if (raw === 'resort' || raw === 'hotel' || raw === 'cruise' || raw === 'private_jet' || raw === 'airbnb_cabin' || raw === 'experience') return raw;
  if (raw === 'flight') return 'private_jet';
  const lower = text.toLowerCase();
  if (/\b(villa|ocean club|resort|beach club)\b/.test(lower)) return 'resort';
  if (/\b(cabin|chalet|bungalow|airbnb)\b/.test(lower)) return 'airbnb_cabin';
  if (/\b(cruise|voyage)\b/.test(lower)) return 'cruise';
  if (/\b(restaurant|dining|dinner|lunch|omakase|bistro|fish house|trattoria|table for)\b/.test(lower)) return 'experience';
  if (/\b(hotel|inn|suites|ritz|four seasons|hyatt|marriott|westin|andaz)\b/.test(lower)) return 'hotel';
  return 'experience';
}

function extractConfirmationCode(text: string): string | null {
  const re = /\b(?:confirmation(?:\s+(?:code|number|no\.?|#))?|record\s+locator|pnr|booking\s+(?:ref|code|reference)|res(?:ervation)?\s*(?:code|number|#))[:#\s-]+([A-Z0-9-]{5,12})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const candidate = match[1].toUpperCase();
    if (!CONFIRMATION_STOPWORDS.has(candidate) && (/\d/.test(candidate) || /^[A-Z]{6}$/.test(candidate))) return candidate;
  }
  return null;
}

function extractDateRange(text: string, vertical: Vertical, receivedAt: number): { checkIn: string; checkOut: string } {
  const isoDates = Array.from(text.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)).map((m) => m[1]);
  const checkInMatch = text.match(/check[- ]?in[:\s]+(20\d{2}-\d{2}-\d{2})/i)?.[1];
  const checkOutMatch = text.match(/check[- ]?out[:\s]+(20\d{2}-\d{2}-\d{2})/i)?.[1];
  if (checkInMatch) {
    return { checkIn: checkInMatch, checkOut: checkOutMatch ?? (vertical === 'experience' ? checkInMatch : addDaysIso(checkInMatch, 1)) };
  }
  if (isoDates.length >= 2) return { checkIn: isoDates[0], checkOut: isoDates[1] >= isoDates[0] ? isoDates[1] : isoDates[0] };
  if (isoDates.length === 1) return { checkIn: isoDates[0], checkOut: vertical === 'experience' ? isoDates[0] : addDaysIso(isoDates[0], 1) };
  const fallback = new Date(Number.isFinite(receivedAt) ? receivedAt : Date.now()).toISOString().slice(0, 10);
  return { checkIn: fallback, checkOut: vertical === 'experience' ? fallback : addDaysIso(fallback, 2) };
}

function extractTotalUsd(text: string): number {
  const totalRe = /(?:grand\s+total|total\s+(?:due|charged|paid|price|amount|usd)|amount\s+(?:paid|charged)|total)[:\s]*(?:USD\s*)?\$\s*([0-9][0-9,]*(?:\.[0-9]{2})?)/i;
  const raw = text.match(totalRe)?.[1] ?? text.match(/\$\s*([0-9][0-9,]*(?:\.[0-9]{2})?)/)?.[1];
  const val = raw ? Number(raw.replace(/,/g, '')) : 0;
  return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : 0;
}

function cleanEmailTitle(raw: string): string {
  let title = raw.trim();
  while (EMAIL_PREFIX_RE.test(title)) title = title.replace(EMAIL_PREFIX_RE, '').trim();
  return title.replace(/\s*\((?:conf|code|#).*?\)\s*$/i, '').replace(/\s*[-—–]\s*[A-Z0-9]{5,10}$/, '').trim().slice(0, 96);
}

function extractVenueAndLocation(
  subjectClean: string,
  bodyClean: string,
  sandboxItem: TierXExtractionResult['items'][number] | undefined,
): { title: string; location: string } {
  const stopLookahead = '(?=\\s{2,}|\\s+(?:location|address|check[- ]?in|check[- ]?out|date|confirmation|conf|total|guests?)\\s*:|$)';
  const labeledVenue = bodyClean.match(new RegExp(`\\b(?:property|hotel|resort|venue|restaurant|dining)\\s*:\\s*([^\\n|]+?)${stopLookahead}`, 'i'))?.[1]?.trim();
  const labeledLoc = bodyClean.match(new RegExp(`\\b(?:location|city|address|destination)\\s*:\\s*([^\\n|]+?)${stopLookahead}`, 'i'))?.[1]?.trim();
  const title = (labeledVenue || cleanEmailTitle(subjectClean) || sandboxItem?.title || 'Confirmed Reservation').replace(/\s+/g, ' ').trim().slice(0, 96);
  const locFallback = sandboxItem?.location && sandboxItem.location !== 'Destination TBD' ? sandboxItem.location : '';
  const cityMatch = `${subjectClean} ${bodyClean}`.match(/\b(Maui|Wailea|Ka'anapali|Paia|Honolulu|Oahu|Tokyo|Kyoto|Amalfi|Park City|Scottsdale|Aspen|Big Sur|Santorini|London|Manhattan|Juneau|Alaska)\b/i)?.[1];
  return { title, location: (labeledLoc || locFallback || cityMatch || 'Destination TBD').slice(0, 64) };
}

function buildCandidateMosaicItem(id: string, title: string, vertical: Vertical, location: string, totalUsd: number, lat: number, lng: number): MosaicItem {
  return {
    id, title, vertical, ring: 2, location, region: location, price: totalUsd, effectiveCost: totalUsd,
    mandatoryLocalFee: 0, rating: 4.5, durationHours: 24, avgTempF: 75, distanceToCenterMi: 1, basePriority: 0.5,
    goalTags: [], perkBadges: ['Inbound Email'], summary: `Parsed from inbound confirmation email: ${title}`,
    imageUrl: '', galleryUrls: [], panoramaUrl: '', fallbackGradient: 'linear-gradient(135deg, #7fd3d8, #bfe6dc)', dateFlexCurve: [],
    miniMap: { lat, lng, anchorX: 0.5, anchorY: 0.5, centerLabel: location, walkMin: 5, transitMin: 10, driveMin: 10, pois: [] },
    traitPhysics: { wifiMbps: 0, workspaceType: 'lounge_only', stepFreeEntry: false, stepFreeDoorWidthIn: 0, rollInShower: false, showerClearanceIn: 0, elevatorWidthIn: 0, cabinPetMaxLbs: 0, cabinPetQuotaRemaining: 0 },
    floorplan: { schemaKind: 'floorplan', title, viewBox: '0 0 100 100', outlinePath: '', zones: [] }, hotspots: [],
    specs: { maxGuests: 2, bedrooms: 1, sqft: 0, directFlight: false, refundable: true, style: 'Confirmed', conciergeName: '', conciergePhone: '', qrPassCode: '', localTaxiAddress: location, tiers: [] },
  };
}

function decodeBase64Url(encoded: string): string {
  try {
    return atob(encoded.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encoded.length / 4) * 4, '='));
  } catch {
    return '';
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, fetchImpl: typeof fetch, timeoutMs = DEFAULT_INBOX_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetchImpl(url, { ...init, signal: controller.signal }); } finally { clearTimeout(timer); }
}

/** Builds a room-scoped inbound forwarding webhook address (`trips+<sanitized>@<domain>`). */
export function buildForwardingWebhookAddress(roomId: string, domain = 'intake.oasis.travel'): string {
  return `trips+${slugify(roomId, 'room')}@${domain.trim().toLowerCase() || 'intake.oasis.travel'}`;
}

/**
 * Parses an untrusted inbound booking email strictly through Layer 3's Zero-Tool Tier X
 * `untrustedSandbox.ts` and deduplicates against `existingCatalog` via `EntityResolver`.
 */
export function parseInboundConfirmationEmail(params: {
  tripId: string;
  email: InboundBookingEmail;
  existingCatalog: readonly MosaicItem[];
}): ParsedInboundConfirmation {
  const { tripId, email, existingCatalog } = params;
  const subjectSanitized = sanitizeUntrustedPayload(email.subject);
  const bodySanitized = sanitizeUntrustedPayload(email.rawBody);

  const sourceKind: TierXExtractionResult['sourceKind'] = /BEGIN:VEVENT/i.test(bodySanitized.cleaned)
    ? 'ics_calendar'
    : /\b(?:PNR|RLOC|RECORD\s+LOCATOR)[:\s#-]*[A-Z0-9]{6}\b/i.test(bodySanitized.cleaned)
      ? 'gds_pnr'
      : 'vendor_message';

  const sandboxResult = runZeroToolExtractionSandbox({ sourceKind, rawText: `${email.subject}\n${email.rawBody}` });
  const strippedDirectives = Array.from(new Set([...subjectSanitized.strippedFragments, ...bodySanitized.strippedFragments]));
  const injectionDetected = subjectSanitized.injectionDetected || bodySanitized.injectionDetected || sandboxResult.injectionDetected;

  const combinedClean = `${subjectSanitized.cleaned}\n${bodySanitized.cleaned}`;
  const sandboxItem = sandboxResult.items[0];
  const { title, location } = extractVenueAndLocation(subjectSanitized.cleaned, bodySanitized.cleaned, sandboxItem);
  const vertical = mapToCatalogVertical(sandboxItem?.vertical ?? '', `${title} ${bodySanitized.cleaned}`);
  const confirmationCode = extractConfirmationCode(combinedClean) ?? sandboxItem?.pnrLocator ?? null;
  const { checkIn, checkOut } = extractDateRange(combinedClean, vertical, email.receivedAt);
  const totalUsd = extractTotalUsd(combinedClean) || (sandboxItem?.basePrice ?? 0);

  const resolver = new EntityResolver();
  for (const existing of existingCatalog) resolver.ingest(existing, { source: 'catalog' });

  const hintMatch = existingCatalog.find((existing) => computeNameJaccardSimilarity(existing.title, title) >= 0.78);
  const safeEmailId = slugify(email.id, 'email');
  const candidate = buildCandidateMosaicItem(
    `inbox_${safeEmailId}`, title, vertical, location, totalUsd,
    hintMatch?.miniMap.lat ?? 89.9, hintMatch?.miniMap.lng ?? 179.9,
  );
  const mergeResult = resolver.ingest(candidate, { source: 'omnichannel_share' });
  const canonicalItemId = mergeResult.canonicalId;
  const deduplicatedAgainstItemId = mergeResult.merged ? mergeResult.canonicalId : null;
  const matchedCatalog = hintMatch?.id === canonicalItemId ? hintMatch : existingCatalog.find((it) => it.id === canonicalItemId);

  const segment: TripSegment = {
    id: `seg-inbox-${safeEmailId}`, tripId, itemId: canonicalItemId,
    title: matchedCatalog?.title ?? title, vertical: matchedCatalog?.vertical ?? vertical,
    ring: matchedCatalog?.ring ?? 2, location: matchedCatalog?.location ?? location,
    checkIn, checkOut, guests: 2, price: totalUsd, effectiveCost: totalUsd,
    selectedTierName: confirmationCode ? `Confirmed (${confirmationCode})` : 'Confirmed Inbound Booking',
    refundable: matchedCatalog?.specs.refundable ?? true, pinnedAt: email.receivedAt,
  };

  return {
    emailId: email.id, tripId, canonicalItemId, title: segment.title, vertical: segment.vertical,
    location: segment.location, confirmationCode, checkIn, checkOut, totalUsd,
    injectionDetected, strippedDirectives, deduplicatedAgainstItemId, segment,
  };
}

function buildSandboxInboundEmails(provider: ConnectedInboxAccount['provider'], existingCatalog: readonly MosaicItem[]): InboundBookingEmail[] {
  const mauiLodging = existingCatalog.find(
    (item) => (item.vertical === 'resort' || item.vertical === 'hotel') && /maui|wailea|ka'anapali|napili/i.test(`${item.title} ${item.location}`),
  );
  const hotelName = mauiLodging?.title ?? "Marriott's Maui Ocean Club";
  const hotelLoc = mauiLodging?.location ?? "Ka'anapali, Maui";
  const baseTs = Date.UTC(2026, 6, 1, 14, 0, 0);

  return [
    {
      id: 'sbx-maui-hotel-01', from: 'reservations@marriott-bonvoy.example',
      subject: `Booking confirmation: ${hotelName}`,
      rawBody: `Thank you for reserving.\nProperty: ${hotelName}\nLocation: ${hotelLoc}\nConfirmation Code: OAS84921\nCheck-in: 2027-07-12\nCheck-out: 2027-07-17\nTotal: $2,840.00 USD`,
      receivedAt: baseTs, provider,
    },
    {
      id: 'sbx-maui-dining-02', from: 'concierge@mamasfishhouse.example',
      subject: "Reservation confirmed: Mama's Fish House",
      rawBody: "Your oceanfront dinner table is confirmed.\nRestaurant: Mama's Fish House\nLocation: Paia, Maui\nConfirmation Code: MAMA3041\nDate: 2027-07-14\nTotal: $380.00 USD",
      receivedAt: baseTs + 3600_000, provider,
    },
  ];
}

async function fetchLiveInboxEmails(
  account: ConnectedInboxAccount,
  oauthAccessToken: string,
  fetchImpl: typeof fetch,
): Promise<{ emails: InboundBookingEmail[]; rawScannedCount: number }> {
  const headers = { Authorization: `Bearer ${oauthAccessToken}`, Accept: 'application/json' };
  if (account.provider === 'gmail') {
    const res = await fetchWithTimeout('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=confirmation+OR+reservation+OR+itinerary', { method: 'GET', headers }, fetchImpl);
    if (!res.ok) throw new Error(`Gmail HTTP ${res.status}`);
    const data = (await res.json()) as { messages?: Array<{ id: string; snippet?: string; payload?: { headers?: Array<{ name?: string; value?: string }>; body?: { data?: string } } }> };
    const msgs = data.messages ?? [];
    const emails: InboundBookingEmail[] = [];
    for (const msg of msgs.slice(0, 5)) {
      let detail = msg;
      if (!msg.payload && !msg.snippet) {
        const dRes = await fetchWithTimeout(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msg.id)}?format=full`, { method: 'GET', headers }, fetchImpl);
        if (!dRes.ok) continue;
        detail = (await dRes.json()) as typeof msg;
      }
      const hdrs = detail.payload?.headers ?? [];
      const subject = hdrs.find((h) => h.name?.toLowerCase() === 'subject')?.value ?? 'Booking confirmation';
      const from = hdrs.find((h) => h.name?.toLowerCase() === 'from')?.value ?? 'unknown@sender.example';
      const bodyData = detail.payload?.body?.data ? decodeBase64Url(detail.payload.body.data) : '';
      emails.push({ id: detail.id, from, subject, rawBody: bodyData || detail.snippet || '', receivedAt: Date.now(), provider: 'gmail' });
    }
    return { emails, rawScannedCount: msgs.length };
  }

  const res = await fetchWithTimeout('https://graph.microsoft.com/v1.0/me/messages?$top=10&$search="confirmation OR reservation"', { method: 'GET', headers }, fetchImpl);
  if (!res.ok) throw new Error(`Graph HTTP ${res.status}`);
  const data = (await res.json()) as { value?: Array<{ id?: string; subject?: string; from?: { emailAddress?: { address?: string } }; body?: { content?: string }; bodyPreview?: string; receivedDateTime?: string }> };
  const msgs = data.value ?? [];
  return {
    rawScannedCount: msgs.length,
    emails: msgs.map((m, idx) => ({
      id: m.id ?? `outlook-${idx + 1}`,
      from: m.from?.emailAddress?.address ?? 'unknown@sender.example',
      subject: m.subject ?? 'Booking confirmation',
      rawBody: m.body?.content ?? m.bodyPreview ?? '',
      receivedAt: m.receivedDateTime ? Date.parse(m.receivedDateTime) || Date.now() : Date.now(),
      provider: 'outlook',
    })),
  };
}

/**
 * Syncs a connected Gmail/Outlook inbox via live OAuth API when `oauthAccessToken` is supplied
 * (with timeout & safe fallback), or returns deterministic sandbox confirmations parsed through Tier X.
 */
export async function syncConnectedInbox(params: {
  tripId: string;
  account: ConnectedInboxAccount;
  oauthAccessToken?: string;
  existingCatalog: readonly MosaicItem[];
  fetchImpl?: typeof fetch;
}): Promise<{ mode: 'live_api' | 'sandbox_deterministic'; confirmations: ParsedInboundConfirmation[]; rawScannedCount: number }> {
  const { tripId, account, oauthAccessToken, existingCatalog, fetchImpl = fetch } = params;
  if (oauthAccessToken && account.provider !== 'forwarding_webhook') {
    try {
      const live = await fetchLiveInboxEmails(account, oauthAccessToken, fetchImpl);
      return {
        mode: 'live_api',
        confirmations: live.emails.map((email) => parseInboundConfirmationEmail({ tripId, email, existingCatalog })),
        rawScannedCount: live.rawScannedCount,
      };
    } catch {
      // Safe deterministic fallback if live inbox API times out or fails
    }
  }
  const sandboxEmails = buildSandboxInboundEmails(account.provider, existingCatalog);
  return {
    mode: 'sandbox_deterministic',
    confirmations: sandboxEmails.map((email) => parseInboundConfirmationEmail({ tripId, email, existingCatalog })),
    rawScannedCount: sandboxEmails.length,
  };
}
