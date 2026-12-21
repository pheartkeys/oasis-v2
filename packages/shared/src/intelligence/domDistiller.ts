import {
  runZeroToolExtractionSandbox,
  sanitizeUntrustedPayload,
} from '../governance/untrustedSandbox';
import type { SubTriggerId } from '../types';
import type { DistilledDomPayload } from './intelligenceTypes';

const MAX_DISTILLED_TOKENS = 900;
const MAX_DISTILLED_CHARS = MAX_DISTILLED_TOKENS * 4;

const WAF_CAPTCHA_SIGNATURES: ReadonlyArray<[RegExp, string]> = [
  [/cf-turnstile|challenges\.cloudflare\.com/i, 'cloudflare_turnstile'],
  [/g-recaptcha|www\.google\.com\/recaptcha/i, 'google_recaptcha'],
  [/h-captcha|hcaptcha\.com/i, 'hcaptcha'],
  [/verify\s+you\s+are\s+(a\s+)?human|are\s+you\s+a\s+robot|access\s+denied.*captcha/i, 'generic_bot_captcha'],
  [/px-captcha|perimeterx|datadome/i, 'waf_bot_challenge'],
];

const HIGH_SIGNAL_LINE_RE =
  /(\$|€|£|¥|resort\s+fee|destination\s+fee|tourist\s+tax|mandatory|cancel|refund|roll[- ]in|step[- ]free|doorway|wheelchair|elevator|pet|dog|lbs?|mbps|wi-?fi|check[- ]in|villa|points|waitlist|available|sold\s+out)/i;

function extractJsonLdBlocks(rawHtml: string): string[] {
  const blocks: string[] = [];
  const re = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawHtml)) !== null && blocks.length < 3) {
    const body = m[1].trim();
    if (!body) continue;
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      const compact = {
        '@type': parsed['@type'],
        name: parsed.name,
        priceRange: parsed.priceRange,
        address: parsed.address,
        amenityFeature: Array.isArray(parsed.amenityFeature) ? parsed.amenityFeature.slice(0, 6) : undefined,
        offers: parsed.offers,
      };
      blocks.push(JSON.stringify(compact));
    } catch {
      blocks.push(body.slice(0, 420));
    }
  }
  return blocks;
}

export function detectWafCaptchaChallenge(rawHtml: string): {
  requiresHumanAssist: boolean;
  wafSignature: string | null;
} {
  for (const [re, sig] of WAF_CAPTCHA_SIGNATURES) {
    if (re.test(rawHtml)) {
      return { requiresHumanAssist: true, wafSignature: sig };
    }
  }
  return { requiresHumanAssist: false, wafSignature: null };
}

/**
 * Low-Token DOM Distiller for Sandboxed Scout Workbot:
 *  - Strips noisy 40 KB+ HTML (scripts, styles, SVGs, nav/footer boilerplate) into a
 *    `<= 900`-token high-signal payload (JSON-LD + fee disclosures + `subTriggers[]` specs).
 *  - Detects WAF/CAPTCHA challenges cleanly (`requiresHumanAssist: true`, never attempting evasion).
 *  - Routes every distilled payload through Layer 3's Zero-Tool `Tier X` `untrustedSandbox.ts`!
 */
export function distillRawHtmlForScout(params: {
  rawHtml: string;
  sourceUrl: string;
  subTriggers?: readonly SubTriggerId[];
}): DistilledDomPayload {
  const { rawHtml, sourceUrl, subTriggers = [] } = params;
  const rawBytes = rawHtml.length;

  const waf = detectWafCaptchaChallenge(rawHtml);
  const jsonLdBlocks = extractJsonLdBlocks(rawHtml);

  // Extract <title> and <h1> for venue anchor
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
  const h1Match = rawHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '').trim() ?? '';

  // Strip noisy non-content elements (preserving visible fee/spec text nodes while removing hidden injection styles)
  const stripped = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '\n')
    .replace(/<(nav|footer|header|aside|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

  const extraFocusTerms: string[] = [];
  if (subTriggers.includes('powered_mobility_aid') || subTriggers.includes('manual_wheelchair_or_step_free')) {
    extraFocusTerms.push('roll-in', 'step-free', 'door', 'elevator', 'ada');
  }
  if (subTriggers.includes('in_cabin_pet')) extraFocusTerms.push('pet', 'lbs', 'cabin', 'quota');
  if (subTriggers.includes('remote_work_calls')) extraFocusTerms.push('mbps', 'wifi', 'desk', 'quiet');

  const signalLines: string[] = [];
  const seen = new Set<string>();
  for (const rawLine of stripped.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (line.length < 4 || line.length > 260) continue;
    const lower = line.toLowerCase();
    const relevant =
      HIGH_SIGNAL_LINE_RE.test(line) ||
      extraFocusTerms.some((term) => lower.includes(term));
    if (relevant && !seen.has(lower)) {
      seen.add(lower);
      signalLines.push(line);
      if (signalLines.length >= 24) break;
    }
  }

  const parts = [
    h1Match || titleMatch ? `Venue: ${h1Match || titleMatch}` : '',
    jsonLdBlocks.length > 0 ? `JSON-LD: ${jsonLdBlocks.join(' | ')}` : '',
    signalLines.length > 0 ? `Evidence:\n${signalLines.join('\n')}` : '',
  ].filter(Boolean);

  // Strictly enforce <= 900 tokens (<= 3,600 chars)
  const distilledText = parts.join('\n').slice(0, MAX_DISTILLED_CHARS);
  const estimatedTokens = Math.ceil(distilledText.length / 4);

  // Scan full raw HTML for hidden injection directives before routing distilled text through Zero-Tool Tier X Sandbox
  const rawScan = sanitizeUntrustedPayload(rawHtml, sourceUrl);
  const baseExtraction = runZeroToolExtractionSandbox({
    sourceKind: 'dom_html',
    rawText: distilledText,
    sourceUrl,
  });
  const extraction = rawScan.injectionDetected
    ? {
        ...baseExtraction,
        injectionDetected: true,
        hasConstraintConflict: true,
        conflictSummary:
          baseExtraction.conflictSummary ??
          `Blocked indirect prompt-injection fragments (${rawScan.strippedFragments.length})`,
      }
    : baseExtraction;

  return {
    sourceUrl,
    rawBytes,
    distilledText,
    estimatedTokens,
    jsonLdCount: jsonLdBlocks.length,
    requiresHumanAssist: waf.requiresHumanAssist,
    wafSignature: waf.wafSignature,
    extraction,
  };
}
