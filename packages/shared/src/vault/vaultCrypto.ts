import { mintOpaquePaymentToken } from '../types/privacy';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  getWebCrypto,
  randomBytes,
  randomSafeId,
  utf8ToBytes,
} from '../auth/cryptoHelpers';
import type {
  EncryptedVaultEnvelope,
  TokenizeCardInput,
  VaultCardBrand,
  VaultCardItem,
  VaultItem,
} from './vaultTypes';

export const VAULT_PBKDF2_ITERATIONS = 100_000;
export const REDACTED_VAULT_SECRET = '[REDACTED_VAULT_SECRET]';

const FORBIDDEN_PCI_KEYS = new Set([
  'pan',
  'rawpan',
  'cardnumber',
  'rawcardnumber',
  'cardnum',
  'primaryaccountnumber',
  'cvv',
  'cvv2',
  'cvc',
  'cvc2',
  'cid',
  'securitycode',
  'cardsecuritycode',
  'rawcvv',
]);

const TIMESTAMP_KEYS = new Set(['createdAt', 'updatedAt', 'issuedAt', 'expiresAt']);
const RAW_PAN_IN_STRING_REGEX = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const LABELED_CVV_REGEX = /\b(?:cvv2?|cvc2?|security\s*code|cid)\s*[:=#-]?\s*\d{3,4}\b/gi;

function normalizeKeyName(key: string): string {
  return key.toLowerCase().replace(/[_-\s]/g, '');
}

function hasRawPanDigits(value: string): boolean {
  RAW_PAN_IN_STRING_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = RAW_PAN_IN_STRING_REGEX.exec(value)) !== null) {
    const digitsOnly = match[0].replace(/\D/g, '');
    if (digitsOnly.length >= 13 && digitsOnly.length <= 19) {
      return true;
    }
  }
  return false;
}

/**
 * Recursively inspects any object, array, or string and throws `PCI_VIOLATION`
 * if a raw 13–19 digit PAN (including spaced/hyphenated) or CVV/CVC field is present.
 */
