import crypto from 'node:crypto';
import type http from 'node:http';
import type { RoomRole, UserArchetypeId } from '@oasis/shared';
import type { E2eeKeyMailbox, WrappedRoomKeyEnvelope } from './e2eeKeyExchange';
import type { PushNotificationEvent, PushNotificationService, WebPushSubscriptionInput } from './pushNotificationService';
import { issueSignedRoomToken, verifySignedRoomToken } from './relayAuthAndCrypto';

export interface RelayAuthUser { id: string; email: string; displayName: string; archetype: UserArchetypeId; createdAt: number; }
export interface RelayAuthSession {
  sessionId: string; userId: string; email: string; displayName: string; archetype: UserArchetypeId;
  accessToken: string; issuedAt: number; expiresAt: number; revoked: boolean;
}
export interface RelayDevInboxMessage { id: string; to: string; subject: string; resetToken: string; expiresAt: number; createdAt: number; }
export interface RelayInviteRecord {
  inviteId: string; token: string; tripId: string; role: RoomRole; inviterUserId: string;
  recipientEmail?: string; issuedAt: number; expiresAt: number; acceptedBy: string[];
}
export interface RelayHealthStats {
  connectedPeers: number; persistedDocs: number; lidClosedWatchers: number; e2eeDocs: number; pushSubscriptions: number;
}
export interface RelayHttpRouterOptions {
  secret: string; pushService: PushNotificationService; e2eeMailbox: E2eeKeyMailbox;
  getHealthStats: () => RelayHealthStats; requireIceAuth?: boolean;
}

interface StoredAccount { user: RelayAuthUser; saltHex: string; hashHex: string; }
interface ResetTokenRecord { token: string; userId: string; email: string; expiresAt: number; usedAt: number | null; }

const VALID_ROLES = new Set<RoomRole>(['Organizer', 'Editor', 'Viewer']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_TTL_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const CORS_HEADERS = {
  'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function writeJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, CORS_HEADERS);
  res.end(JSON.stringify(body));
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (c: Buffer) => { total += c.length; if (total > 262_144) reject(new Error('Payload too large')); else chunks.push(c); });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>); }
      catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function verifyScrypt(password: string, saltHex: string, expectedHex: string): boolean {
  const computed = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return computed.length === expected.length && crypto.timingSafeEqual(computed, expected);
}

export class RelayHttpRouter {
  private readonly opts: RelayHttpRouterOptions;
  private readonly accountsByEmail = new Map<string, StoredAccount>();
  private readonly accountsById = new Map<string, StoredAccount>();
  private readonly sessions = new Map<string, RelayAuthSession>();
  private readonly resetTokens = new Map<string, ResetTokenRecord>();
  private readonly devInbox: RelayDevInboxMessage[] = [];
  private readonly invites = new Map<string, RelayInviteRecord>();

  constructor(opts: RelayHttpRouterOptions) { this.opts = opts; }
  public verifyAccessToken(token: string, now = Date.now()): RelayAuthSession | null {
    const s = this.sessions.get(token);
    return !s || s.revoked || s.expiresAt < now ? null : s;
  }
  private extractToken(req: http.IncomingMessage, url: URL): string | null {
    const hdr = req.headers.authorization;
    return hdr?.startsWith('Bearer ') ? hdr.slice(7).trim() : url.searchParams.get('token');
  }
  private issueSession(user: RelayAuthUser): RelayAuthSession {
    const now = Date.now();
    const session: RelayAuthSession = {
      sessionId: `sess_${crypto.randomBytes(10).toString('hex')}`, userId: user.id, email: user.email,
      displayName: user.displayName, archetype: user.archetype, accessToken: crypto.randomBytes(32).toString('base64url'),
      issuedAt: now, expiresAt: now + SESSION_TTL_MS, revoked: false,
    };
    this.sessions.set(session.accessToken, session);
    return session;
  }

  public async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (req.method === 'OPTIONS') return writeJson(res, 204, {});
    const url = new URL(req.url ?? '/', 'http://localhost');
    const key = `${req.method ?? 'GET'} ${url.pathname}`;

