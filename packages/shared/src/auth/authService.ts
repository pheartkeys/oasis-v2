import type { UserArchetypeId } from '../types';
import {
  buildPasskeyAssertion,
  buildProviderAuthorizeUrl,
  buildResetDevInboxEmail,
  createSignedToken,
  verifySignedToken,
} from './authTokens';
import type {
  AuthMethod,
  AuthSession,
  AuthUser,
  DevInboxEmail,
  OAuthCallbackPayload,
  OAuthProviderKind,
  PasskeyAssertionResult,
  PasswordResetTokenRecord,
  SignInInput,
  SignUpInput,
} from './authTypes';
import {
  assertStrongPassword,
  assertValidEmail,
  bytesToBase64Url,
  hashPasswordPbkdf2,
  normalizeEmail,
  randomBytes,
  randomSafeId,
  tryBrowserPasskeyGet,
  verifyPasswordPbkdf2,
} from './cryptoHelpers';

export {
  assertStrongPassword,
  assertValidEmail,
  constantTimeEqual,
  hashPasswordPbkdf2,
  normalizeEmail,
  PBKDF2_ITERATIONS,
  verifyPasswordPbkdf2,
  type PasswordHashResult,
} from './cryptoHelpers';

const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RESET_TTL_MS = 15 * 60 * 1000;
const DEFAULT_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

interface StoredUserRecord {
  user: AuthUser;
  passwordHash: string | null;
  passwordSalt: string | null;
}

interface PendingOAuthState {
  provider: OAuthProviderKind;
  redirectUri: string;
  createdAt: number;
  expiresAt: number;
}

export interface AuthServiceOptions {
  signingSecret?: string;
  sessionTtlMs?: number;
  resetTokenTtlMs?: number;
  webBaseUrl?: string;
  onDeliverEmail?: (email: DevInboxEmail) => void | Promise<void>;
}

export class AuthService {
  private readonly signingSecret: string;
  private readonly sessionTtlMs: number;
  private readonly resetTokenTtlMs: number;
  private readonly webBaseUrl: string;
  private readonly onDeliverEmail?: (email: DevInboxEmail) => void | Promise<void>;

  private usersByEmail = new Map<string, StoredUserRecord>();
  private usersById = new Map<string, StoredUserRecord>();
  private sessionsById = new Map<string, AuthSession>();
  private sessionsByToken = new Map<string, AuthSession>();
  private resetRecordsById = new Map<string, PasswordResetTokenRecord>();
  private oauthStates = new Map<string, PendingOAuthState>();
  private devInbox: DevInboxEmail[] = [];

  constructor(options: AuthServiceOptions = {}) {
    this.signingSecret =
      options.signingSecret ?? `oasis_auth_${bytesToBase64Url(randomBytes(24))}`;
    this.sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
    this.resetTokenTtlMs = options.resetTokenTtlMs ?? DEFAULT_RESET_TTL_MS;
    this.webBaseUrl = (options.webBaseUrl ?? 'https://app.oasis.travel').replace(/\/+$/, '');
    this.onDeliverEmail = options.onDeliverEmail;
  }

  public async signUp(
    input: SignUpInput,
    nowMs: number = Date.now(),
  ): Promise<{ user: AuthUser; session: AuthSession }> {
    const email = assertValidEmail(input.email);
    assertStrongPassword(input.password);
    const displayName = input.displayName.trim();
    if (!displayName) throw new Error('AUTH_INVALID_DISPLAY_NAME: displayName is required');
    if (this.usersByEmail.has(email)) {
      throw new Error(`AUTH_EMAIL_EXISTS: An account already exists for "${email}"`);
    }

    const { hash, salt } = await hashPasswordPbkdf2(input.password);
    const user: AuthUser = {
      id: randomSafeId('usr'),
      email,
      displayName,
      archetype: input.archetype ?? 'solo_traveler',
      createdAt: nowMs,
      updatedAt: nowMs,
      emailVerified: false,
      passkeyCredentialIds: [],
      oauthProviders: [],
    };
    const record: StoredUserRecord = { user, passwordHash: hash, passwordSalt: salt };
    this.usersByEmail.set(email, record);
    this.usersById.set(user.id, record);
    const session = await this.issueSession(user, 'password', nowMs);
    return { user: this.cloneUser(user), session: { ...session } };
  }

  public async signIn(
    input: SignInInput,
    nowMs: number = Date.now(),
  ): Promise<{ user: AuthUser; session: AuthSession }> {
    const email = assertValidEmail(input.email);
    const record = this.usersByEmail.get(email);
    if (!record || !record.passwordHash || !record.passwordSalt) {
      throw new Error('AUTH_INVALID_CREDENTIALS: Invalid email or password');
    }
    const valid = await verifyPasswordPbkdf2(input.password, record.passwordHash, record.passwordSalt);
    if (!valid) throw new Error('AUTH_INVALID_CREDENTIALS: Invalid email or password');
    const session = await this.issueSession(record.user, 'password', nowMs);
    return { user: this.cloneUser(record.user), session: { ...session } };
  }

