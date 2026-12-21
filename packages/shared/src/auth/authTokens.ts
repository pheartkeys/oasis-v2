import type { AuthUser, DevInboxEmail, OAuthProviderKind, PasskeyAssertionResult } from './authTypes';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  randomSafeId,
  signHmacBase64Url,
  tryBrowserPasskeyGet,
  utf8ToBytes,
  verifyHmacBase64Url,
} from './cryptoHelpers';

export async function createSignedToken(
  prefix: string,
  payload: Record<string, unknown>,
  secret: string,
): Promise<string> {
  const payloadB64 = bytesToBase64Url(utf8ToBytes(JSON.stringify(payload)));
  const sig = await signHmacBase64Url(payloadB64, secret);
  return `${prefix}.${payloadB64}.${sig}`;
}

export async function verifySignedToken<T extends Record<string, unknown>>(
  token: string,
  expectedPrefix: string,
  secret: string,
): Promise<T | null> {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== expectedPrefix) return null;
  const [, payloadB64, sig] = parts;
  const ok = await verifyHmacBase64Url(payloadB64, sig, secret);
  if (!ok) return null;
  try {
    return JSON.parse(bytesToUtf8(base64UrlToBytes(payloadB64))) as T;
  } catch {
    return null;
  }
}

export function buildProviderAuthorizeUrl(
  provider: OAuthProviderKind,
  redirectUri: string,
  state: string,
  scopes?: readonly string[],
): string {
  const base =
    provider === 'google'
      ? 'https://accounts.google.com/o/oauth2/v2/auth'
      : 'https://appleid.apple.com/auth/authorize';
  const params = new URLSearchParams({
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: (scopes ?? ['openid', 'email', 'profile']).join(' '),
    state,
  });
  return `${base}?${params.toString()}`;
}

export function buildResetDevInboxEmail(
  to: string,
  token: string,
  webBaseUrl: string,
  nowMs: number,
): DevInboxEmail {
  const resetUrl = `${webBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
  return {
    id: randomSafeId('mail'),
    to,
    subject: 'Reset your Oasis password',
    bodyText: `Use this single-use link within 15 minutes to reset your password: ${resetUrl}`,
    resetToken: token,
    resetUrl,
    createdAt: nowMs,
  };
}

export async function buildPasskeyAssertion(params: {
  user: AuthUser;
  credentialId: string;
  challenge: string;
  rpId: string;
  webBaseUrl: string;
  signingSecret: string;
  browserRes: Awaited<ReturnType<typeof tryBrowserPasskeyGet>>;
}): Promise<PasskeyAssertionResult> {
  const clientDataJSON =
    params.browserRes.clientDataJSON ??
    bytesToBase64Url(
      utf8ToBytes(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: params.challenge,
          origin: params.webBaseUrl,
        }),
      ),
    );
  const authenticatorData =
    params.browserRes.authenticatorData ?? bytesToBase64Url(utf8ToBytes(`oasis_rp:${params.rpId}`));
  const signature =
    params.browserRes.signature ??
    (await signHmacBase64Url(
      `${params.credentialId}.${authenticatorData}.${clientDataJSON}`,
      params.signingSecret,
    ));

  return {
    credentialId: params.credentialId,
    email: params.user.email,
    userId: params.user.id,
    authenticatorData,
    clientDataJSON,
    signature,
    usedWebAuthnBrowserApi: params.browserRes.usedBrowserApi,
  };
}
