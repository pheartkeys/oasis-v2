export class CloudWorkerSecurityError extends Error {
  public readonly statusCode = 403;
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'CloudWorkerSecurityError';
    this.code = code;
  }
}

const UNSAFE_RAW_SCHEME_RE = /^\s*(?:file|javascript|data|about|vbscript|blob|ftp):/i;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ADMIN_PATH_RE = /\/(?:wp-)?admin(?:\/|$)/i;
const PAYMENT_PATH_RE = /\/(?:checkout|pay|payment|payments|billing|order|orders|confirm-order)(?:\/|$|[-_])/i;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SECRET_KV_RE =
  /\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|passphrase|cvv|cvc)\s*([:=])\s*(?:"[^"]*"|'[^']*'|[^\s,&;}\]]+)/gi;
const AUTH_HEADER_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const SECRET_PREFIX_RE =
  /\b(?:sk_live_[A-Za-z0-9]{8,}|sk_test_[A-Za-z0-9]{8,}|rk_live_[A-Za-z0-9]{8,}|rk_test_[A-Za-z0-9]{8,}|sk-[A-Za-z0-9_-]{10,}|AIza[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{8,}|duffel_(?:live|test)_[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})\b/g;
const PAN_14_19_RE = /(?<!\d)(?:\d[ -]?){13,18}\d(?!\d)/g;
const PAN_13_CARD_RE = /(?<!\d)[2-6](?:[ -]?\d){12}(?!\d)/g;

function isPrivateIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function isRestrictedHost(rawHostname: string): boolean {
  const host = rawHostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host || /^(?:0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  if (
    host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
    host.endsWith('.internal') || host === 'admin' || host.startsWith('admin.')
  ) return true;

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) return isPrivateIpv4Octets(Number(ipv4[1]), Number(ipv4[2]), Number(ipv4[3]), Number(ipv4[4]));

  if (host.includes(':')) {
    if (host === '::1' || host === '::' || /^0+(?::0+)*:0*1$/.test(host)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(host) || /^f[cd][0-9a-f]{2}:/.test(host)) return true;
    const mappedDotted = host.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (mappedDotted) return isPrivateIpv4Octets(Number(mappedDotted[1]), Number(mappedDotted[2]), Number(mappedDotted[3]), Number(mappedDotted[4]));
    const mappedHex = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isPrivateIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
    }
  }
  return false;
}

function isPaymentCheckoutTarget(parsed: URL): boolean {
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'stripe.com' || host.endsWith('.stripe.com') || host.includes('braintree') || host.startsWith('checkout.') || host.includes('.checkout.')) {
    return true;
  }
  return PAYMENT_PATH_RE.test(parsed.pathname);
}

/** Validates cloud worker URLs against SSRF, local file/script schemes, admin endpoints, and payment mutations. */
export function assertSafeCloudWorkerUrl(rawUrl: string, method = 'GET'): URL {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new CloudWorkerSecurityError('INVALID_URL', 'Cloud worker URL must be a non-empty string');
  }
  const trimmed = rawUrl.trim();
  if (UNSAFE_RAW_SCHEME_RE.test(trimmed)) {
    throw new CloudWorkerSecurityError('BLOCKED_SCHEME', `Blocked unsafe URL scheme in "${trimmed.slice(0, 32)}"`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new CloudWorkerSecurityError('INVALID_URL', 'Malformed URL syntax');
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new CloudWorkerSecurityError('BLOCKED_SCHEME', `Blocked unsupported protocol: ${protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new CloudWorkerSecurityError('BLOCKED_CREDENTIALS', 'Embedded URL credentials are forbidden');
  }
  if (isRestrictedHost(parsed.hostname)) {
    throw new CloudWorkerSecurityError('BLOCKED_HOST', `Blocked loopback, private RFC1918, or admin host: ${parsed.hostname}`);
  }
  if (ADMIN_PATH_RE.test(parsed.pathname)) {
    throw new CloudWorkerSecurityError('BLOCKED_ADMIN_PATH', `Blocked restricted admin path: ${parsed.pathname}`);
  }
  const upperMethod = (method || 'GET').trim().toUpperCase();
  if (MUTATING_METHODS.has(upperMethod) && isPaymentCheckoutTarget(parsed)) {
    throw new CloudWorkerSecurityError('BLOCKED_PAYMENT_MUTATION', `Blocked ${upperMethod} payment target (${parsed.hostname}${parsed.pathname})`);
  }
  return parsed;
}

/** Scrubs passwords, API tokens, Authorization headers, and 13-19 digit PANs from worker output. */
export function assertNoCredentialLeakInOutput(text: string, secrets?: readonly string[]): string {
  if (!text) return text;
  let scrubbed = text;
  if (secrets && secrets.length > 0) {
    const ordered = [...secrets].filter((s) => typeof s === 'string' && s.length >= 4).sort((a, b) => b.length - a.length);
    for (const secret of ordered) {
      scrubbed = scrubbed.replace(new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '[REDACTED_SECRET]');
    }
  }
  scrubbed = scrubbed.replace(SECRET_KV_RE, '$1$2[REDACTED]').replace(AUTH_HEADER_RE, '$1 [REDACTED]').replace(SECRET_PREFIX_RE, '[REDACTED_TOKEN]');
  const uuids: string[] = [];
  scrubbed = scrubbed.replace(UUID_RE, (m) => { uuids.push(m); return `__OASIS_UUID_${uuids.length - 1}__`; });
  scrubbed = scrubbed.replace(PAN_14_19_RE, '[REDACTED_PAN]').replace(PAN_13_CARD_RE, '[REDACTED_PAN]');
  return scrubbed.replace(/__OASIS_UUID_(\d+)__/g, (_m, idx) => uuids[Number(idx)] ?? '');
}
