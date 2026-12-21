import { create } from 'zustand';
import {
  AuthService, InviteService, parseInviteTokenFromUrl, tokenizeCardInput,
  type AuthSession, type AuthUser, type DevInboxEmail, type EncryptedVaultEnvelope,
  type InviteAcceptanceResult, type OAuthProviderKind, type RoomRole, type SignInInput,
  type SignUpInput, type TokenizeCardInput, type UserArchetypeId, type VaultCategory,
  type VaultGiftCardItem, type VaultItem, type VaultLoginItem, type VaultLoyaltyItem,
  type WorkspaceInviteRecord,
} from '@oasis/shared';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import {
  applyVaultEffectiveCostToSpatialStore, buildGiftCardVaultItem, buildLoginVaultItem,
  buildLoyaltyVaultItem, clearStoredEnvelopes, CLIPBOARD_CLEAR_SECONDS,
  createHydratedVaultForUser, enrollAcceptedPeerInRuntime, estimateVaultSavingsUsd,
  getDesktopAuthVaultBridge, GUEST_VAULT_USER_ID, persistEnvelopesForUser,
  resetVaultBaselineMap, syncLoyaltyToLayer4Wallet,
  type AddGiftCardItemInput, type AddLoginItemInput, type AddLoyaltyItemInput, type AuthModalTab,
} from './authVaultHelpers';
import { useSpatialStore } from './useSpatialStore';

export type { AddGiftCardItemInput, AddLoginItemInput, AddLoyaltyItemInput, AuthModalTab };

export interface AuthVaultStoreState {
  currentUser: AuthUser | null;
  currentSession: AuthSession | null;
  devInbox: DevInboxEmail[];
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  inviteModalOpen: boolean;
  pendingInviteToken: string | null;
  invites: WorkspaceInviteRecord[];
  lastInviteAcceptance: InviteAcceptanceResult | null;
  authError: string | null;
  vaultModalOpen: boolean;
  vaultUnlocked: boolean;
  vaultItems: VaultItem[];
  vaultEnvelopes: EncryptedVaultEnvelope[];
  vaultSearchQuery: string;
  vaultActiveTab: VaultCategory;
  vaultTotalSavingsEstimateUsd: number;
  vaultError: string | null;
  clipboardClearCountdownSec: number;
  clipboardClearLabel: string | null;

  setAuthModalOpen: (open: boolean, tab?: AuthModalTab) => void;
  setAuthModalTab: (tab: AuthModalTab) => void;
  setInviteModalOpen: (open: boolean, pendingToken?: string | null) => void;
  setPendingInviteToken: (token: string | null) => void;
  clearAuthError: () => void;
  signUp: (input: SignUpInput) => Promise<{ user: AuthUser; session: AuthSession }>;
  signIn: (input: SignInInput) => Promise<{ user: AuthUser; session: AuthSession }>;
  signInWithPasskey: (email?: string) => Promise<{ user: AuthUser; session: AuthSession }>;
  signInWithOAuth: (
    provider: OAuthProviderKind,
    opts?: { email?: string; displayName?: string; archetype?: UserArchetypeId },
  ) => Promise<{ user: AuthUser; session: AuthSession }>;
  requestPasswordReset: (email: string) => Promise<DevInboxEmail>;
  confirmPasswordReset: (token: string, newPassword: string) => Promise<{ revokedSessionCount: number }>;
  signOut: () => void;
  createTripInvite: (input: { role: RoomRole; recipientEmail?: string; tripId?: string }) => Promise<WorkspaceInviteRecord>;
  acceptTripInvite: (tokenOrUrl: string) => Promise<InviteAcceptanceResult>;
  setVaultModalOpen: (open: boolean) => void;
  setVaultSearchQuery: (query: string) => void;
  setVaultActiveTab: (tab: VaultCategory) => void;
  unlockVault: (passphrase: string) => Promise<void>;
  lockVault: () => void;
  addLoginItem: (input: AddLoginItemInput) => Promise<VaultLoginItem>;
  addCardItem: (input: TokenizeCardInput) => Promise<VaultItem>;
  addGiftCardItem: (input: AddGiftCardItemInput) => Promise<VaultGiftCardItem>;
  addLoyaltyItem: (input: AddLoyaltyItemInput) => Promise<VaultLoyaltyItem>;
  deleteVaultItem: (id: string) => void;
  copySecretWithAutoClear: (secret: string, label: string) => void;
  syncVaultToEffectiveCost: () => void;
  resetForTesting: () => void;
}

let authService = new AuthService({ signingSecret: 'oasis-v2-web-pwa-auth-secret' });
let inviteService = new InviteService({ signingSecret: 'oasis-v2-web-pwa-invite-secret' });
let initialVault = createHydratedVaultForUser(GUEST_VAULT_USER_ID);
let vaultService = initialVault.service;
let clipboardTimer: ReturnType<typeof setInterval> | null = null;

