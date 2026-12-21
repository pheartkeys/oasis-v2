import crypto from 'node:crypto';
import type { RoomRole, UserArchetypeId } from '@oasis/shared';

export interface SignedRoomTokenPayload {
  tripId: string;
  peerId: string;
  role: RoomRole;
  archetype: UserArchetypeId;
  exp: number;
}

export interface EncryptedSnapshotEnvelope {
  v: 1;
  docId: string;
  ivBase64: string;
  tagBase64: string;
  ciphertextBase64: string;
  updatedAt: number;
}

export interface MobilePairingParams {
  relayUrl: string;
  tripId: string;
  userId: string;
  token: string;
}

function toBase64Url(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function issueSignedRoomToken(
  payload: Omit<SignedRoomTokenPayload, 'exp'> & { ttlSec?: number },
  secret: string,
): string {
  const body: SignedRoomTokenPayload = {
    tripId: payload.tripId,
    peerId: payload.peerId,
    role: payload.role,
    archetype: payload.archetype,
    exp: Math.floor(Date.now() / 1000) + (payload.ttlSec ?? 86400),
  };
  const encoded = toBase64Url(JSON.stringify(body));
  const sig = toBase64Url(crypto.createHmac('sha256', secret).update(encoded).digest());
  return `${encoded}.${sig}`;
}

export function verifySignedRoomToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): SignedRoomTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = toBase64Url(crypto.createHmac('sha256', secret).update(encoded).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(encoded).toString('utf8')) as SignedRoomTokenPayload;
    if (!parsed.tripId || !parsed.peerId || !parsed.role || !parsed.archetype) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

function deriveDocKey(secret: string, docId: string): Buffer {
  return crypto.createHash('sha256').update(`${secret}::${docId}`).digest();
}

export function encryptRoomSnapshot(
  updateBytes: Uint8Array,
  secret: string,
  docId: string,
): EncryptedSnapshotEnvelope {
  const key = deriveDocKey(secret, docId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(docId, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(updateBytes), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    docId,
    ivBase64: iv.toString('base64'),
    tagBase64: tag.toString('base64'),
    ciphertextBase64: ciphertext.toString('base64'),
    updatedAt: Date.now(),
  };
}

export function decryptRoomSnapshot(
  envelope: EncryptedSnapshotEnvelope,
  secret: string,
): Uint8Array {
  const key = deriveDocKey(secret, envelope.docId);
  const iv = Buffer.from(envelope.ivBase64, 'base64');
  const tag = Buffer.from(envelope.tagBase64, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertextBase64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(envelope.docId, 'utf8'));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return new Uint8Array(plain);
}

export function buildPairingQrUri(params: MobilePairingParams): string {
  const qs = new URLSearchParams({
    relay: params.relayUrl,
    trip: params.tripId,
    user: params.userId,
    token: params.token,
  });
  return `oasis://pair?${qs.toString()}`;
}

export function parsePairingQrUri(uri: string): MobilePairingParams | null {
  try {
    const normalized = uri.startsWith('oasis://') ? uri.replace('oasis://', 'https://oasis.local/') : uri;
    const url = new URL(normalized);
    const relayUrl = url.searchParams.get('relay');
    const tripId = url.searchParams.get('trip');
    const userId = url.searchParams.get('user');
    const token = url.searchParams.get('token');
    if (!relayUrl || !tripId || !userId || !token) return null;
    return { relayUrl, tripId, userId, token };
  } catch {
    return null;
  }
}
