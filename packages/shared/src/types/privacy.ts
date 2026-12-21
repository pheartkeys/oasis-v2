import type { MosaicItem, SaliencePolicyPayload } from './entities';

declare const __frontstageBrand: unique symbol;
declare const __backstageBrand: unique symbol;
declare const __enclavePolicyBrand: unique symbol;
declare const __paymentTokenBrand: unique symbol;

/**
 * Compile-time branded wrapper proving confidential B2B/Advisor margins and private
 * enclave data have been stripped prior to rendering in Client Frontstage UI or public CRDTs.
 */
export type FrontstageSafe<T> = T & { readonly [__frontstageBrand]: 'FrontstageSafe' };

/**
 * Compile-time branded wrapper confining Advisor commissions, net rates, markups,
 * GDS booking classes, and supplier notes strictly to `advisor_backstage` surfaces.
 */
export type BackstageOnly<T> = {
  readonly [__backstageBrand]: 'BackstageOnly';
  readonly value: T;
};

/**
 * Compile-time branded policy vector guaranteed free of raw PII, whisper sender IDs,
 * or raw payment identifiers before entering the spatial treemap worker or prompts.
 */
export type EnclaveSanitizedPolicy<T = SaliencePolicyPayload> = T & {
  readonly [__enclavePolicyBrand]: 'EnclaveSanitizedPolicy';
};

/**
 * PCI-isolated opaque payment token (`tok_oasis_*`). Rejects raw PANs/card strings.
 */
export type OpaquePaymentToken = `tok_oasis_${string}` & {
  readonly [__paymentTokenBrand]: 'OpaquePaymentToken';
};

const FORBIDDEN_FRONTSTAGE_KEYS = new Set([
  'commissionPercent',
  'netRate',
  'agencyMarkup',
  'hostSplitPercent',
  'gdsBookingClass',
  'internalSupplierNotes',
  'advisorBackstage',
]);

const FORBIDDEN_ENCLAVE_PII_KEYS = new Set([
  'passportNumber',
  'cardNumber',
  'cvv',
  'whisperSenderId',
  'medicalNotes',
  'rawPii',
]);

function assertNoForbiddenKeys(
  input: unknown,
  forbidden: ReadonlySet<string>,
  label: string,
): void {
  if (!input || typeof input !== 'object') return;
  if (Array.isArray(input)) {
    for (const entry of input) {
      assertNoForbiddenKeys(entry, forbidden, label);
    }
    return;
  }
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (forbidden.has(k)) {
      throw new Error(`Privacy boundary violation (${label}): forbidden key "${k}" detected`);
    }
    if (v && typeof v === 'object') {
      assertNoForbiddenKeys(v, forbidden, label);
    }
  }
}

export function markFrontstageSafe<T extends object>(sanitized: T): FrontstageSafe<T> {
  assertNoForbiddenKeys(sanitized, FORBIDDEN_FRONTSTAGE_KEYS, 'FrontstageSafe');
  return sanitized as FrontstageSafe<T>;
}

export function toFrontstageSafeItem(
  item: MosaicItem,
): FrontstageSafe<Omit<MosaicItem, 'advisorBackstage'>> {
  const { advisorBackstage: _stripped, ...rest } = item;
  return markFrontstageSafe(rest);
}

export function wrapBackstageOnly<T>(value: T): BackstageOnly<T> {
  return Object.freeze({ value }) as BackstageOnly<T>;
}

export function unwrapBackstageOnly<T>(
  boxed: BackstageOnly<T>,
  targetSurface: 'advisor_backstage',
): T {
  if (targetSurface !== 'advisor_backstage') {
    throw new Error('BackstageOnly values may only be unwrapped on advisor_backstage');
  }
  return boxed.value;
}

export function sealEnclaveSanitizedPolicy<T extends SaliencePolicyPayload>(
  policy: T,
): EnclaveSanitizedPolicy<T> {
  assertNoForbiddenKeys(policy, FORBIDDEN_ENCLAVE_PII_KEYS, 'EnclaveSanitizedPolicy');
  return policy as EnclaveSanitizedPolicy<T>;
}

const OPAQUE_TOKEN_REGEX = /^tok_oasis_[a-zA-Z0-9_-]{4,64}$/;
const RAW_PAN_REGEX = /(?:\d[ -]*){13,19}/;

export function mintOpaquePaymentToken(rawTokenOrSuffix: string): OpaquePaymentToken {
  const normalized = rawTokenOrSuffix.startsWith('tok_oasis_')
    ? rawTokenOrSuffix
    : `tok_oasis_${rawTokenOrSuffix}`;
  if (
    RAW_PAN_REGEX.test(rawTokenOrSuffix) ||
    RAW_PAN_REGEX.test(normalized) ||
    !OPAQUE_TOKEN_REGEX.test(normalized)
  ) {
    throw new Error(
      `Invalid OpaquePaymentToken "${rawTokenOrSuffix}": expected tok_oasis_<alnum> without raw PAN digits`,
    );
  }
  return normalized as OpaquePaymentToken;
}
