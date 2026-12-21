import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertNoRawPanOrCvv,
  CATALOG_ITEMS,
  computeEffectiveCostBreakdown,
  decryptVaultItem,
  DEFAULT_LOYALTY_WALLET,
  deriveVaultKey,
  encryptVaultItem,
  OrderOrchestrator,
  redactVaultSecretsFromText,
  tokenizeCardInput,
  ZeroKnowledgeVaultService,
  type VaultGiftCardItem,
  type VaultLoginItem,
  type VaultLoyaltyItem,
} from '@oasis/shared';
import {
  AuthVaultSqliteStore,
  OasisSqliteStore,
  redactPiiPayload,
} from '../../apps/desktop-electron/src';

describe('Layer 7 — Zero-Knowledge Encrypted Vault, PCI-DSS Boundaries & Effective Cost Netting', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('1. encrypts and decrypts all 4 Vault categories via AES-256-GCM, rejects wrong passphrases, and auto-locks', async () => {
    const now = Date.now();
    const vault = new ZeroKnowledgeVaultService({ userId: 'user-maya', autoLockMs: 5_000 });
    expect(vault.isUnlocked()).toBe(false);
    await vault.unlock('SuperStrongVaultPass!2027', now);
    expect(vault.isUnlocked()).toBe(true);

    const login: VaultLoginItem = {
      id: 'v-login-1',
      category: 'login',
      label: 'Marriott Portal',
      providerDomain: 'marriott.com',
      username: 'maya@oasis.travel',
      password: 'PortalSecretPassword!88',
      totpSeed: 'JBSWY3DPEHPK3PXP',
      autofillScope: 'scout_readonly',
      createdAt: 1_000,
      updatedAt: 1_000,
    };
    const card = tokenizeCardInput({
      id: 'v-card-1',
      nickname: 'Sapphire Reserve',
      brand: 'Visa',
      last4: '4242',
      expiryMonth: 8,
      expiryYear: 2029,
      billingZip: '94107',
      rewardMultipliers: [{ category: 'travel', multiplier: 4 }],
      annualCredits: [{ label: 'Travel Statement Credit', remainingUsd: 150 }],
      noForeignTxFee: true,
    });
    const giftCard: VaultGiftCardItem = {
      id: 'v-gc-1',
      category: 'gift_card',
      label: 'Marriott Resort Gift Card',
      merchant: 'Marriott',
      faceValueUsd: 500,
      remainingBalanceUsd: 350,
      maskedCode: '****-8842',
      encryptedPin: '9914',
      barcodeValue: 'GC-MARRIOTT-8842',
      expiresAt: '2029-12-31',
      createdAt: 1_000,
      updatedAt: 1_000,
    };
    const loyalty: VaultLoyaltyItem = {
      id: 'v-loy-1',
      category: 'loyalty',
      label: 'Marriott Bonvoy',
      programName: 'Marriott Bonvoy',
      memberNumber: 'MB-77889911',
      pointsBalance: 120_000,
      eliteTier: 'Titanium',
      freeNightAwards: 1,
      expirationCliffDate: '2028-06-30',
      createdAt: 1_000,
      updatedAt: 1_000,
    };

    await vault.addItem(login);
    await vault.addItem(card);
    await vault.addItem(giftCard);
    await vault.addItem(loyalty);

    const envelopes = vault.exportEncryptedEnvelopes();
    expect(envelopes).toHaveLength(4);
    // Ciphertext contains zero plaintext credentials
    const rawJson = JSON.stringify(envelopes);
    expect(rawJson).not.toContain('PortalSecretPassword!88');
    expect(rawJson).not.toContain('JBSWY3DPEHPK3PXP');
    expect(rawJson).not.toContain('9914');

    // Round-trip hydration: load encrypted envelopes while locked, then unlock with passphrase
    const restored = new ZeroKnowledgeVaultService({ userId: 'user-maya' });
    await restored.importEncryptedEnvelopes(envelopes);
    await restored.unlock('SuperStrongVaultPass!2027');
    expect(restored.listItems()).toHaveLength(4);
    expect((restored.getItem('v-login-1') as VaultLoginItem).password).toBe('PortalSecretPassword!88');

    const { key: wrongKey } = await deriveVaultKey('WrongPassphrase!', envelopes[0].saltBase64);
    await expect(decryptVaultItem(envelopes[0], wrongKey, 'user-maya')).rejects.toThrow();

    // Direct encrypt/decrypt AAD mismatch fails
    const { key: rightKey, saltBase64 } = await deriveVaultKey('SuperStrongVaultPass!2027');
    const env = await encryptVaultItem(login, rightKey, saltBase64, 'user-maya');
    await expect(decryptVaultItem(env, rightKey, 'user-attacker')).rejects.toThrow();

    // Auto-lock clears unlocked state after inactivity timeout
    expect(vault.checkAutoLock(now + 6_000)).toBe(true);
    expect(vault.isUnlocked()).toBe(false);
  });

  it('2. hard-rejects raw 15-16 digit PANs and CVVs in local storage and SQLite, and feeds tok_oasis_card_* into OrderOrchestrator', async () => {
    expect(() => assertNoRawPanOrCvv({ cardNumber: '4111 1111 1111 1111' })).toThrow(/PCI/i);
    expect(() => assertNoRawPanOrCvv({ note: 'Amex 378282246310005' })).toThrow(/PCI/i);
    expect(() => assertNoRawPanOrCvv({ cvv: '842' })).toThrow(/PCI/i);

    const vault = new ZeroKnowledgeVaultService({ userId: 'user-maya' });
    await vault.unlock('VaultMaster#2027');

    // Attempt to save raw PAN or CVV inside card item -> rejected
    const poisonedCard = {
      ...tokenizeCardInput({
        nickname: 'Bad Card',
        brand: 'Visa',
        last4: '4242',
        expiryMonth: 12,
        expiryYear: 2029,
        billingZip: '94107',
      }),
      cvv: '999',
    };
    await expect(vault.addItem(poisonedCard as unknown as typeof poisonedCard)).rejects.toThrow(/PCI/i);

    // SQLite v6 store also rejects unencrypted PAN/CVV metadata
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v6-vault-'));
    tempDirs.push(dir);
    const db = new OasisSqliteStore(path.join(dir, 'oasis-v2.sqlite'));
    const avStore = new AuthVaultSqliteStore(db);
    expect(() =>
      avStore.upsertVaultItemEncrypted({
        itemId: 'bad-1',
        userId: 'user-maya',
        category: 'card',
        label: 'Card 4111-1111-1111-1111',
        envelopeJson: '{}',
      }),
    ).toThrow(/PAN|PCI/i);
    db.close();

    // Tokenized card handle flows cleanly into OrderOrchestrator
    const safeCard = tokenizeCardInput({
      nickname: 'Amex Plat',
      brand: 'Amex',
      rawCardNumber: '3782 822463 10005',
      expiryMonth: 6,
      expiryYear: 2029,
      billingZip: '10001',
    });
    expect(safeCard.tokenHandle).toMatch(/^tok_oasis_card_/);
    expect(safeCard.last4).toBe('0005');
    expect(JSON.stringify(safeCard)).not.toContain('3782');

    const orch = new OrderOrchestrator();
    const order = orch.stageOrder({
      tripId: 'trip-maui',
      segments: [
        {
          id: 'seg-1',
          tripId: 'trip-maui',
          itemId: CATALOG_ITEMS[0].id,
          title: CATALOG_ITEMS[0].title,
          vertical: CATALOG_ITEMS[0].vertical,
          ring: CATALOG_ITEMS[0].ring,
          location: CATALOG_ITEMS[0].location,
          checkIn: '2027-07-12',
          checkOut: '2027-07-17',
          guests: 2,
          price: 1200,
          effectiveCost: 900,
          selectedTierName: 'Ocean View',
          refundable: true,
          pinnedAt: Date.now(),
        },
      ],
      participants: [{ userId: 'user-maya', name: 'Maya', vaultCardTokenHandle: safeCard.tokenHandle }],
      splitMode: 'equal',
    });
    expect(order.segmentPlans[0].paymentTokens[0]).toBe(safeCard.tokenHandle);
  });

  it('3. nets Gift Cards + Vault Loyalty into Effective Cost and blocks credential leakage in prompts & logs', async () => {
    const marriottItem =
      CATALOG_ITEMS.find((i) => i.aboundVilla || i.bonvoyBridge || /marriott|westin/i.test(i.title)) ?? CATALOG_ITEMS[0];
    const baseline = computeEffectiveCostBreakdown(marriottItem, DEFAULT_LOYALTY_WALLET);

    const vault = new ZeroKnowledgeVaultService({ userId: 'user-maya' });
    await vault.unlock('VaultMaster#2027');
    await vault.addItem({
      id: 'v-login-secret',
      category: 'login',
      label: 'Marriott Login',
      providerDomain: 'marriott.com',
      username: 'maya@oasis.travel',
      password: 'UltraSecretLogin99!',
      totpSeed: 'TOTPSEED998877',
      autofillScope: 'scout_readonly',
      createdAt: 1,
      updatedAt: 1,
    });
    await vault.addItem({
      id: 'v-gc-marriott',
      category: 'gift_card',
      label: 'Marriott GC',
      merchant: 'Marriott',
      faceValueUsd: 250,
      remainingBalanceUsd: 250,
      maskedCode: '****-1234',
      encryptedPin: '7741',
      barcodeValue: 'GC-1234',
      createdAt: 1,
      updatedAt: 1,
    });
    await vault.addItem({
      id: 'v-loy-marriott',
      category: 'loyalty',
      label: 'Marriott Bonvoy Vault',
      programName: 'Marriott Bonvoy',
      memberNumber: 'MB-111222',
      pointsBalance: 50_000,
      eliteTier: 'Titanium',
      freeNightAwards: 1,
      createdAt: 1,
      updatedAt: 1,
    });

    const withVault = computeEffectiveCostBreakdown(marriottItem, DEFAULT_LOYALTY_WALLET, {
      vaultItems: vault.listItems(),
    });
    expect(withVault.giftCardOffset).toBeGreaterThan(0);
    expect(withVault.netEffectiveCost).toBeLessThan(baseline.netEffectiveCost);

    // Zero-Knowledge Autofill Boundary: LLM prompt & telemetry access strictly denied
    expect(() => vault.getAutofillCredential('v-login-secret', 'llm_prompt')).toThrow(/ZERO_KNOWLEDGE_BOUNDARY/);
    expect(() => vault.getAutofillCredential('v-login-secret', 'telemetry')).toThrow(/ZERO_KNOWLEDGE_BOUNDARY/);
    const autofill = vault.getAutofillCredential('v-login-secret', 'isolated_browser_autofill');
    expect(autofill.password).toBe('UltraSecretLogin99!');

    // Redaction scrubs Vault secrets & PII cleanly
    const rawLog = 'Login password UltraSecretLogin99! totp TOTPSEED998877 pin 7741 card 4111-2222-3333-4444';
    const scrubbed = redactVaultSecretsFromText(rawLog, vault.listItems());
    expect(scrubbed).not.toContain('UltraSecretLogin99!');
    expect(scrubbed).not.toContain('TOTPSEED998877');
    expect(scrubbed).not.toContain('4111-2222-3333-4444');

    const redactedTelemetry = redactPiiPayload({ cvv: '123', pin: '7741', totp: 'ABC', safe: 'ok' });
    expect(redactedTelemetry.cvv).toBe('[REDACTED]');
    expect(redactedTelemetry.pin).toBe('[REDACTED]');
    expect(redactedTelemetry.totp).toBe('[REDACTED]');
    expect(redactedTelemetry.safe).toBe('ok');
  });
});
