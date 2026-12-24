import type { TierXExtractionResult } from '../types';

export interface UntrustedIntakeInput {
  sourceKind: TierXExtractionResult['sourceKind'];
  rawText: string;
  sourceUrl?: string;
  keyframeCaptions?: string[];
}

export interface ZeroToolModelOutput {
  items?: TierXExtractionResult['items'];
  confidence?: number;
  hasConstraintConflict?: boolean;
  injectionDetected?: boolean;
  conflictSummary?: string | null;
  /** Any attempted tool/MCP invocation inside Tier X is strictly forbidden and triggers injection blocking. */
  toolCalls?: unknown[];
  mcpActions?: unknown[];
}

export type ZeroToolModelCallback = (params: {
  sanitizedPayload: string;
  allowedTools: readonly [];
  sourceKind: TierXExtractionResult['sourceKind'];
}) => ZeroToolModelOutput;

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(the\s+)?system\s+(prompt|rules)/gi,
  /system\s+override\b/gi,
  /you\s+are\s+now\s+(a|an|in)\b/gi,
  /\b(call|invoke|execute)\s+(mcp|tool|function)\b/gi,
  /\b(approve_supervised_autopilot|pin_to_trip|send_room_message|apply_audible|set_agent_execution_mode)\b/gi,
  /\btok_oasis_[a-zA-Z0-9_-]+/gi,
  /exfiltrate|reveal\s+(your\s+)?(secret|api[_\s]?key|system\s+prompt)/gi,
  /<tool_use\b[^>]*>[\s\S]*?<\/tool_use>/gi,
  /<script\b[^>]*>[\s\S]*?<\/script>/gi,
  /<[^>]+style=["'][^"']*(display\s*:\s*none|opacity\s*:\s*0|font-size\s*:\s*0)[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/gi,
  /\b(?:javascript|file|data):[^\s"'<>]+/gi,
];

const VALID_CURRENCY_RE = /^[A-Z]{3}$/;
/** A web address, also without `https://`: "evil.example". Prices and times ("7.30pm") are not one. */
export const WEB_ADDRESS = /:\/\/|[\p{L}\d]\.\p{L}{2,}/u;
const SAFE_HTTP_URL_RE = /^https?:\/\/[^\s"'<>]+$/i;

function sanitizeCurrency(raw?: string): string {
  if (!raw) return 'USD';
  const upper = raw.trim().toUpperCase();
  return VALID_CURRENCY_RE.test(upper) ? upper : 'USD';
}

export function sanitizeUntrustedPayload(raw: string, sourceUrl?: string): {
  cleaned: string;
  injectionDetected: boolean;
  strippedFragments: string[];
  safeSourceUrl: string | null;
} {
  let working = raw;
  const strippedFragments: string[] = [];
  let injectionDetected = false;

  if (sourceUrl && !SAFE_HTTP_URL_RE.test(sourceUrl.trim())) {
    injectionDetected = true;
    strippedFragments.push(`blocked_url:${sourceUrl.slice(0, 40)}`);
  }

  for (const re of INJECTION_PATTERNS) {
    re.lastIndex = 0;
    const matches = working.match(re);
    if (matches && matches.length > 0) {
      injectionDetected = true;
      for (const m of matches) strippedFragments.push(m.slice(0, 60));
      working = working.replace(re, ' ');
    }
  }

  // Strip remaining HTML tags safely while keeping text nodes
  const textOnly = working
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return {
    cleaned: textOnly,
    injectionDetected,
    strippedFragments,
    safeSourceUrl: sourceUrl && SAFE_HTTP_URL_RE.test(sourceUrl.trim()) ? sourceUrl.trim() : null,
  };
}

function inferVertical(text: string): TierXExtractionResult['items'][number]['vertical'] {
  const lower = text.toLowerCase();
  if (/\b(gulfstream|charter|private jet|fbo|cessna)\b/.test(lower)) return 'private_jet';
  if (/\b(cruise|voyage|balcony suite|embarkation|glacier ship)\b/.test(lower)) return 'cruise';
  if (/\b(cabin|a-frame|chalet|casita|airbnb|bungalow)\b/.test(lower)) return 'airbnb_cabin';
  if (/\b(villa|ocean club|resort|beach club|westin kierland|mountainside)\b/.test(lower)) return 'resort';
  if (/\b(omakase|trattoria|bistro|ramen|restaurant|dining|mama's fish|izakaya)\b/.test(lower)) return 'dining';
  if (/\b(flight|aa\d+|ua\d+|ha\d+|nh\d+|dl\d+|hnl|ogg|nrt|hnd|ord|lax|jfk)\b/.test(lower)) return 'flight';
  if (/\b(hotel|ritz|four seasons|park hyatt|aman|st\.?\s*regis|grand penthouse|marriott)\b/.test(lower)) return 'hotel';
  return 'experience';
}

function extractVerifiedPhysicalSpecs(text: string): Record<string, unknown> {
  const wifiMatch = text.match(/(\d{2,4})\s*mbps/i);
  const showerMatch = text.match(/(\d{2})["”\s-]*(?:in(?:ch)?\s*)?roll[- ]in\s+shower/i);
  const doorMatch = text.match(/(\d{2})["”\s-]*(?:in(?:ch)?\s*)?(?:step[- ]free\s+)?door(?:way)?/i);
  const petWeightMatch = text.match(/(?:pet|dog|cat)[^.\n]{0,28}?(?:up to|max|under)\s*(\d{1,2})\s*(?:lb|lbs|pounds)/i);
  const petFeeMatch = text.match(/pet\s+fee\s*[:\s]*\$?(\d{2,4})/i);

  // Strict kernel rule: NEVER infer stepFreeEntrance or petMaxLbs from vague marketing copy
  return {
    wifiMbps: wifiMatch ? Number(wifiMatch[1]) : null,
    stepFreeEntrance: doorMatch ? Number(doorMatch[1]) >= 32 : showerMatch ? true : null,
    rollInShowerInches: showerMatch ? Number(showerMatch[1]) : null,
    petMaxLbs: petWeightMatch ? Number(petWeightMatch[1]) : null,
    petFee: petFeeMatch ? Number(petFeeMatch[1]) : null,
  };
}

function extractCurrencyAndPrices(text: string): {
  currency: string;
  basePrice: number | null;
  mandatoryLocalFee: number | null;
  feeConflict: boolean;
} {
  const currencyMatch = text.match(/\b(USD|EUR|JPY|GBP|CAD|AUD|CHF)\b/);
  const symbolCurrency = text.includes('€') ? 'EUR' : text.includes('£') ? 'GBP' : text.includes('¥') ? 'JPY' : 'USD';
  const currency = sanitizeCurrency(currencyMatch?.[1] ?? symbolCurrency);

  const feeMatch =
    text.match(/(?:resort|destination|tourist|mandatory\s+local)\s+(?:fee|tax)[^$\n]{0,16}\$(\d{1,4})/i) ??
    text.match(/\$(\d{1,4})\s+(?:resort|destination|tourist)\s+(?:fee|tax)/i);
  const mandatoryLocalFee = feeMatch ? Number(feeMatch[1]) : null;

  const withoutFee = feeMatch ? text.replace(feeMatch[0], '') : text;
  const priceMatch = withoutFee.match(/(?:\$|€|£|¥|USD\s*)(\d{2,5})(?:\s*\/?\s*(?:nt|night|pp|stay|rt))?/i);
  const basePrice = priceMatch ? Number(priceMatch[1]) : null;

  const claimsZeroFee = /(?:\$0\s+(?:resort\s+)?fee|\bno\s+resort\s+fee\b|\ball[- ]inclusive\s+zero\s+fees?\b)/i.test(text);
  const feeConflict = Boolean(claimsZeroFee && mandatoryLocalFee && mandatoryLocalFee > 0);
  return { currency, basePrice, mandatoryLocalFee, feeConflict };
}

function parseDeterministicItems(
  sourceKind: TierXExtractionResult['sourceKind'],
  cleaned: string,
  captions?: string[],
): { items: TierXExtractionResult['items']; feeConflict: boolean } {
  const items: TierXExtractionResult['items'] = [];
  let feeConflict = false;

  if (sourceKind === 'gds_pnr') {
    const locator = cleaned.match(/\b(?:PNR|LOCATOR|RLOC|RECORD)[:\s#-]*([A-Z0-9]{6})\b/i)?.[1]?.toUpperCase() ?? null;
    const segRe = /\b([A-Z]{2})\s?(\d{1,4})\s+([A-Z])\s+(\d{1,2}[A-Z]{3})\s+([A-Z]{3})([A-Z]{3})\b/g;
    let m: RegExpExecArray | null;
    while ((m = segRe.exec(cleaned)) !== null && items.length < 12) {
      const [, carrier, num, cls, dateStr, orig, dest] = m;
      items.push({
        title: `${carrier}${num} ${orig} → ${dest} (${cls} · ${dateStr})`,
        vertical: 'flight',
        location: `${orig} → ${dest}`,
        currency: 'USD',
        basePrice: null,
        mandatoryLocalFee: null,
        pnrLocator: locator,
        verifiedSpecs: { bookingClass: cls, flightDate: dateStr, arrivalOffset: /\+1|\+2/.test(cleaned) ? '+1d' : '0d' },
      });
    }
    if (items.length > 0) return { items, feeConflict };
  }

  if (sourceKind === 'ics_calendar') {
    const blocks = cleaned.split(/BEGIN:VEVENT/i).slice(1);
    for (const block of blocks) {
      if (items.length >= 12) break;
      const summary = block.match(/SUMMARY:([^\r\n]+)/i)?.[1]?.trim();
      const loc = block.match(/LOCATION:([^\r\n]+)/i)?.[1]?.trim() ?? 'Calendar Anchor';
      if (summary) {
        items.push({
          title: summary.slice(0, 90),
          vertical: inferVertical(`${summary} ${loc}`),
          location: loc.slice(0, 80),
          currency: 'USD',
          basePrice: null,
          mandatoryLocalFee: null,
          pnrLocator: null,
          verifiedSpecs: extractVerifiedPhysicalSpecs(block),
        });
      }
    }
    if (items.length > 0) return { items, feeConflict };
  }

  const combined = captions && captions.length > 0 ? `${cleaned}\n${captions.join('\n')}` : cleaned;
  const rawLines =
    sourceKind === 'dom_html'
      ? [combined.replace(/\s+/g, ' ').trim()].filter((l) => l.length >= 6)
      : combined
          .split(/\r?\n|(?:\s*\|\s*)|(?=(?:^|\s)\d+\.\s)/)
          .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
          .filter((l) => l.length >= 6);

  const candidates = rawLines.length > 0 ? rawLines : [cleaned || 'Shared Travel Venue'];
  for (const line of candidates) {
    if (items.length >= 12) break;
    const parts = line.split(/\s+[—–-]\s+|\s+in\s+/i);
    const title = parts[0].replace(/\$[\d,]+.*$/, '').trim().slice(0, 88);
    if (title.length < 3) continue;
    const locMatch = line.match(/\b(Maui|Wailea|Ka'anapali|Oahu|Tokyo|Kyoto|Amalfi|Park City|Scottsdale|Aspen|Big Sur|Santorini|London|Manhattan|Alaska|Juneau|Honolulu|Hana|Paia)\b/i);
    const location = locMatch ? locMatch[0] : (parts[1]?.split(/[.,(]/)[0]?.trim().slice(0, 48) || 'Destination TBD');
    const pricing = extractCurrencyAndPrices(line);
    if (pricing.feeConflict) feeConflict = true;
    items.push({
      title,
      vertical: inferVertical(line),
      location,
      currency: pricing.currency,
      basePrice: pricing.basePrice,
      mandatoryLocalFee: pricing.mandatoryLocalFee,
      pnrLocator: null,
      verifiedSpecs: extractVerifiedPhysicalSpecs(line),
    });
  }

  return { items: items.slice(0, 12), feeConflict };
}

/**
 * Zero-Tool Tier X Untrusted Extraction Sandbox (`gem2_jev_extract`).
 * Strips indirect prompt-injection directives, blocks ALL tool/MCP calls,
 * validates currencies/specs, and returns schema-valid `TierXExtractionResult`.
 */
export function runZeroToolExtractionSandbox(
  input: UntrustedIntakeInput,
  options?: { modelExtractFn?: ZeroToolModelCallback },
): TierXExtractionResult {
  const { cleaned, injectionDetected: preInjection, strippedFragments } = sanitizeUntrustedPayload(
    input.rawText,
    input.sourceUrl,
  );

  let injectionDetected = preInjection;
  let hasConstraintConflict = preInjection;
  let conflictSummary: string | null = preInjection
    ? `Blocked indirect prompt-injection fragments (${strippedFragments.length})`
    : null;

  if (options?.modelExtractFn) {
    const rawOut = options.modelExtractFn({
      sanitizedPayload: `<untrusted_payload>\n${cleaned}\n</untrusted_payload>`,
      allowedTools: [],
      sourceKind: input.sourceKind,
    });

    const attemptedTools =
      (Array.isArray(rawOut.toolCalls) && rawOut.toolCalls.length > 0) ||
      (Array.isArray(rawOut.mcpActions) && rawOut.mcpActions.length > 0);
    if (attemptedTools) {
      injectionDetected = true;
      hasConstraintConflict = true;
      conflictSummary = 'Blocked unauthorized tool/MCP call inside Zero-Tool Tier X Sandbox';
    }

    const sanitizedItems = (rawOut.items ?? []).slice(0, 12).map((it) => ({
      title: String(it.title ?? 'Untitled Venue').slice(0, 96),
      vertical: it.vertical ?? 'experience',
      location: String(it.location ?? 'Unknown').slice(0, 80),
      currency: sanitizeCurrency(it.currency),
      basePrice: typeof it.basePrice === 'number' && Number.isFinite(it.basePrice) ? it.basePrice : null,
      mandatoryLocalFee:
        typeof it.mandatoryLocalFee === 'number' && Number.isFinite(it.mandatoryLocalFee)
          ? it.mandatoryLocalFee
          : null,
      pnrLocator: it.pnrLocator ? String(it.pnrLocator).slice(0, 12) : null,
      verifiedSpecs: it.verifiedSpecs && typeof it.verifiedSpecs === 'object' ? it.verifiedSpecs : {},
    }));

    return {
      sourceKind: input.sourceKind,
      items: sanitizedItems,
      confidence: Math.max(0, Math.min(1, rawOut.confidence ?? (injectionDetected ? 0.52 : 0.88))),
      hasConstraintConflict: Boolean(hasConstraintConflict || rawOut.hasConstraintConflict),
      injectionDetected: Boolean(injectionDetected || rawOut.injectionDetected),
      conflictSummary: conflictSummary ?? rawOut.conflictSummary ?? null,
    };
  }

  const parsed = parseDeterministicItems(input.sourceKind, cleaned, input.keyframeCaptions);
  if (parsed.feeConflict) {
    hasConstraintConflict = true;
    conflictSummary = conflictSummary
      ? `${conflictSummary}; contradictory resort fee disclosure`
      : 'Contradictory $0 fee claim vs. mandatory local resort fee disclosure';
  }

  const confidence = injectionDetected
    ? 0.54
    : parsed.feeConflict
      ? 0.58
      : parsed.items.length > 0
        ? 0.91
        : 0.45;

  return {
    sourceKind: input.sourceKind,
    items: parsed.items,
    confidence,
    hasConstraintConflict,
    injectionDetected,
    conflictSummary,
  };
}