  public registerPasskey(userId: string, credentialId?: string): string {
    const record = this.usersById.get(userId);
    if (!record) throw new Error(`AUTH_USER_NOT_FOUND: Unknown userId "${userId}"`);
    const credId = credentialId ?? randomSafeId('pk');
    if (!record.user.passkeyCredentialIds.includes(credId)) {
      record.user.passkeyCredentialIds.push(credId);
      record.user.updatedAt = Date.now();
    }
    return credId;
  }

  public async signInWithPasskey(
    input: { email?: string; credentialId?: string; challenge?: string; rpId?: string },
    nowMs: number = Date.now(),
  ): Promise<{ user: AuthUser; session: AuthSession; assertion: PasskeyAssertionResult }> {
    const challenge = input.challenge ?? bytesToBase64Url(randomBytes(16));
    const rpId = input.rpId ?? 'app.oasis.travel';
    const browserRes = await tryBrowserPasskeyGet(challenge, rpId);
    const resolvedCredId = browserRes.credentialId ?? input.credentialId;

    const record = this.findUserForPasskey(input.email, resolvedCredId);
    if (!record) {
      throw new Error('AUTH_PASSKEY_NOT_FOUND: Registered email or passkey credentialId is required');
    }
    const credentialId =
      resolvedCredId ?? record.user.passkeyCredentialIds[0] ?? this.registerPasskey(record.user.id);
    if (!record.user.passkeyCredentialIds.includes(credentialId)) {
      record.user.passkeyCredentialIds.push(credentialId);
    }

    const assertion = await buildPasskeyAssertion({
      user: record.user,
      credentialId,
      challenge,
      rpId,
      webBaseUrl: this.webBaseUrl,
      signingSecret: this.signingSecret,
      browserRes,
    });
    const session = await this.issueSession(record.user, 'passkey', nowMs);
    return { user: this.cloneUser(record.user), session: { ...session }, assertion };
  }

  public buildOAuthAuthorizeUrl(
    provider: OAuthProviderKind,
    redirectUri: string,
    scopes?: readonly string[],
    nowMs: number = Date.now(),
  ): { url: string; state: string; provider: OAuthProviderKind } {
    const state = randomSafeId('oauth');
    this.oauthStates.set(state, {
      provider,
      redirectUri,
      createdAt: nowMs,
      expiresAt: nowMs + DEFAULT_OAUTH_STATE_TTL_MS,
    });
    return { url: buildProviderAuthorizeUrl(provider, redirectUri, state, scopes), state, provider };
  }

  public async signInWithOAuthCallback(
    payload: OAuthCallbackPayload,
    nowMs: number = Date.now(),
  ): Promise<{ user: AuthUser; session: AuthSession; isNewUser: boolean }> {
    const pending = this.oauthStates.get(payload.state);
    if (!pending || pending.provider !== payload.provider || nowMs > pending.expiresAt) {
      throw new Error('AUTH_INVALID_OAUTH_STATE: OAuth state is missing, mismatched, or expired');
    }
    if (!payload.code.trim()) {
      throw new Error('AUTH_INVALID_OAUTH_CODE: Authorization code is required');
    }
    this.oauthStates.delete(payload.state);

    const email = assertValidEmail(payload.email);
    let record = this.usersByEmail.get(email);
    let isNewUser = false;
    if (!record) {
      isNewUser = true;
      const user: AuthUser = {
        id: randomSafeId('usr'),
        email,
        displayName: payload.displayName?.trim() || email.split('@')[0],
        archetype: (payload.archetype ?? 'solo_traveler') as UserArchetypeId,
        createdAt: nowMs,
        updatedAt: nowMs,
        emailVerified: true,
        passkeyCredentialIds: [],
        oauthProviders: [payload.provider],
      };
      record = { user, passwordHash: null, passwordSalt: null };
      this.usersByEmail.set(email, record);
      this.usersById.set(user.id, record);
    } else if (!record.user.oauthProviders.includes(payload.provider)) {
      record.user.oauthProviders.push(payload.provider);
      record.user.emailVerified = true;
      record.user.updatedAt = nowMs;
    }

    const session = await this.issueSession(record.user, 'oauth', nowMs);
    return { user: this.cloneUser(record.user), session: { ...session }, isNewUser };
  }

