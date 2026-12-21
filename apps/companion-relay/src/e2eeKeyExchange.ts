import crypto from 'node:crypto';

export interface X25519KeyPairBase64 {
  publicKeyDerBase64: string;
  privateKeyDerBase64: string;
}

export interface WrapRoomKeyParams {
  roomKeyBase64: string;
  senderPrivateKeyDerBase64: string;
  recipientPublicKeyDerBase64: string;
  docId: string;
  senderPeerId?: string;
  recipientPeerId?: string;
}

export interface WrappedRoomKeyEnvelope {
  v: 2;
  alg: 'x25519-hkdf-sha256-aes-256-gcm';
  docId: string;
  saltBase64: string;
  ivBase64: string;
  tagBase64: string;
  wrappedKeyBase64: string;
  senderPublicKeyDerBase64: string;
  senderPeerId?: string;
  recipientPeerId?: string;
  createdAt: number;
}

export interface UnwrapRoomKeyParams {
  envelope: WrappedRoomKeyEnvelope;
  recipientPrivateKeyDerBase64: string;
  senderPublicKeyDerBase64: string;
}

export interface E2eeOpaqueEnvelope {
  v: 2;
  alg: 'x25519-aes-256-gcm';
  docId: string;
  ivBase64: string;
  tagBase64: string;
  ciphertextBase64: string;
  senderPeerId?: string;
  updatedAt: number;
}

export interface RegisteredPeerPublicKey {
  peerId: string;
  publicKeyDerBase64: string;
  registeredAt: number;
}

const ROOM_KEY_BYTES = 32;
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

export function generateX25519KeyPair(): X25519KeyPairBase64 {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519', {
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  });
  return {
    publicKeyDerBase64: publicKey.toString('base64'),
    privateKeyDerBase64: privateKey.toString('base64'),
  };
}

export function generateSymmetricRoomKey(): string {
  return crypto.randomBytes(ROOM_KEY_BYTES).toString('base64');
}

function decodeExactKey(roomKeyBase64: string): Buffer {
  const buf = Buffer.from(roomKeyBase64, 'base64');
  if (buf.length !== ROOM_KEY_BYTES || buf.toString('base64') !== roomKeyBase64.trim()) {
    throw new Error('E2EE_INVALID_ROOM_KEY: Expected 32-byte base64 symmetric room key');
  }
  return buf;
}

function deriveWrapKey(privDerB64: string, pubDerB64: string, salt: Buffer, docId: string) {
  const privateKey = crypto.createPrivateKey({ key: Buffer.from(privDerB64, 'base64'), format: 'der', type: 'pkcs8' });
  const publicKey = crypto.createPublicKey({ key: Buffer.from(pubDerB64, 'base64'), format: 'der', type: 'spki' });
  if (privateKey.asymmetricKeyType !== 'x25519' || publicKey.asymmetricKeyType !== 'x25519') {
    throw new Error('E2EE_INVALID_KEY_TYPE: X25519 key pair required');
  }
  const shared = crypto.diffieHellman({ privateKey, publicKey });
  const info = Buffer.from(`oasis-v2-e2ee-wrap::${docId}`, 'utf8');
  return {
    wrappingKey: Buffer.from(crypto.hkdfSync('sha256', shared, salt, info, ROOM_KEY_BYTES)),
    privateKey,
  };
}

export function wrapRoomKeyForPeer(params: WrapRoomKeyParams): WrappedRoomKeyEnvelope {
  const roomKey = decodeExactKey(params.roomKeyBase64);
  const salt = crypto.randomBytes(16);
  const { wrappingKey, privateKey } = deriveWrapKey(
    params.senderPrivateKeyDerBase64,
    params.recipientPublicKeyDerBase64,
    salt,
    params.docId,
  );
  const iv = crypto.randomBytes(GCM_IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', wrappingKey, iv);
  cipher.setAAD(Buffer.from(params.docId, 'utf8'));
  const wrappedKey = Buffer.concat([cipher.update(roomKey), cipher.final()]);
  const senderPub = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' });

  return {
    v: 2,
    alg: 'x25519-hkdf-sha256-aes-256-gcm',
    docId: params.docId,
    saltBase64: salt.toString('base64'),
    ivBase64: iv.toString('base64'),
    tagBase64: cipher.getAuthTag().toString('base64'),
    wrappedKeyBase64: wrappedKey.toString('base64'),
    senderPublicKeyDerBase64: Buffer.from(senderPub).toString('base64'),
    ...(params.senderPeerId ? { senderPeerId: params.senderPeerId } : {}),
    ...(params.recipientPeerId ? { recipientPeerId: params.recipientPeerId } : {}),
    createdAt: Date.now(),
  };
}

export function unwrapRoomKeyFromPeer(params: UnwrapRoomKeyParams): string {
  const { envelope } = params;
  if (envelope.v !== 2 || envelope.alg !== 'x25519-hkdf-sha256-aes-256-gcm') {
    throw new Error('E2EE_UNSUPPORTED_WRAP_ENVELOPE');
  }
  const { wrappingKey } = deriveWrapKey(
    params.recipientPrivateKeyDerBase64,
    params.senderPublicKeyDerBase64,
    Buffer.from(envelope.saltBase64, 'base64'),
    envelope.docId,
  );
  const decipher = crypto.createDecipheriv('aes-256-gcm', wrappingKey, Buffer.from(envelope.ivBase64, 'base64'));
  decipher.setAAD(Buffer.from(envelope.docId, 'utf8'));
  decipher.setAuthTag(Buffer.from(envelope.tagBase64, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(envelope.wrappedKeyBase64, 'base64')), decipher.final()]);
  if (plain.length !== ROOM_KEY_BYTES) throw new Error('E2EE_UNWRAP_FAILED');
  return plain.toString('base64');
}

