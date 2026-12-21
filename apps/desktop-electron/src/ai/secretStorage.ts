import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export type VaultBackendMode = 'safeStorage' | 'obk1_aes_256_gcm';

interface VaultEntry {
  mode: VaultBackendMode;
  dataBase64: string;
  updatedAt: number;
}

interface VaultFileSchema {
  version: 1;
  entries: Record<string, VaultEntry>;
}

const OBK1_MAGIC = Buffer.from('obk1', 'ascii');
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

const NAMED_ENV_SECRET_RE =
  /\b(ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|XAI_API_KEY|DUFFEL_ACCESS_TOKEN)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/g;
const BEARER_TOKEN_RE = /\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const RAW_PREFIX_SECRET_RE = /\b(?:sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{8,})\b/g;

/** Encodes UTF-8 plaintext into `obk1` (4B magic + 12B IV + 16B GCM tag + ciphertext). */
export function encodeObk1AesGcm(plaintext: string, key32: Buffer, aad: string): Buffer {
  if (!Buffer.isBuffer(key32) || key32.length !== KEY_LENGTH) {
    throw new Error(`obk1 AES-256-GCM requires a 32-byte key (got ${key32?.length ?? 0})`);
  }
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key32, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([OBK1_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
}

/** Decodes and authenticates an `obk1` AES-256-GCM blob; throws on magic or tag tamper. */
export function decodeObk1AesGcm(blob: Buffer, key32: Buffer, aad: string): string {
  if (!Buffer.isBuffer(key32) || key32.length !== KEY_LENGTH) {
    throw new Error(`obk1 AES-256-GCM requires a 32-byte key (got ${key32?.length ?? 0})`);
  }
  if (!Buffer.isBuffer(blob) || blob.length < 4 + IV_LENGTH + TAG_LENGTH) {
    throw new Error('Invalid obk1 blob: payload too short');
  }
  if (!blob.subarray(0, 4).equals(OBK1_MAGIC)) {
    throw new Error('Invalid obk1 magic header: expected "obk1"');
  }
  const iv = blob.subarray(4, 16);
  const tag = blob.subarray(16, 32);
  const ciphertext = blob.subarray(32);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key32, iv);
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Scrubs API keys, Bearer tokens, env assignments, and any known stored secret values. */
export function redactSecretsFromText(text: string, knownSecrets?: Iterable<string>): string {
  if (!text) return text;
  let scrubbed = text;
  if (knownSecrets) {
    const ordered = [...knownSecrets]
      .filter((s) => typeof s === 'string' && s.length >= 4)
      .sort((a, b) => b.length - a.length);
    for (const secret of ordered) {
      scrubbed = scrubbed.replace(new RegExp(escapeRegExp(secret), 'g'), '[REDACTED_SECRET]');
    }
  }
  scrubbed = scrubbed.replace(NAMED_ENV_SECRET_RE, '$1=[REDACTED]');
  scrubbed = scrubbed.replace(BEARER_TOKEN_RE, '$1 [REDACTED]');
  return scrubbed.replace(RAW_PREFIX_SECRET_RE, '[REDACTED_SECRET]');
}

function atomicWriteFile0600(filePath: string, data: Buffer | string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, data, { mode: 0o600 });
  fs.chmodSync(tmpPath, 0o600);
  fs.renameSync(tmpPath, filePath);
  fs.chmodSync(filePath, 0o600);
}

/** Local encrypted vault using Electron `safeStorage` or `obk1` AES-256-GCM (`0600` files). */
export class SecretStorageVault {
  public readonly userDataDir: string;
  public readonly keyFilePath: string;
  public readonly vaultFilePath: string;
  private readonly safeStorage?: SafeStorageLike;
  private masterKey: Buffer | null = null;
  private entries: Record<string, VaultEntry> = {};
  private knownSecrets = new Map<string, string>();

  constructor(userDataDir: string, safeStorageAdapter?: SafeStorageLike) {
    this.userDataDir = path.resolve(userDataDir);
    this.keyFilePath = path.join(this.userDataDir, 'secret-storage.key');
    this.vaultFilePath = path.join(this.userDataDir, 'secrets-vault.json');
    this.safeStorage = safeStorageAdapter;
    fs.mkdirSync(this.userDataDir, { recursive: true, mode: 0o700 });
    this.ensureMasterKey();
    this.loadVaultFromDisk();
  }

  public getBackendMode(): VaultBackendMode {
    if (this.safeStorage) {
      try {
        if (this.safeStorage.isEncryptionAvailable()) return 'safeStorage';
      } catch {
        return 'obk1_aes_256_gcm';
      }
    }
    return 'obk1_aes_256_gcm';
  }

  private ensureMasterKey(): Buffer {
    if (this.masterKey && this.masterKey.length === KEY_LENGTH) return this.masterKey;
    if (fs.existsSync(this.keyFilePath)) {
      const existing = fs.readFileSync(this.keyFilePath);
      if (existing.length === KEY_LENGTH) {
        fs.chmodSync(this.keyFilePath, 0o600);
        this.masterKey = existing;
        return existing;
      }
    }
    const freshKey = crypto.randomBytes(KEY_LENGTH);
    atomicWriteFile0600(this.keyFilePath, freshKey);
    this.masterKey = freshKey;
    return freshKey;
  }

  private loadVaultFromDisk(): void {
    if (!fs.existsSync(this.vaultFilePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.vaultFilePath, 'utf8')) as Partial<VaultFileSchema>;
      this.entries = parsed.entries && typeof parsed.entries === 'object' ? { ...parsed.entries } : {};
      for (const id of Object.keys(this.entries)) {
        const val = this.decryptEntry(id, this.entries[id]);
        if (val !== null) this.knownSecrets.set(id, val);
      }
    } catch {
      this.entries = {};
    }
  }

  private persistVaultToDisk(): void {
    const payload: VaultFileSchema = { version: 1, entries: this.entries };
    atomicWriteFile0600(this.vaultFilePath, JSON.stringify(payload, null, 2));
  }

  private decryptEntry(id: string, entry: VaultEntry): string | null {
    const raw = Buffer.from(entry.dataBase64, 'base64');
    if (entry.mode === 'safeStorage') {
      return this.safeStorage ? this.safeStorage.decryptString(raw) : null;
    }
    return decodeObk1AesGcm(raw, this.ensureMasterKey(), `oasis:secret:${id}`);
  }

  public setSecret(id: string, value: string): void {
    const trimmedId = id.trim();
    if (!trimmedId) throw new Error('Secret id must not be empty');
    const mode = this.getBackendMode();
    const encrypted =
      mode === 'safeStorage' && this.safeStorage
        ? this.safeStorage.encryptString(value)
        : encodeObk1AesGcm(value, this.ensureMasterKey(), `oasis:secret:${trimmedId}`);
    this.entries[trimmedId] = { mode, dataBase64: encrypted.toString('base64'), updatedAt: Date.now() };
    this.knownSecrets.set(trimmedId, value);
    this.persistVaultToDisk();
  }

  public getSecret(id: string): string | null {
    const entry = this.entries[id];
    if (!entry) return null;
    const decrypted = this.decryptEntry(id, entry);
    if (decrypted !== null) this.knownSecrets.set(id, decrypted);
    return decrypted;
  }

  public deleteSecret(id: string): boolean {
    if (!Object.prototype.hasOwnProperty.call(this.entries, id)) return false;
    delete this.entries[id];
    this.knownSecrets.delete(id);
    this.persistVaultToDisk();
    return true;
  }

  public hasSecret(id: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.entries, id);
  }

  public listSecretIds(): string[] {
    return Object.keys(this.entries).sort();
  }

  public redactText(text: string): string {
    return redactSecretsFromText(text, this.knownSecrets.values());
  }
}
