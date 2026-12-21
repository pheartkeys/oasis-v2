import type { OpaquePaymentToken } from '../types/privacy';

export type VaultCategory = 'login' | 'card' | 'gift_card' | 'loyalty';

export type VaultAutofillScope = 'scout_readonly' | 'concierge_assisted';

export type VaultCardBrand = 'Visa' | 'Mastercard' | 'Amex' | 'Discover';

export type VaultAutofillContext = 'isolated_browser_autofill' | 'llm_prompt' | 'telemetry';

export interface VaultItemBase {
  id: string;
  category: VaultCategory;
  label: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface VaultLoginItem extends VaultItemBase {
  category: 'login';
  providerDomain: string;
  username: string;
  password: string;
  totpSeed?: string;
  autofillScope: VaultAutofillScope;
}

/**
 * Strictly PCI-isolated card metadata. NEVER holds `pan`, `cardNumber`, `cvv`, or `cvc`.
 */
export interface VaultCardItem extends VaultItemBase {
  category: 'card';
  tokenHandle: OpaquePaymentToken;
  nickname: string;
  brand: VaultCardBrand;
  last4: string;
  expiryMonth: number;
  expiryYear: number;
  billingZip: string;
  rewardMultipliers: Array<{ category: string; multiplier: number }>;
  annualCredits: Array<{ label: string; remainingUsd: number }>;
  noForeignTxFee: boolean;
}

export interface VaultGiftCardItem extends VaultItemBase {
  category: 'gift_card';
  merchant: string;
  faceValueUsd: number;
  remainingBalanceUsd: number;
  maskedCode: string;
  encryptedPin?: string;
  barcodeValue: string;
  expiresAt?: string;
}

export interface VaultLoyaltyItem extends VaultItemBase {
  category: 'loyalty';
  programName: string;
  memberNumber: string;
  pointsBalance: number;
  eliteTier: string;
  freeNightAwards: number;
  pointValueUsd?: number;
  expirationCliffDate?: string;
}

export type VaultItem =
  | VaultLoginItem
  | VaultCardItem
  | VaultGiftCardItem
  | VaultLoyaltyItem;

export interface EncryptedVaultEnvelope {
  version: 1;
  itemId: string;
  userId: string;
  category: VaultCategory;
  algorithm: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  kdfIterations: number;
  saltBase64: string;
  ivBase64: string;
  aad: string;
  ciphertextBase64: string;
  updatedAt: number;
}

export interface VaultEffectiveCostAdjustment {
  giftCardOffsetUsd: number;
  loyaltyOffsetUsd: number;
  cardCreditOffsetUsd: number;
  totalVaultOffsetUsd: number;
  rewardPointsEarned: number;
  notes: string[];
}

export interface VaultAutofillCredential {
  itemId: string;
  providerDomain: string;
  username: string;
  password: string;
  totpSeed?: string;
  autofillScope: VaultAutofillScope;
}

export interface TokenizeCardInput {
  id?: string;
  label?: string;
  nickname: string;
  brand?: VaultCardBrand;
  /** Optional raw PAN passed ONLY to the dedicated tokenizer entry point; immediately stripped to last4. */
  rawCardNumber?: string;
  last4?: string;
  /** Optional raw CVV passed ONLY to tokenizer boundary; immediately discarded and never stored. */
  rawCvv?: string;
  expiryMonth: number;
  expiryYear: number;
  billingZip: string;
  rewardMultipliers?: Array<{ category: string; multiplier: number }>;
  annualCredits?: Array<{ label: string; remainingUsd: number }>;
  noForeignTxFee?: boolean;
  notes?: string;
  nowMs?: number;
}