export function assertNoRawPanOrCvv(payload: unknown): void {
  const seen = new WeakSet<object>();

  const walk = (node: unknown, path: string, keyName?: string): void => {
    if (node === null || node === undefined) return;
    if (typeof node === 'string') {
      if (hasRawPanDigits(node)) {
        throw new Error(`PCI_VIOLATION: Raw card PAN digits detected at "${path}"`);
      }
      return;
    }
    if (typeof node === 'number') {
      if (keyName && TIMESTAMP_KEYS.has(keyName)) return;
      const asStr = String(Math.trunc(Math.abs(node)));
      if (asStr.length >= 13 && asStr.length <= 19) {
        throw new Error(`PCI_VIOLATION: Numeric raw card PAN detected at "${path}"`);
      }
      return;
    }
    if (typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${path}[${i}]`);
      }
      return;
    }

    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const normalized = normalizeKeyName(k);
      if (FORBIDDEN_PCI_KEYS.has(normalized) && v !== undefined && v !== null && v !== '') {
        throw new Error(`PCI_VIOLATION: Forbidden raw payment key "${k}" at "${path}.${k}"`);
      }
      walk(v, `${path}.${k}`, k);
    }
  };

  walk(payload, 'payload');
}

export function assertSafeStoredCard(record: unknown): void {
  assertNoRawPanOrCvv(record);
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('PCI_VIOLATION: Stored card record must be an object');
  }
  const card = record as Partial<VaultCardItem>;
  if (typeof card.tokenHandle !== 'string' || !card.tokenHandle.startsWith('tok_oasis_card_')) {
    throw new Error(
      `PCI_VIOLATION: Stored card must use opaque tokenHandle "tok_oasis_card_*" (received "${String(card.tokenHandle)}")`,
    );
  }
  if (typeof card.last4 !== 'string' || !/^\d{4}$/.test(card.last4)) {
    throw new Error('PCI_VIOLATION: Stored card last4 must be exactly 4 digits');
  }
}

function inferBrandFromPan(digits: string): VaultCardBrand {
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'Mastercard';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Visa';
}

/**
 * Dedicated tokenization boundary: strips any raw card digits immediately to `last4`,
 * discards any CVV, mints an opaque `tok_oasis_card_*` handle, and returns a PCI-safe `VaultCardItem`.
 */
export function tokenizeCardInput(input: TokenizeCardInput): VaultCardItem {
  const {
    rawCardNumber,
    rawCvv: _discardedCvv,
    id,
    label,
    nickname,
    brand,
    last4: providedLast4,
    expiryMonth,
    expiryYear,
    billingZip,
    rewardMultipliers = [],
    annualCredits = [],
    noForeignTxFee = true,
    notes,
    nowMs = Date.now(),
  } = input;

  // Validate that no raw PAN/CVV sneaks into metadata fields
  assertNoRawPanOrCvv({
    id,
    label,
    nickname,
    billingZip,
    rewardMultipliers,
    annualCredits,
    notes,
  });

  let resolvedLast4 = providedLast4?.trim() ?? '';
  let resolvedBrand: VaultCardBrand = brand ?? 'Visa';

  if (rawCardNumber !== undefined) {
    const digits = rawCardNumber.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) {
      throw new Error('PCI_INVALID_CARD_INPUT: rawCardNumber must contain 13 to 19 digits');
    }
    resolvedLast4 = digits.slice(-4);
    if (!brand) {
      resolvedBrand = inferBrandFromPan(digits);
    }
  }

  if (!/^\d{4}$/.test(resolvedLast4)) {
    throw new Error('PCI_INVALID_CARD_INPUT: Either rawCardNumber or a 4-digit last4 is required');
  }

  const tokenHandle = mintOpaquePaymentToken(randomSafeId('tok_oasis_card', 16));
  const cardItem: VaultCardItem = {
    id: id ?? randomSafeId('card'),
    category: 'card',
    label: (label ?? nickname).trim(),
    nickname: nickname.trim(),
    tokenHandle,
    brand: resolvedBrand,
    last4: resolvedLast4,
    expiryMonth,
    expiryYear,
    billingZip: billingZip.trim(),
    rewardMultipliers: rewardMultipliers.map((r) => ({ ...r })),
    annualCredits: annualCredits.map((c) => ({ ...c })),
    noForeignTxFee,
    notes,
    createdAt: nowMs,
    updatedAt: nowMs,
  };

  assertSafeStoredCard(cardItem);
  return cardItem;
}

export async function deriveVaultKey(
  passphrase: string,
  saltBase64?: string,
): Promise<{ key: CryptoKey; saltBase64: string; iterations: number }> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('VAULT_INVALID_PASSPHRASE: Master passphrase must be at least 4 characters');
  }
  const subtle = getWebCrypto().subtle;
  const saltBytes = saltBase64 ? base64ToBytes(saltBase64) : randomBytes(16);
  const resolvedSalt = saltBase64 ?? bytesToBase64(saltBytes);
  const keyMaterial = await subtle.importKey(
    'raw',
    utf8ToBytes(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const key = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes,
      iterations: VAULT_PBKDF2_ITERATIONS,
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { key, saltBase64: resolvedSalt, iterations: VAULT_PBKDF2_ITERATIONS };
}

export function buildVaultItemAad(userId: string, itemId: string, category: string): string {
  return `${userId}:${itemId}:${category}`;
}

export async function encryptVaultItem(
  item: VaultItem,
  key: CryptoKey,
  saltBase64: string,
  userId: string,
): Promise<EncryptedVaultEnvelope> {
  if (item.category === 'card') {
    assertSafeStoredCard(item);
  }
  const iv = randomBytes(12);
  const aad = buildVaultItemAad(userId, item.id, item.category);
  const plaintext = utf8ToBytes(JSON.stringify(item));
  const encrypted = await getWebCrypto().subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8ToBytes(aad) },
    key,
    plaintext,
  );
  return {
    version: 1,
    itemId: item.id,
    userId,
    category: item.category,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    kdfIterations: VAULT_PBKDF2_ITERATIONS,
    saltBase64,
    ivBase64: bytesToBase64(iv),
    aad,
    ciphertextBase64: bytesToBase64(new Uint8Array(encrypted)),
    updatedAt: item.updatedAt,
  };
}

export async function decryptVaultItem(
  envelope: EncryptedVaultEnvelope,
  key: CryptoKey,
  userId: string,
): Promise<VaultItem> {
  const expectedAad = buildVaultItemAad(userId, envelope.itemId, envelope.category);
  if (envelope.aad !== expectedAad || envelope.userId !== userId) {
    throw new Error('VAULT_DECRYPT_AAD_MISMATCH: Envelope ownership or AAD binding failed');
  }
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  const decrypted = await getWebCrypto().subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: utf8ToBytes(expectedAad) },
    key,
    ciphertext,
  );
  const parsed = JSON.parse(bytesToUtf8(new Uint8Array(decrypted))) as VaultItem;
  if (parsed.category === 'card') {
    assertSafeStoredCard(parsed);
  }
  return parsed;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactVaultSecretsFromText(text: string, items: readonly VaultItem[]): string {
  let output = text;
  const secrets = new Set<string>();
  for (const item of items) {
    if (item.category === 'login') {
      if (item.password.trim().length > 0) secrets.add(item.password);
      if (item.totpSeed && item.totpSeed.trim().length > 0) secrets.add(item.totpSeed);
    } else if (item.category === 'gift_card') {
      if (item.encryptedPin && item.encryptedPin.trim().length > 0) secrets.add(item.encryptedPin);
    }
  }

  const ordered = Array.from(secrets).sort((a, b) => b.length - a.length);
  for (const secret of ordered) {
    output = output.replace(new RegExp(escapeRegExp(secret), 'g'), REDACTED_VAULT_SECRET);
  }

  output = output.replace(RAW_PAN_IN_STRING_REGEX, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 13 && digits.length <= 19 ? REDACTED_VAULT_SECRET : match;
  });
  output = output.replace(LABELED_CVV_REGEX, REDACTED_VAULT_SECRET);
  return output;
}
