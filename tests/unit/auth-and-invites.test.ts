import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AuthService,
  buildInviteLinks,
  InviteService,
  MultiDocTripRoom,
  parseInviteTokenFromUrl,
  wrapBackstageOnly,
  type CrdtActor,
} from '@oasis/shared';
import {
  AuthVaultSqliteStore,
  LATEST_SQLITE_SCHEMA_VERSION,
  OasisSqliteStore,
} from '../../apps/desktop-electron/src';

describe('Layer 7 — User Auth, Forgot Password Replay Protection & Role-Scoped Workspace Invites', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('1. signs up with PBKDF2 hash, signs in, supports Passkey + OAuth hooks, and enforces single-use Forgot Password revoking old sessions', async () => {
    const delivered: string[] = [];
    const auth = new AuthService({
      signingSecret: 'test-auth-secret-v7',
      onDeliverEmail: (msg) => {
        if (msg.resetToken) delivered.push(msg.resetToken);
      },
    });

    // Weak password rejected
    await expect(
      auth.signUp({ email: 'maya@oasis.travel', password: 'short', displayName: 'Maya Lin', archetype: 'vo_ts_vc_member' }),
    ).rejects.toThrow();

    const signedUp = await auth.signUp({
      email: 'Maya@Oasis.travel',
      password: 'OasisPassword2027',
      displayName: 'Maya Lin',
      archetype: 'vo_ts_vc_member',
    });
    expect(signedUp.user.email).toBe('maya@oasis.travel');
    expect(signedUp.user.archetype).toBe('vo_ts_vc_member');
    expect(await auth.isSessionValid(signedUp.session.accessToken)).toBe(true);

    // Wrong password rejected; valid password issues a second session
    await expect(auth.signIn({ email: 'maya@oasis.travel', password: 'WrongPassword99' })).rejects.toThrow();
    const secondLogin = await auth.signIn({ email: 'maya@oasis.travel', password: 'OasisPassword2027' });
    expect(await auth.isSessionValid(secondLogin.session.accessToken)).toBe(true);

    // Passkey headless capability fallback & OAuth hook
    const passkeyRes = await auth.signInWithPasskey({ email: 'maya@oasis.travel' });
    expect(passkeyRes.assertion.usedWebAuthnBrowserApi).toBe(false);
    expect(await auth.isSessionValid(passkeyRes.session.accessToken)).toBe(true);

    const oauthStart = auth.buildOAuthAuthorizeUrl('google', 'https://app.oasis.travel/cb');
    expect(oauthStart.url).toContain('state=');
    const oauthDone = await auth.signInWithOAuthCallback({
      provider: 'google',
      code: 'auth-code-123',
      state: oauthStart.state,
      email: 'alex@oasis.travel',
      displayName: 'Alex Rivera',
      archetype: 'solo_in_group',
    });
    expect(oauthDone.user.email).toBe('alex@oasis.travel');
    // OAuth state replay rejected
    await expect(
      auth.signInWithOAuthCallback({
        provider: 'google',
        code: 'auth-code-123',
        state: oauthStart.state,
        email: 'alex@oasis.travel',
        displayName: 'Alex Rivera',
      }),
    ).rejects.toThrow();

    // Forgot Password: 15m single-use token logged to dev inbox & revokes all prior sessions
    const now = Date.now();
    const resetReq = await auth.requestPasswordReset('maya@oasis.travel', { nowMs: now });
    expect(resetReq.record.expiresAt - now).toBe(15 * 60 * 1000);
    expect(delivered).toContain(resetReq.record.token);
    expect(auth.getDevInbox().some((m) => m.resetToken === resetReq.record.token)).toBe(true);

    // Expired reset token rejected
    await expect(
      auth.confirmPasswordReset(resetReq.record.token, 'RotatedSecret2028', now + 16 * 60 * 1000),
    ).rejects.toThrow();

    // Valid reset rotates password and revokes ALL prior sessions
    const rotated = await auth.confirmPasswordReset(resetReq.record.token, 'RotatedSecret2028', now + 60_000);
    expect(rotated.revokedSessionCount).toBeGreaterThanOrEqual(3);
    expect(await auth.isSessionValid(signedUp.session.accessToken)).toBe(false);
    expect(await auth.isSessionValid(secondLogin.session.accessToken)).toBe(false);
    expect(await auth.isSessionValid(passkeyRes.session.accessToken)).toBe(false);

    // Replayed reset token rejected
    await expect(
      auth.confirmPasswordReset(resetReq.record.token, 'AnotherSecret2029', now + 120_000),
    ).rejects.toThrow();

    // Old password rejected, new password accepted
    await expect(auth.signIn({ email: 'maya@oasis.travel', password: 'OasisPassword2027' })).rejects.toThrow();
    const freshLogin = await auth.signIn({ email: 'maya@oasis.travel', password: 'RotatedSecret2028' });
    expect(await auth.isSessionValid(freshLogin.session.accessToken)).toBe(true);
  });

  it('2. creates Organizer-only scoped invites and enforces Viewer read-only + Backstage/DM isolation on MultiDocTripRoom', async () => {
    const invites = new InviteService({ signingSecret: 'test-invite-secret-v7' });
    const tripId = 'trip-maui-invite-test';
    const room = new MultiDocTripRoom({
      tripId,
      title: 'Maui Invite Test',
      destination: 'Maui, Hawaii',
      dates: 'Jul 12–19, 2027',
      constitution: {
        goals: ['oceanfront'],
        pace: 0.45,
      },
    });

    const organizer: CrdtActor = {
      peerId: 'user-elena',
      displayName: 'Elena Advisor',
      role: 'Organizer',
      archetype: 'travel_agent',
    };
    room.setBackstageFinancials(
      organizer,
      'item-hero-1',
      wrapBackstageOnly({
        commissionPercent: 14,
        grossClientRate: 1200,
        netRate: 1032,
        agencyMarkup: 0,
        hostSplitPercent: 80,
        gdsBookingClass: 'J',
        consortiumProgram: 'Marriott STARS',
        clientConsortiumPerks: ['Daily Breakfast'],
        internalSupplierNotes: 'Confidential net margin',
      }),
    );
    room.sendDirectMessage(organizer, '@oasis', { body: 'Secret whisper cap $250', whisperCapUsd: 250 });

    // Non-organizers cannot create invites
    await expect(
      invites.createInvite({ tripId, inviterUserId: 'user-guest', inviterRole: 'Viewer', role: 'Editor' }),
    ).rejects.toThrow();

    // Organizer creates Viewer invite & parses both oasis:// and https:// URLs
    const viewerInvite = await invites.createInvite({
      tripId,
      inviterUserId: organizer.peerId,
      inviterRole: 'Organizer',
      role: 'Viewer',
      recipientEmail: 'viewer@oasis.travel',
    });
    const links = buildInviteLinks(viewerInvite.token);
    expect(links.deepLink).toContain('oasis://invite?token=');
    expect(links.webUrl).toContain('https://app.oasis.travel/invite?token=');
    expect(parseInviteTokenFromUrl(links.deepLink)).toBe(viewerInvite.token);
    expect(parseInviteTokenFromUrl(links.webUrl)).toBe(viewerInvite.token);

    // Accepting as Viewer grants public_room ONLY (never advisor_backstage or other peers' DMs)
    const acceptedViewer = await invites.acceptInvite({
      token: viewerInvite.token,
      userId: 'user-viewer',
      displayName: 'Guest Viewer',
      archetype: 'solo_in_group',
      room,
    });
    expect(acceptedViewer.accepted).toBe(true);
    expect(acceptedViewer.role).toBe('Viewer');
    expect(acceptedViewer.grantedScopes).toEqual(['public_room']);

    const viewerActor: CrdtActor = {
      peerId: 'user-viewer',
      displayName: 'Guest Viewer',
      role: 'Viewer',
      archetype: 'solo_in_group',
    };
    expect(() => room.castVote(viewerActor, 'item-hero-1', 'upvote')).toThrow();
    expect(() => room.getBackstageFinancials(viewerActor, 'item-hero-1')).toThrow();
    expect(() => room.readDirectMessages(viewerActor, organizer.peerId, '@oasis')).toThrow();
    expect(room.readDirectMessages(viewerActor, viewerActor.peerId, '@oasis')).toHaveLength(0);

    // Organizer invite accepted by travel_agent grants advisor_backstage
    const advisorInvite = await invites.createInvite({
      tripId,
      inviterUserId: organizer.peerId,
      inviterRole: 'Organizer',
      role: 'Organizer',
    });
    const acceptedAdvisor = await invites.acceptInvite({
      token: advisorInvite.token,
      userId: 'user-partner-agent',
      displayName: 'Partner Agent',
      archetype: 'travel_agent',
      room,
    });
    expect(acceptedAdvisor.grantedScopes).toContain('advisor_backstage');
  });

  it('3. persists v6 auth_sessions and workspace_invites in SQLite with session revocation', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v6-auth-'));
    tempDirs.push(dir);
    const db = new OasisSqliteStore(path.join(dir, 'oasis-v2.sqlite'));
    expect(db.getUserVersion()).toBe(LATEST_SQLITE_SCHEMA_VERSION);
    expect(db.getUserVersion()).toBeGreaterThanOrEqual(6);

    const avStore = new AuthVaultSqliteStore(db);
    avStore.upsertAuthSession({
      sessionId: 'sess-1',
      userId: 'user-maya',
      email: 'maya@oasis.travel',
      displayName: 'Maya Lin',
      archetype: 'vo_ts_vc_member',
      tokenHash: 'hash_abc123',
      refreshHandle: 'ref_123',
      expiresAt: Date.now() + 86_400_000,
    });
    expect(avStore.listAuthSessions('user-maya')).toHaveLength(1);
    avStore.revokeAllUserSessions('user-maya');
    expect(avStore.listAuthSessions('user-maya')[0]?.revoked).toBe(true);

    avStore.upsertWorkspaceInvite({
      inviteId: 'inv-1',
      tripId: 'trip-maui',
      inviterUserId: 'user-maya',
      role: 'Editor',
      tokenHash: 'inv_hash_1',
      recipientEmail: 'alex@oasis.travel',
      expiresAt: Date.now() + 86_400_000,
    });
    avStore.markInviteAccepted('inv-1', 'user-alex');
    expect(avStore.getWorkspaceInvite('inv-1')?.acceptedByUserId).toBe('user-alex');
    db.close();
  });
});