export function encryptE2eeCrdtPayload(
  plaintextBytes: Uint8Array,
  roomKeyBase64: string,
  docId: string,
  senderPeerId?: string,
): E2eeOpaqueEnvelope {
  const key = decodeExactKey(roomKeyBase64);
  const iv = crypto.randomBytes(GCM_IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`oasis-e2ee-v2::${docId}`, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintextBytes), cipher.final()]);
  return {
    v: 2,
    alg: 'x25519-aes-256-gcm',
    docId,
    ivBase64: iv.toString('base64'),
    tagBase64: cipher.getAuthTag().toString('base64'),
    ciphertextBase64: ciphertext.toString('base64'),
    ...(senderPeerId ? { senderPeerId } : {}),
    updatedAt: Date.now(),
  };
}

export function decryptE2eeCrdtPayload(envelope: E2eeOpaqueEnvelope, roomKeyBase64: string): Uint8Array {
  if (!isOpaqueE2eeEnvelope(envelope)) throw new Error('E2EE_INVALID_ENVELOPE');
  const key = decodeExactKey(roomKeyBase64);
  const iv = Buffer.from(envelope.ivBase64, 'base64');
  const tag = Buffer.from(envelope.tagBase64, 'base64');
  if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) {
    throw new Error('E2EE_INVALID_ENVELOPE: Bad IV or tag length');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(`oasis-e2ee-v2::${envelope.docId}`, 'utf8'));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(Buffer.from(envelope.ciphertextBase64, 'base64')), decipher.final()]);
  return new Uint8Array(plain);
}

export function isOpaqueE2eeEnvelope(v: unknown): v is E2eeOpaqueEnvelope {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Partial<E2eeOpaqueEnvelope>;
  return (
    r.v === 2 &&
    r.alg === 'x25519-aes-256-gcm' &&
    typeof r.docId === 'string' &&
    r.docId.length > 0 &&
    typeof r.ivBase64 === 'string' &&
    r.ivBase64.length > 0 &&
    typeof r.tagBase64 === 'string' &&
    r.tagBase64.length > 0 &&
    typeof r.ciphertextBase64 === 'string' &&
    typeof r.updatedAt === 'number'
  );
}

/** Zero-knowledge mailbox holding ONLY X25519 public keys and peer-wrapped room keys per trip. */
export class E2eeKeyMailbox {
  private publicKeysByTrip = new Map<string, Map<string, RegisteredPeerPublicKey>>();
  private wrappedKeysByTrip = new Map<string, WrappedRoomKeyEnvelope[]>();

  public registerPublicKey(tripId: string, peerId: string, publicKeyDerBase64: string): void {
    const pub = crypto.createPublicKey({ key: Buffer.from(publicKeyDerBase64, 'base64'), format: 'der', type: 'spki' });
    if (pub.asymmetricKeyType !== 'x25519') throw new Error('E2EE_INVALID_PUBLIC_KEY');
    const byPeer = this.publicKeysByTrip.get(tripId) ?? new Map<string, RegisteredPeerPublicKey>();
    byPeer.set(peerId, { peerId, publicKeyDerBase64, registeredAt: Date.now() });
    this.publicKeysByTrip.set(tripId, byPeer);
  }

  public storeWrappedKey(tripId: string, envelope: WrappedRoomKeyEnvelope): void {
    if (envelope.v !== 2 || envelope.alg !== 'x25519-hkdf-sha256-aes-256-gcm' || !envelope.wrappedKeyBase64) {
      throw new Error('E2EE_INVALID_WRAPPED_ENVELOPE');
    }
    const list = this.wrappedKeysByTrip.get(tripId) ?? [];
    list.push(envelope);
    this.wrappedKeysByTrip.set(tripId, list);
  }

  public getTripMailbox(tripId: string, recipientPeerId?: string, docId?: string) {
    const publicKeys = Array.from(this.publicKeysByTrip.get(tripId)?.values() ?? []);
    const wrappedKeys = (this.wrappedKeysByTrip.get(tripId) ?? []).filter(
      (k) =>
        (!recipientPeerId || !k.recipientPeerId || k.recipientPeerId === recipientPeerId) &&
        (!docId || k.docId === docId),
    );
    return { publicKeys, wrappedKeys };
  }
}
