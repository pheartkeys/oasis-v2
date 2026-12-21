const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_BITS = 256;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PasswordHashResult {
  hash: string;
  salt: string;
  iterations: number;
}

export function getWebCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('ISOMORPHIC_CRYPTO_UNAVAILABLE: Web Crypto API (globalThis.crypto.subtle) is required');
  }
  return c;
}

export function utf8ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(value);
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return copy;
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    for (let j = 0; j < chunk.length; j++) {
      binary += String.fromCharCode(chunk[j]);
    }
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return base64ToBytes(padded + '='.repeat(padLen));
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(length);
  getWebCrypto().getRandomValues(buf);
  return buf;
}

const SAFE_ALPHA = 'abcdefghjkmnpqrstuvwxyz';
const SAFE_ALNUM = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Generates random IDs guaranteed free of 13+ contiguous digits (safe against PAN heuristics). */
export function randomSafeId(prefix: string, bodyLen = 14): string {
  const bytes = randomBytes(bodyLen);
  let body = '';
  for (let i = 0; i < bodyLen; i++) {
    const alphabet = i % 3 === 0 ? SAFE_ALPHA : SAFE_ALNUM;
    body += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}_${body}`;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function assertValidEmail(email: string): string {
  const normalized = normalizeEmail(email);
  if (!EMAIL_REGEX.test(normalized)) {
    throw new Error(`AUTH_INVALID_EMAIL: "${email}" is not a valid email address`);
  }
  return normalized;
}

export function assertStrongPassword(password: string): void {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('AUTH_WEAK_PASSWORD: Password must be at least 8 characters long');
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('AUTH_WEAK_PASSWORD: Password must contain at least 1 letter and 1 number');
  }
}

export async function hashPasswordPbkdf2(
  password: string,
  saltB64?: string,
): Promise<PasswordHashResult> {
  const subtle = getWebCrypto().subtle;
  const saltBytes = saltB64 ? base64ToBytes(saltB64) : randomBytes(16);
  const resolvedSalt = saltB64 ?? bytesToBase64(saltBytes);
  const keyMaterial = await subtle.importKey('raw', utf8ToBytes(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: PBKDF2_ITERATIONS },
    keyMaterial,
    PBKDF2_HASH_BITS,
  );
  return {
    hash: bytesToBase64(new Uint8Array(bits)),
    salt: resolvedSalt,
    iterations: PBKDF2_ITERATIONS,
  };
}

export async function verifyPasswordPbkdf2(
  password: string,
  storedHash: string,
  saltB64: string,
): Promise<boolean> {
  try {
    const computed = await hashPasswordPbkdf2(password, saltB64);
    return constantTimeEqual(base64ToBytes(computed.hash), base64ToBytes(storedHash));
  } catch {
    return false;
  }
}

export async function importHmacKey(secret: string): Promise<CryptoKey> {
  return getWebCrypto().subtle.importKey(
    'raw',
    utf8ToBytes(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signHmacBase64Url(payload: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await getWebCrypto().subtle.sign('HMAC', key, utf8ToBytes(payload));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function verifyHmacBase64Url(
  payload: string,
  signatureB64Url: string,
  secret: string,
): Promise<boolean> {
  const expected = await signHmacBase64Url(payload, secret);
  return constantTimeEqual(utf8ToBytes(expected), utf8ToBytes(signatureB64Url));
}

export interface BrowserWebAuthnResult {
  usedBrowserApi: boolean;
  credentialId?: string;
  authenticatorData?: string;
  clientDataJSON?: string;
  signature?: string;
}

export async function tryBrowserPasskeyGet(
  challenge: string,
  rpId: string,
): Promise<BrowserWebAuthnResult> {
  const nav = globalThis.navigator as
    | { credentials?: { get?: (opts: unknown) => Promise<unknown> } }
    | undefined;
  if (!nav?.credentials || typeof nav.credentials.get !== 'function') {
    return { usedBrowserApi: false };
  }
  const cred = (await nav.credentials.get({
    publicKey: { challenge: utf8ToBytes(challenge), rpId, userVerification: 'preferred' },
  })) as
    | {
        id?: string;
        response?: {
          authenticatorData?: ArrayBuffer;
          clientDataJSON?: ArrayBuffer;
          signature?: ArrayBuffer;
        };
      }
    | null;
  if (!cred?.id) return { usedBrowserApi: false };
  return {
    usedBrowserApi: true,
    credentialId: cred.id,
    authenticatorData: cred.response?.authenticatorData
      ? bytesToBase64Url(new Uint8Array(cred.response.authenticatorData))
      : undefined,
    clientDataJSON: cred.response?.clientDataJSON
      ? bytesToBase64Url(new Uint8Array(cred.response.clientDataJSON))
      : undefined,
    signature: cred.response?.signature
      ? bytesToBase64Url(new Uint8Array(cred.response.signature))
      : undefined,
  };
}