    if (key === 'GET /health') return writeJson(res, 200, { ok: true, protocolVersion: '2.0.0', ...this.opts.getHealthStats() });
    if (key === 'GET /api/auth/dev-inbox') {
      const email = url.searchParams.get('email')?.trim().toLowerCase();
      return writeJson(res, 200, { ok: true, messages: email ? this.devInbox.filter((m) => m.to === email) : [...this.devInbox] });
    }
    if (key === 'GET /api/rtc/ice-config') return this.handleIceConfig(req, res, url);
    if (key === 'GET /api/push/vapid-public-key') {
      const publicKey = this.opts.pushService.getVapidPublicKey();
      return writeJson(res, 200, { ok: true, publicKey, vapidPublicKey: publicKey });
    }
    if (key === 'GET /api/e2ee/keys') {
      const tripId = url.searchParams.get('tripId')?.trim();
      if (!tripId) return writeJson(res, 400, { ok: false, error: 'tripId query param required' });
      const peer = url.searchParams.get('recipientPeerId') ?? url.searchParams.get('peerId') ?? undefined;
      return writeJson(res, 200, { ok: true, tripId, ...this.opts.e2eeMailbox.getTripMailbox(tripId, peer, url.searchParams.get('docId') ?? undefined) });
    }

    if (req.method === 'POST') {
      let body: Record<string, unknown>;
      try { body = await readJsonBody(req); }
      catch (err) { return writeJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Bad request' }); }
      if (url.pathname === '/api/auth/signup') return this.handleSignup(res, body);
      if (url.pathname === '/api/auth/signin') return this.handleSignin(res, body);
      if (url.pathname === '/api/auth/forgot-password') return this.handleForgotPassword(res, body);
      if (url.pathname === '/api/auth/reset-password') return this.handleResetPassword(res, body);
      if (url.pathname === '/api/invites') return this.handleCreateInvite(req, res, url, body);
      if (url.pathname === '/api/invites/accept') return this.handleAcceptInvite(req, res, url, body);
      if (url.pathname === '/api/push/subscribe') return this.handlePushSubscribe(res, body);
      if (url.pathname === '/api/push/dispatch') return this.handlePushDispatch(res, body);
      if (url.pathname === '/api/e2ee/keys') return this.handlePostE2eeKeys(res, body);
    }
    res.writeHead(404); res.end('Not Found');
  }

