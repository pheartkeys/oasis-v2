import type { CrdtActor, CrdtDocScope, RoomRole } from '../crdt/crdtTypes';
import type { UserArchetypeId } from '../types';

export type OAuthProviderKind = 'google' | 'apple';

export type AuthMethod = 'password' | 'passkey' | 'oauth';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  archetype: UserArchetypeId;
  createdAt: number;
  updatedAt: number;
  emailVerified: boolean;
  passkeyCredentialIds: string[];
  oauthProviders: OAuthProviderKind[];
}

export interface AuthSession {
  sessionId: string;
  userId: string;
  email: string;
  displayName: string;
  archetype: UserArchetypeId;
  accessToken: string;
  refreshHandle: string;
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
  authMethod: AuthMethod;
}

export interface SignUpInput {
  email: string;
  password: string;
  displayName: string;
  archetype?: UserArchetypeId;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface PasswordResetTokenRecord {
  tokenId: string;
  userId: string;
  email: string;
  token: string;
  issuedAt: number;
  expiresAt: number;
  usedAt: number | null;
}

export interface DevInboxEmail {
  id: string;
  to: string;
  subject: string;
  bodyText: string;
  resetToken?: string;
  resetUrl?: string;
  createdAt: number;
}

export interface PasskeyAssertionResult {
  credentialId: string;
  email: string;
  userId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  usedWebAuthnBrowserApi: boolean;
}

export interface OAuthCallbackPayload {
  provider: OAuthProviderKind;
  code: string;
  state: string;
  email: string;
  displayName?: string;
  archetype?: UserArchetypeId;
  providerSubjectId?: string;
}

export interface WorkspaceInviteRecord {
  inviteId: string;
  token: string;
  tripId: string;
  inviterUserId: string;
  inviterRole: RoomRole;
  role: RoomRole;
  recipientEmail?: string;
  issuedAt: number;
  expiresAt: number;
  revokedAt: number | null;
  acceptedByUserIds: string[];
  deepLink: string;
  webUrl: string;
}

export interface InviteAcceptanceResult {
  accepted: boolean;
  inviteId: string;
  tripId: string;
  role: RoomRole;
  actor: CrdtActor | null;
  grantedScopes: CrdtDocScope[];
  publicReadOnly: boolean;
  reason?: string;
}
