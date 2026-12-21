import {
  assertNoRawPanOrCvv,
  assertSafeStoredCard,
  decryptVaultItem,
  deriveVaultKey,
  encryptVaultItem,
} from './vaultCrypto';
import type {
  EncryptedVaultEnvelope,
  VaultAutofillContext,
  VaultAutofillCredential,
  VaultCategory,
  VaultItem,
} from './vaultTypes';

export { computeVaultEffectiveCostAdjustment } from './vaultCostAdjustment';

const DEFAULT_AUTO_LOCK_MS = 15 * 60 * 1000;

export interface ZeroKnowledgeVaultOptions {
  userId: string;
  autoLockMs?: number;
  saltBase64?: string;
}

export class ZeroKnowledgeVaultService {
  public readonly userId: string;
  public readonly autoLockMs: number;

  private key: CryptoKey | null = null;
  private saltBase64: string | null;
  private unlocked = false;
  private lastActivityAt = 0;

  private envelopes = new Map<string, EncryptedVaultEnvelope>();
  private unlockedItems = new Map<string, VaultItem>();

  constructor(options: ZeroKnowledgeVaultOptions) {
    if (!options.userId.trim()) {
      throw new Error('VAULT_INVALID_USER: userId is required');
    }
    this.userId = options.userId.trim();
    this.autoLockMs = options.autoLockMs ?? DEFAULT_AUTO_LOCK_MS;
    this.saltBase64 = options.saltBase64 ?? null;
  }

  public async unlock(passphrase: string, nowMs: number = Date.now()): Promise<void> {
    const existingEnvelope = this.envelopes.values().next().value as
      | EncryptedVaultEnvelope
      | undefined;
    const targetSalt = existingEnvelope?.saltBase64 ?? this.saltBase64 ?? undefined;
    const derived = await deriveVaultKey(passphrase, targetSalt);

    const decryptedCache = new Map<string, VaultItem>();
    for (const [id, envelope] of this.envelopes.entries()) {
      const envKey =
        envelope.saltBase64 === derived.saltBase64
          ? derived.key
          : (await deriveVaultKey(passphrase, envelope.saltBase64)).key;
      const item = await decryptVaultItem(envelope, envKey, this.userId);
      decryptedCache.set(id, item);
    }

    this.key = derived.key;
    this.saltBase64 = derived.saltBase64;
    this.unlockedItems = decryptedCache;
    this.unlocked = true;
    this.lastActivityAt = nowMs;
  }

  public lock(): void {
    this.key = null;
    this.unlocked = false;
    this.unlockedItems.clear();
  }

  public checkAutoLock(nowMs: number = Date.now()): boolean {
    if (!this.unlocked) return true;
    if (this.autoLockMs > 0 && nowMs - this.lastActivityAt >= this.autoLockMs) {
      this.lock();
      return true;
    }
    return false;
  }

  public isUnlocked(nowMs: number = Date.now()): boolean {
    this.checkAutoLock(nowMs);
    return this.unlocked;
  }

  public async addItem(item: VaultItem, nowMs: number = Date.now()): Promise<VaultItem> {
    this.requireUnlocked(nowMs);
    if (item.category === 'card') {
      assertNoRawPanOrCvv(item);
      assertSafeStoredCard(item);
    }
    const stored: VaultItem = { ...item, updatedAt: item.updatedAt || nowMs };
    const envelope = await encryptVaultItem(stored, this.key!, this.saltBase64!, this.userId);
    this.envelopes.set(stored.id, envelope);
    this.unlockedItems.set(stored.id, this.cloneItem(stored));
    return this.cloneItem(stored);
  }

  public async updateItem(
    itemId: string,
    patch: Partial<VaultItem>,
    nowMs: number = Date.now(),
  ): Promise<VaultItem> {
    this.requireUnlocked(nowMs);
    const existing = this.unlockedItems.get(itemId);
    if (!existing) {
      throw new Error(`VAULT_ITEM_NOT_FOUND: No item with id "${itemId}"`);
    }
    const merged = {
      ...existing,
      ...patch,
      id: existing.id,
      category: existing.category,
      updatedAt: nowMs,
    } as VaultItem;

    if (merged.category === 'card') {
      assertNoRawPanOrCvv(merged);
      assertSafeStoredCard(merged);
    }

    const envelope = await encryptVaultItem(merged, this.key!, this.saltBase64!, this.userId);
    this.envelopes.set(itemId, envelope);
    this.unlockedItems.set(itemId, this.cloneItem(merged));
    return this.cloneItem(merged);
  }