export const useAuthVaultStore = create<AuthVaultStoreState>((set, get) => {
  const bindAuthenticatedUser = (user: AuthUser, session: AuthSession) => {
    const hydrated = createHydratedVaultForUser(user.id);
    vaultService = hydrated.service;
    void getDesktopAuthVaultBridge()?.auth?.saveSession?.(session).catch(() => {});
    useTripRegistryStore.getState().setActiveArchetype(user.archetype);
    set({
      currentUser: user, currentSession: session, authError: null,
      vaultUnlocked: false, vaultItems: [], vaultEnvelopes: hydrated.envelopes, vaultTotalSavingsEstimateUsd: 0,
    });
    get().syncVaultToEffectiveCost();
  };

  const commitVaultChange = (item?: VaultItem) => {
    const userId = get().currentUser?.id ?? GUEST_VAULT_USER_ID;
    const envelopes = vaultService.exportEncryptedEnvelopes();
    const items = vaultService.listItems();
    persistEnvelopesForUser(userId, envelopes);
    if (item) {
      const env = envelopes.find((e) => e.itemId === item.id);
      if (env) void getDesktopAuthVaultBridge()?.vault?.saveItem?.(env).catch(() => {});
    }
    set({
      vaultItems: items, vaultEnvelopes: envelopes,
      vaultTotalSavingsEstimateUsd: estimateVaultSavingsUsd(items), vaultError: null,
    });
    get().syncVaultToEffectiveCost();
  };

  return {
    currentUser: null, currentSession: null, devInbox: [],
    authModalOpen: false, authModalTab: 'signin', inviteModalOpen: false,
    pendingInviteToken: null, invites: [], lastInviteAcceptance: null, authError: null,
    vaultModalOpen: false, vaultUnlocked: false, vaultItems: [],
    vaultEnvelopes: initialVault.envelopes, vaultSearchQuery: '', vaultActiveTab: 'login',
    vaultTotalSavingsEstimateUsd: 0, vaultError: null,
    clipboardClearCountdownSec: 0, clipboardClearLabel: null,

    setAuthModalOpen: (open, tab) => set((s) => ({ authModalOpen: open, authModalTab: tab ?? s.authModalTab, authError: null })),
    setAuthModalTab: (tab) => set({ authModalTab: tab, authError: null }),
    setInviteModalOpen: (open, pendingToken) =>
      set((s) => ({ inviteModalOpen: open, pendingInviteToken: pendingToken !== undefined ? pendingToken : s.pendingInviteToken, authError: null })),
    setPendingInviteToken: (token) => set({ pendingInviteToken: token }),
    clearAuthError: () => set({ authError: null }),

    signUp: async (input) => {
      try {
        const res = await authService.signUp(input);
        bindAuthenticatedUser(res.user, res.session);
        useSpatialStore.getState().setToast(`Signed up as ${res.user.displayName}`);
        return res;
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : 'Sign up failed' });
        throw err;
      }
    },

    signIn: async (input) => {
      try {
        const res = await authService.signIn(input);
        bindAuthenticatedUser(res.user, res.session);
        useSpatialStore.getState().setToast(`Welcome back, ${res.user.displayName}`);
        return res;
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : 'Sign in failed' });
        throw err;
      }
    },

    signInWithPasskey: async (email) => {
      try {
        const targetEmail = (email?.trim() || get().currentUser?.email || 'passkey.demo@oasis.travel').toLowerCase();
        if (!authService.getUserByEmail(targetEmail)) {
          const created = await authService.signUp({
            email: targetEmail, password: `Passkey_${Date.now()}_A1!`,
            displayName: targetEmail.split('@')[0].replace(/[._]/g, ' '),
            archetype: useTripRegistryStore.getState().activeArchetype,
          });
          authService.registerPasskey(created.user.id);
        }
        const res = await authService.signInWithPasskey({ email: targetEmail });
        bindAuthenticatedUser(res.user, res.session);
        useSpatialStore.getState().setToast(`Passkey verified for ${res.user.displayName}`);
        return { user: res.user, session: res.session };
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : 'Passkey authentication failed' });
        throw err;
      }
    },

    signInWithOAuth: async (provider, opts) => {
      try {
        const { state } = authService.buildOAuthAuthorizeUrl(provider, 'https://app.oasis.travel/auth/callback');
        const label = provider === 'google' ? 'Google' : 'Apple';
        const res = await authService.signInWithOAuthCallback({
          provider, code: `oauth_${provider}_${Date.now()}`, state,
          email: opts?.email ?? `traveler.${provider}@oasis.travel`,
          displayName: opts?.displayName ?? `${label} Traveler`,
          archetype: opts?.archetype ?? useTripRegistryStore.getState().activeArchetype,
        });
        bindAuthenticatedUser(res.user, res.session);
        useSpatialStore.getState().setToast(`Signed in with ${label} (${res.user.email})`);
        return { user: res.user, session: res.session };
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : 'OAuth sign in failed' });
        throw err;
      }
    },

    requestPasswordReset: async (email) => {
      try {
        const { email: inboxEmail } = await authService.requestPasswordReset(email);
        set({ devInbox: [...authService.getDevInbox()], authError: null });
        useSpatialStore.getState().setToast(`Password reset token delivered to Dev Inbox (${inboxEmail.to})`);
        return inboxEmail;
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : 'Password reset request failed' });
        throw err;
      }
    },

    confirmPasswordReset: async (token, newPassword) => {
      try {
        const res = await authService.confirmPasswordReset(token, newPassword);
        const cur = get().currentUser;
        if (cur && cur.id === res.user.id) {
          void getDesktopAuthVaultBridge()?.auth?.revokeAllSessions?.({ userId: cur.id }).catch(() => {});
          set({ currentSession: null });
        }
        set({ authError: null });
        useSpatialStore.getState().setToast(`Password updated · Revoked ${res.revokedSessionCount} prior session(s)`);
        return { revokedSessionCount: res.revokedSessionCount };
      } catch (err) {
        set({ authError: err instanceof Error ? err.message : 'Password reset confirmation failed' });
        throw err;
      }
    },

    signOut: () => {
      const s = get();
      if (s.currentSession) authService.revokeSession(s.currentSession.sessionId);
      if (s.currentUser) void getDesktopAuthVaultBridge()?.auth?.revokeAllSessions?.({ userId: s.currentUser.id }).catch(() => {});
      const guest = createHydratedVaultForUser(GUEST_VAULT_USER_ID);
      vaultService = guest.service;
      set({
        currentUser: null, currentSession: null, vaultUnlocked: false, vaultItems: [],
        vaultEnvelopes: guest.envelopes, vaultTotalSavingsEstimateUsd: 0, authError: null,
      });
      get().syncVaultToEffectiveCost();
      useSpatialStore.getState().setToast('Signed out · Returned to local guest workspace');
    },

    createTripInvite: async ({ role, recipientEmail, tripId }) => {
      const reg = useTripRegistryStore.getState();
      const targetTripId = tripId ?? reg.activeTripId;
      const record = await inviteService.createInvite({
        tripId: targetTripId, inviterUserId: get().currentUser?.id ?? reg.activeUserId,
        inviterRole: 'Organizer', role, recipientEmail: recipientEmail?.trim() || undefined,
      });
      void getDesktopAuthVaultBridge()?.invites?.save?.(record).catch(() => {});
      set((s) => ({ invites: [record, ...s.invites], authError: null }));
      useSpatialStore.getState().setToast(`Generated ${role} invite for ${targetTripId}`);
      return record;
    },

    acceptTripInvite: async (tokenOrUrl) => {
      const token = parseInviteTokenFromUrl(tokenOrUrl) ?? tokenOrUrl.trim();
      const reg = useTripRegistryStore.getState();
      const existing = inviteService.getInvite(token);
      const targetRt = (existing && reg.runtimes.get(existing.tripId)) || reg.getActiveRuntime();
      const user = get().currentUser;
      const guest = reg.getActiveUser();
      const res = await inviteService.acceptInvite({
        token, userId: user?.id ?? guest.id, displayName: user?.displayName ?? guest.name,
        archetype: user?.archetype ?? reg.activeArchetype, email: user?.email, room: targetRt.multiDoc,
      });
      if (res.accepted && res.actor) {
        if (targetRt.tripId !== reg.activeTripId) reg.switchTrip(targetRt.tripId);
        enrollAcceptedPeerInRuntime(targetRt, res);
        void getDesktopAuthVaultBridge()?.invites?.accept?.({ inviteId: res.inviteId, userId: res.actor.peerId }).catch(() => {});
        set({ lastInviteAcceptance: res, pendingInviteToken: null, authError: null });
        useSpatialStore.getState().setToast(`Joined ${res.tripId} as ${res.role} (${res.grantedScopes.join(', ')})`);
      } else {
        set({ lastInviteAcceptance: res, authError: res.reason ?? 'Invite rejected' });
      }
      return res;
    },

    setVaultModalOpen: (open) => set({ vaultModalOpen: open, vaultError: null }),
    setVaultSearchQuery: (query) => set({ vaultSearchQuery: query }),
    setVaultActiveTab: (tab) => set({ vaultActiveTab: tab, vaultError: null }),

    unlockVault: async (passphrase) => {
      try {
        await vaultService.unlock(passphrase);
        const items = vaultService.listItems();
        for (const it of items) if (it.category === 'loyalty') syncLoyaltyToLayer4Wallet(it);
        set({
          vaultUnlocked: true, vaultItems: items, vaultEnvelopes: vaultService.exportEncryptedEnvelopes(),
          vaultTotalSavingsEstimateUsd: estimateVaultSavingsUsd(items), vaultError: null,
        });
        get().syncVaultToEffectiveCost();
        try {
          const { useLayer8Store } = await import('./useLayer8Store');
          await useLayer8Store.getState().flushPendingAwardWalletToVault();
        } catch {
          // Ignore Layer 8 flush errors during unlock
        }
        useSpatialStore.getState().setToast('Zero-Knowledge Vault unlocked (AES-256-GCM)');
      } catch (err) {
        set({ vaultError: err instanceof Error ? err.message : 'Failed to unlock vault' });
        throw err;
      }
    },

    lockVault: () => {
      vaultService.lock();
      set({ vaultUnlocked: false, vaultItems: [], vaultTotalSavingsEstimateUsd: 0, vaultError: null });
      get().syncVaultToEffectiveCost();
      useSpatialStore.getState().setToast('Vault locked · Decrypted keys purged from memory');
    },

    addLoginItem: async (input) => {
      const saved = (await vaultService.addItem(buildLoginVaultItem(input))) as VaultLoginItem;
      commitVaultChange(saved);
      return saved;
    },
    addCardItem: async (input) => {
      const saved = await vaultService.addItem(tokenizeCardInput(input));
      commitVaultChange(saved);
      return saved;
    },
    addGiftCardItem: async (input) => {
      const saved = (await vaultService.addItem(buildGiftCardVaultItem(input))) as VaultGiftCardItem;
      commitVaultChange(saved);
      useSpatialStore.getState().setToast('Gift card added · Effective Cost recalculated');
      return saved;
    },
    addLoyaltyItem: async (input) => {
      const saved = (await vaultService.addItem(buildLoyaltyVaultItem(input))) as VaultLoyaltyItem;
      syncLoyaltyToLayer4Wallet(saved);
      commitVaultChange(saved);
      useSpatialStore.getState().setToast(`${saved.programName} synced to Effective Cost & Watchers`);
      return saved;
    },
    deleteVaultItem: (id) => {
      vaultService.deleteItem(id);
      void getDesktopAuthVaultBridge()?.vault?.deleteItem?.({ itemId: id }).catch(() => {});
      commitVaultChange();
    },

    copySecretWithAutoClear: (secret, label) => {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) void navigator.clipboard.writeText(secret).catch(() => {});
      if (clipboardTimer) clearInterval(clipboardTimer);
      set({ clipboardClearCountdownSec: CLIPBOARD_CLEAR_SECONDS, clipboardClearLabel: label });
      useSpatialStore.getState().setToast(`Copied ${label} · Auto-clearing clipboard in ${CLIPBOARD_CLEAR_SECONDS}s`);
      clipboardTimer = setInterval(() => {
        const next = get().clipboardClearCountdownSec - 1;
        if (next <= 0) {
          if (clipboardTimer) clearInterval(clipboardTimer);
          clipboardTimer = null;
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) void navigator.clipboard.writeText('').catch(() => {});
          set({ clipboardClearCountdownSec: 0, clipboardClearLabel: null });
          useSpatialStore.getState().setToast('Clipboard auto-cleared for zero-knowledge hygiene');
        } else {
          set({ clipboardClearCountdownSec: next });
        }
      }, 1000);
    },

    syncVaultToEffectiveCost: () => applyVaultEffectiveCostToSpatialStore(get().vaultUnlocked ? get().vaultItems : []),

    resetForTesting: () => {
      if (clipboardTimer) clearInterval(clipboardTimer);
      clipboardTimer = null;
      authService = new AuthService({ signingSecret: 'oasis-v2-web-pwa-auth-secret' });
      inviteService = new InviteService({ signingSecret: 'oasis-v2-web-pwa-invite-secret' });
      clearStoredEnvelopes();
      initialVault = createHydratedVaultForUser(GUEST_VAULT_USER_ID);
      vaultService = initialVault.service;
      set({
        currentUser: null, currentSession: null, devInbox: [],
        authModalOpen: false, authModalTab: 'signin', inviteModalOpen: false,
        pendingInviteToken: null, invites: [], lastInviteAcceptance: null, authError: null,
        vaultModalOpen: false, vaultUnlocked: false, vaultItems: [], vaultEnvelopes: [],
        vaultSearchQuery: '', vaultActiveTab: 'login', vaultTotalSavingsEstimateUsd: 0,
        vaultError: null, clipboardClearCountdownSec: 0, clipboardClearLabel: null,
      });
      applyVaultEffectiveCostToSpatialStore([]);
      resetVaultBaselineMap();
    },
  };
});