  public async requestPasswordReset(
    emailInput: string,
    opts: { nowMs?: number; ttlMs?: number; onDeliverEmail?: (email: DevInboxEmail) => void | Promise<void> } = {},
  ): Promise<{ record: PasswordResetTokenRecord; email: DevInboxEmail }> {
    const email = assertValidEmail(emailInput);
    const userRecord = this.usersByEmail.get(email);
    if (!userRecord) throw new Error(`AUTH_USER_NOT_FOUND: No account found for "${email}"`);

    const nowMs = opts.nowMs ?? Date.now();
    const expiresAt = nowMs + (opts.ttlMs ?? this.resetTokenTtlMs);
    const tokenId = randomSafeId('rst');
    const token = await createSignedToken(
      'oasis_rst',
      { tid: tokenId, uid: userRecord.user.id, exp: expiresAt },
      this.signingSecret,
    );
    const record: PasswordResetTokenRecord = {
      tokenId,
      userId: userRecord.user.id,
      email,
      token,
      issuedAt: nowMs,
      expiresAt,
      usedAt: null,
    };
    this.resetRecordsById.set(tokenId, record);

    const inboxEmail = buildResetDevInboxEmail(email, token, this.webBaseUrl, nowMs);
    this.devInbox.push(inboxEmail);
    await opts.onDeliverEmail?.(inboxEmail);
    await this.onDeliverEmail?.(inboxEmail);
    return { record: { ...record }, email: { ...inboxEmail } };
  }

  public async confirmPasswordReset(
    token: string,
    newPassword: string,
    nowMs: number = Date.now(),
  ): Promise<{ user: AuthUser; revokedSessionCount: number }> {
    assertStrongPassword(newPassword);
    const parsed = await verifySignedToken<{ tid?: string }>(token, 'oasis_rst', this.signingSecret);
    const record = parsed?.tid ? this.resetRecordsById.get(parsed.tid) : undefined;
    if (!record || record.token !== token) {
      throw new Error('AUTH_INVALID_RESET_TOKEN: Invalid or tampered password reset token');
    }
    if (record.usedAt !== null) {
      throw new Error('AUTH_RESET_TOKEN_REPLAYED: Password reset token has already been used');
    }
    if (nowMs > record.expiresAt) {
      throw new Error('AUTH_RESET_TOKEN_EXPIRED: Password reset token has expired');
    }

    const userRecord = this.usersById.get(record.userId);
    if (!userRecord) throw new Error('AUTH_USER_NOT_FOUND: User no longer exists');

    const { hash, salt } = await hashPasswordPbkdf2(newPassword);
    userRecord.passwordHash = hash;
    userRecord.passwordSalt = salt;
    userRecord.user.updatedAt = nowMs;
    record.usedAt = nowMs;
    return { user: this.cloneUser(userRecord.user), revokedSessionCount: this.revokeAllUserSessions(record.userId) };
  }

  public isSessionValid(accessToken: string, nowMs: number = Date.now()): boolean {
    const session = this.sessionsByToken.get(accessToken);
    return Boolean(session && !session.revoked && nowMs <= session.expiresAt);
  }

  public revokeSession(sessionId: string): boolean {
    const session = this.sessionsById.get(sessionId);
    if (!session) return false;
    session.revoked = true;
    return true;
  }

  public revokeAllUserSessions(userId: string): number {
    let count = 0;
    for (const session of this.sessionsById.values()) {
      if (session.userId === userId && !session.revoked) {
        session.revoked = true;
        count += 1;
      }
    }
    return count;
  }

  public listActiveSessions(userId: string, nowMs: number = Date.now()): AuthSession[] {
    return Array.from(this.sessionsById.values())
      .filter((s) => s.userId === userId && !s.revoked && nowMs <= s.expiresAt)
      .map((s) => ({ ...s }));
  }

  public getUserByEmail(email: string): AuthUser | null {
    const record = this.usersByEmail.get(normalizeEmail(email));
    return record ? this.cloneUser(record.user) : null;
  }

  public getUserById(userId: string): AuthUser | null {
    const record = this.usersById.get(userId);
    return record ? this.cloneUser(record.user) : null;
  }

  public getDevInbox(): readonly DevInboxEmail[] {
    return this.devInbox.map((e) => ({ ...e }));
  }

  private async issueSession(user: AuthUser, authMethod: AuthMethod, nowMs: number): Promise<AuthSession> {
    const sessionId = randomSafeId('ses');
    const expiresAt = nowMs + this.sessionTtlMs;
    const accessToken = await createSignedToken(
      'oasis_at',
      { sid: sessionId, uid: user.id, exp: expiresAt },
      this.signingSecret,
    );
    const session: AuthSession = {
      sessionId,
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      archetype: user.archetype,
      accessToken,
      refreshHandle: randomSafeId('rfr', 18),
      issuedAt: nowMs,
      expiresAt,
      revoked: false,
      authMethod,
    };
    this.sessionsById.set(sessionId, session);
    this.sessionsByToken.set(session.accessToken, session);
    return session;
  }

  private findUserForPasskey(email?: string, credentialId?: string): StoredUserRecord | undefined {
    if (credentialId) {
      for (const rec of this.usersById.values()) {
        if (rec.user.passkeyCredentialIds.includes(credentialId)) return rec;
      }
    }
    return email ? this.usersByEmail.get(normalizeEmail(email)) : undefined;
  }

  private cloneUser(u: AuthUser): AuthUser {
    return {
      ...u,
      passkeyCredentialIds: [...u.passkeyCredentialIds],
      oauthProviders: [...u.oauthProviders],
    };
  }
}