  public deleteItem(itemId: string, nowMs: number = Date.now()): boolean {
    this.requireUnlocked(nowMs);
    const existed = this.envelopes.delete(itemId);
    this.unlockedItems.delete(itemId);
    return existed;
  }

  public getItem(itemId: string, nowMs: number = Date.now()): VaultItem | null {
    this.requireUnlocked(nowMs);
    const found = this.unlockedItems.get(itemId);
    return found ? this.cloneItem(found) : null;
  }

  public listItems(
    category?: VaultCategory,
    query?: string,
    nowMs: number = Date.now(),
  ): VaultItem[] {
    this.requireUnlocked(nowMs);
    const q = query?.trim().toLowerCase() ?? '';
    const out: VaultItem[] = [];
    for (const item of this.unlockedItems.values()) {
      if (category && item.category !== category) continue;
      if (q && !this.matchesQuery(item, q)) continue;
      out.push(this.cloneItem(item));
    }
    return out;
  }

  public exportEncryptedEnvelopes(): EncryptedVaultEnvelope[] {
    return Array.from(this.envelopes.values()).map((env) => ({ ...env }));
  }

  public async importEncryptedEnvelopes(
    envelopes: readonly EncryptedVaultEnvelope[],
    nowMs: number = Date.now(),
  ): Promise<void> {
    for (const env of envelopes) {
      if (env.userId !== this.userId) {
        throw new Error(
          `VAULT_USER_MISMATCH: Envelope userId "${env.userId}" does not match vault userId "${this.userId}"`,
        );
      }
      this.envelopes.set(env.itemId, { ...env });
      if (!this.saltBase64) this.saltBase64 = env.saltBase64;
      if (this.unlocked && this.key) {
        const item = await decryptVaultItem(env, this.key, this.userId);
        this.unlockedItems.set(item.id, item);
        this.lastActivityAt = nowMs;
      }
    }
  }

  public getAutofillCredential(
    itemId: string,
    context: VaultAutofillContext,
    nowMs: number = Date.now(),
  ): VaultAutofillCredential {
    if (context !== 'isolated_browser_autofill') {
      throw new Error(
        `ZERO_KNOWLEDGE_BOUNDARY: Vault credentials are forbidden in "${context}" context`,
      );
    }
    this.requireUnlocked(nowMs);
    const item = this.unlockedItems.get(itemId);
    if (!item || item.category !== 'login') {
      throw new Error(`VAULT_LOGIN_NOT_FOUND: No login credential with id "${itemId}"`);
    }
    return {
      itemId: item.id,
      providerDomain: item.providerDomain,
      username: item.username,
      password: item.password,
      totpSeed: item.totpSeed,
      autofillScope: item.autofillScope,
    };
  }

  private requireUnlocked(nowMs: number): void {
    this.checkAutoLock(nowMs);
    if (!this.unlocked || !this.key || !this.saltBase64) {
      throw new Error('VAULT_LOCKED: Unlock the vault with your master passphrase first');
    }
    this.lastActivityAt = nowMs;
  }

  private matchesQuery(item: VaultItem, q: string): boolean {
    const parts: string[] = [item.label, item.notes ?? ''];
    if (item.category === 'login') parts.push(item.providerDomain, item.username);
    if (item.category === 'card') parts.push(item.nickname, item.brand, item.last4);
    if (item.category === 'gift_card') parts.push(item.merchant, item.maskedCode);
    if (item.category === 'loyalty') {
      parts.push(item.programName, item.eliteTier, item.memberNumber);
    }
    return parts.join(' ').toLowerCase().includes(q);
  }

  private cloneItem(item: VaultItem): VaultItem {
    return JSON.parse(JSON.stringify(item)) as VaultItem;
  }
}