  private handleSignup(res: http.ServerResponse, body: Record<string, unknown>): void {
    const email = String(body.email ?? '').trim().toLowerCase(), password = String(body.password ?? '');
    if (!EMAIL_RE.test(email) || password.length < 8) return writeJson(res, 400, { ok: false, error: 'Valid email and password (>= 8 chars) required' });
    if (this.accountsByEmail.has(email)) return writeJson(res, 409, { ok: false, error: 'Account already exists' });
    const salt = crypto.randomBytes(16);
    const user: RelayAuthUser = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`, email, displayName: String(body.displayName ?? email.split('@')[0]).trim(),
      archetype: (body.archetype as UserArchetypeId | undefined) ?? 'solo_traveler', createdAt: Date.now(),
    };
    const stored: StoredAccount = { user, saltHex: salt.toString('hex'), hashHex: crypto.scryptSync(password, salt, 64).toString('hex') };
    this.accountsByEmail.set(email, stored);
    this.accountsById.set(user.id, stored);
    const session = this.issueSession(user);
    writeJson(res, 201, { ok: true, user, session, accessToken: session.accessToken });
  }

  private handleSignin(res: http.ServerResponse, body: Record<string, unknown>): void {
    const email = String(body.email ?? '').trim().toLowerCase(), password = String(body.password ?? '');
    const acc = this.accountsByEmail.get(email);
    if (!acc || !verifyScrypt(password, acc.saltHex, acc.hashHex)) {
      if (!acc) crypto.scryptSync(password || 'dummy', Buffer.alloc(16, 1), 64);
      return writeJson(res, 401, { ok: false, error: 'Invalid email or password' });
    }
    const session = this.issueSession(acc.user);
    writeJson(res, 200, { ok: true, user: acc.user, session, accessToken: session.accessToken });
  }

  private handleForgotPassword(res: http.ServerResponse, body: Record<string, unknown>): void {
    const email = String(body.email ?? '').trim().toLowerCase();
    const acc = this.accountsByEmail.get(email);
    if (acc) {
      const now = Date.now(), token = crypto.randomBytes(24).toString('base64url'), expiresAt = now + RESET_TTL_MS;
      this.resetTokens.set(token, { token, userId: acc.user.id, email, expiresAt, usedAt: null });
      const msg: RelayDevInboxMessage = { id: `mail_${crypto.randomBytes(6).toString('hex')}`, to: email, subject: 'Oasis Password Reset (15m single-use)', resetToken: token, expiresAt, createdAt: now };
      this.devInbox.push(msg);
      if (process.env.SMTP_WEBHOOK_URL) void fetch(process.env.SMTP_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(msg) }).catch(() => {});
    }
    writeJson(res, 200, { ok: true, expiresInSec: 900 });
  }

  private handleResetPassword(res: http.ServerResponse, body: Record<string, unknown>): void {
    const token = String(body.token ?? '').trim(), newPassword = String(body.newPassword ?? body.password ?? ''), now = Date.now();
    const rec = this.resetTokens.get(token);
    if (!rec || rec.usedAt !== null || rec.expiresAt < now || newPassword.length < 8) {
      return writeJson(res, 400, { ok: false, error: 'Invalid, expired, or already-used reset token' });
    }
    const acc = this.accountsById.get(rec.userId);
    if (!acc) return writeJson(res, 400, { ok: false, error: 'Account not found' });
    rec.usedAt = now;
    const salt = crypto.randomBytes(16);
    acc.saltHex = salt.toString('hex');
    acc.hashHex = crypto.scryptSync(newPassword, salt, 64).toString('hex');
    let revokedSessions = 0;
    for (const s of this.sessions.values()) if (s.userId === acc.user.id && !s.revoked) { s.revoked = true; revokedSessions += 1; }
    writeJson(res, 200, { ok: true, revokedSessions });
  }

  private handleCreateInvite(req: http.IncomingMessage, res: http.ServerResponse, url: URL, body: Record<string, unknown>): void {
    const tok = this.extractToken(req, url), sess = tok ? this.verifyAccessToken(tok) : null;
    if (((body.inviterRole as RoomRole | undefined) ?? 'Organizer') !== 'Organizer') return writeJson(res, 403, { ok: false, error: 'Only Organizer can create invites' });
    const tripId = String(body.tripId ?? '').trim(), role = body.role as RoomRole;
    if (!tripId || !VALID_ROLES.has(role)) return writeJson(res, 400, { ok: false, error: 'Valid tripId and role required' });
    const now = Date.now(), ttlMs = typeof body.ttlMs === 'number' ? body.ttlMs : Number(body.ttlSec ?? 86400) * 1000;
    const invite: RelayInviteRecord = {
      inviteId: `inv_${crypto.randomBytes(8).toString('hex')}`, token: `oinv_${crypto.randomBytes(24).toString('base64url')}`,
      tripId, role, inviterUserId: String(body.inviterUserId ?? sess?.userId ?? 'organizer'),
      recipientEmail: body.recipientEmail ? String(body.recipientEmail).trim().toLowerCase() : undefined,
      issuedAt: now, expiresAt: now + ttlMs, acceptedBy: [],
    };
    this.invites.set(invite.token, invite);
    writeJson(res, 201, { ok: true, invite, token: invite.token, expiresAt: invite.expiresAt });
  }

  private handleAcceptInvite(req: http.IncomingMessage, res: http.ServerResponse, url: URL, body: Record<string, unknown>): void {
    const tok = this.extractToken(req, url), sess = tok ? this.verifyAccessToken(tok) : null;
    const invite = this.invites.get(String(body.token ?? '').trim());
    if (!invite || invite.expiresAt < Date.now()) return writeJson(res, 400, { ok: false, error: 'Invalid or expired invite' });
    const email = String(body.email ?? sess?.email ?? '').trim().toLowerCase();
    if (invite.recipientEmail && email && invite.recipientEmail !== email) return writeJson(res, 403, { ok: false, error: 'Invite restricted to another email' });
    const peerId = String(body.peerId ?? body.userId ?? sess?.userId ?? `peer_${crypto.randomBytes(4).toString('hex')}`);
    const archetype = (body.archetype as UserArchetypeId | undefined) ?? sess?.archetype ?? 'solo_traveler';
    invite.acceptedBy.push(peerId);
    const roomToken = issueSignedRoomToken({ tripId: invite.tripId, peerId, role: invite.role, archetype }, this.opts.secret);
    writeJson(res, 200, { ok: true, tripId: invite.tripId, role: invite.role, peerId, archetype, roomToken, readOnly: invite.role === 'Viewer' });
  }

  private handleIceConfig(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    if (this.opts.requireIceAuth !== false) {
      const tok = this.extractToken(req, url);
      if (!tok || !(this.verifyAccessToken(tok) || verifySignedRoomToken(tok, this.opts.secret))) {
        return writeJson(res, 401, { ok: false, error: 'Bearer auth or signed room token required' });
      }
    }
    const turnUrls = (process.env.TURN_URLS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const iceServers: Array<{ urls: string[]; username?: string; credential?: string }> = [...DEFAULT_STUN];
    if (turnUrls.length > 0) iceServers.push({ urls: turnUrls, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
    writeJson(res, 200, { ok: true, livekitUrl: process.env.LIVEKIT_URL ?? null, iceServers });
  }

  private handlePushSubscribe(res: http.ServerResponse, body: Record<string, unknown>): void {
    try {
      const raw = (body.subscription as Record<string, unknown> | undefined) ?? body;
      const subscription = this.opts.pushService.subscribe({ ...(body as unknown as WebPushSubscriptionInput), ...(raw as unknown as WebPushSubscriptionInput) });
      writeJson(res, 201, { ok: true, subscription });
    } catch (err) { writeJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Invalid subscription' }); }
  }
  private handlePushDispatch(res: http.ServerResponse, body: Record<string, unknown>): void {
    try {
      const deliveries = this.opts.pushService.dispatchNotification(body as unknown as PushNotificationEvent);
      writeJson(res, 200, { ok: true, dispatched: deliveries.length, deliveries });
    } catch (err) { writeJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Invalid notification event' }); }
  }
  private handlePostE2eeKeys(res: http.ServerResponse, body: Record<string, unknown>): void {
    if ('privateKeyDerBase64' in body || 'privateKey' in body || 'roomKeyBase64' in body) {
      return writeJson(res, 400, { ok: false, error: 'Plaintext or private keys are forbidden on zero-knowledge relay' });
    }
    const tripId = String(body.tripId ?? '').trim();
    if (!tripId) return writeJson(res, 400, { ok: false, error: 'tripId required' });
    try {
      if (typeof body.peerId === 'string' && typeof body.publicKeyDerBase64 === 'string') this.opts.e2eeMailbox.registerPublicKey(tripId, body.peerId, body.publicKeyDerBase64);
      const list = Array.isArray(body.wrappedKeys) ? body.wrappedKeys : body.wrappedKey ? [body.wrappedKey] : [];
      for (const env of list) this.opts.e2eeMailbox.storeWrappedKey(tripId, env as WrappedRoomKeyEnvelope);
      const mb = this.opts.e2eeMailbox.getTripMailbox(tripId);
      writeJson(res, 201, { ok: true, tripId, publicKeyCount: mb.publicKeys.length, wrappedKeyCount: mb.wrappedKeys.length });
    } catch (err) { writeJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Invalid E2EE key payload' }); }
  }
}