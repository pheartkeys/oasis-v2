import React, { useState } from 'react';
import { Fingerprint, KeyRound, LogIn, LogOut, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import { ALL_USER_ARCHETYPES, ARCHETYPE_REGISTRY, type UserArchetypeId } from '@oasis/shared';
import { useAuthVaultStore, type AuthModalTab } from '../../state/useAuthVaultStore';
import { ForgotPasswordView } from './ForgotPasswordView';
import { InviteWorkspacePanel } from './InviteAcceptModal';

const TABS: ReadonlyArray<{ id: AuthModalTab; label: string }> = [
  { id: 'signin', label: 'Sign In' },
  { id: 'signup', label: 'Sign Up' },
  { id: 'forgot', label: 'Forgot Password' },
  { id: 'invite', label: 'Trip Invites' },
];

export const AuthModal = React.memo(function AuthModal() {
  const open = useAuthVaultStore((s) => s.authModalOpen);
  const tab = useAuthVaultStore((s) => s.authModalTab);
  const currentUser = useAuthVaultStore((s) => s.currentUser);
  const currentSession = useAuthVaultStore((s) => s.currentSession);
  const authError = useAuthVaultStore((s) => s.authError);
  const setAuthModalOpen = useAuthVaultStore((s) => s.setAuthModalOpen);
  const setAuthModalTab = useAuthVaultStore((s) => s.setAuthModalTab);
  const signIn = useAuthVaultStore((s) => s.signIn);
  const signUp = useAuthVaultStore((s) => s.signUp);
  const signInWithPasskey = useAuthVaultStore((s) => s.signInWithPasskey);
  const signInWithOAuth = useAuthVaultStore((s) => s.signInWithOAuth);
  const signOut = useAuthVaultStore((s) => s.signOut);

  const [siEmail, setSiEmail] = useState('');
  const [siPassword, setSiPassword] = useState('');
  const [suName, setSuName] = useState('');
  const [suEmail, setSuEmail] = useState('');
  const [suPassword, setSuPassword] = useState('');
  const [suArchetype, setSuArchetype] = useState<UserArchetypeId>('solo_traveler');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const runAuthAction = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch { /* error tracked in store */ } finally { setBusy(false); }
  };

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Account Authentication and Trip Invites" data-testid="auth-modal"
      onClick={() => setAuthModalOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
    >
      <div
        data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[660px] max-h-[88vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.7)] text-[12px]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/12 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {TABS.map((t) => (
              <button
                key={t.id} type="button" data-testid={`auth-tab-${t.id}`} onClick={() => setAuthModalTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer transition ${
                  tab === t.id ? 'bg-amber-400 text-[#090A0F]' : 'bg-white/[0.06] text-zinc-300 hover:text-white'
                }`}
              >
                {t.id === 'signin' && <LogIn className="h-3 w-3" />}
                {t.id === 'signup' && <UserPlus className="h-3 w-3" />}
                {t.id === 'forgot' && <KeyRound className="h-3 w-3" />}
                {t.id === 'invite' && <Users className="h-3 w-3" />}
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button" aria-label="Close authentication modal" onClick={() => setAuthModalOpen(false)}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          {currentUser && (
            <div
              data-testid="auth-signed-in-summary"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400/20 border border-emerald-400/45 text-emerald-300 font-bold text-[12px]">
                  {currentUser.displayName.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-white">
                    <span>{currentUser.displayName}</span>
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  </div>
                  <div className="text-[10.5px] text-zinc-300">
                    {currentUser.email} · {ARCHETYPE_REGISTRY[currentUser.archetype].label}
                    {currentSession ? ` · ${currentSession.authMethod.toUpperCase()}` : ' · Session revoked'}
                  </div>
                </div>
              </div>
              <button
                type="button" data-testid="auth-signout-btn" onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-rose-500/25 border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-zinc-100 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          )}

          {tab === 'signin' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAuthAction(async () => {
                    await signIn({ email: siEmail.trim(), password: siPassword });
                    setSiPassword('');
                  });
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-zinc-400">Email</span>
                    <input
                      type="email" required data-testid="signin-email-input" value={siEmail}
                      onChange={(e) => setSiEmail(e.target.value)} placeholder="you@oasis.travel"
                      className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3 py-2 text-[12px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] text-zinc-400">Password</span>
                    <input
                      type="password" required data-testid="signin-password-input" value={siPassword}
                      onChange={(e) => setSiPassword(e.target.value)} placeholder="••••••••••••"
                      className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3 py-2 text-[12px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setAuthModalTab('forgot')} className="text-[11px] text-amber-300 hover:underline cursor-pointer">
                    Forgot password?
                  </button>
                  <button type="submit" disabled={busy} data-testid="signin-submit-btn" className="oasis-amber-btn rounded-xl px-4 py-2 text-[12px] font-semibold cursor-pointer disabled:opacity-50">
                    Sign In with Email
                  </button>
                </div>
              </form>

              <div className="border-t border-white/10 pt-3.5 space-y-2">
                <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                  Passwordless &amp; Federated Sign-In
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button" disabled={busy} data-testid="passkey-signin-btn"
                    onClick={() => void runAuthAction(() => signInWithPasskey(siEmail.trim() || undefined))}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 px-3 py-2 text-[11.5px] font-semibold text-emerald-200 cursor-pointer"
                  >
                    <Fingerprint className="h-4 w-4" /> Passkey / WebAuthn
                  </button>
                  <button
                    type="button" disabled={busy} data-testid="oauth-google-btn"
                    onClick={() => void runAuthAction(() => signInWithOAuth('google', { email: siEmail.trim() || undefined }))}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/15 px-3 py-2 text-[11.5px] font-semibold text-white cursor-pointer"
                  >
                    Continue with Google
                  </button>
                  <button
                    type="button" disabled={busy} data-testid="oauth-apple-btn"
                    onClick={() => void runAuthAction(() => signInWithOAuth('apple', { email: siEmail.trim() || undefined }))}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/15 px-3 py-2 text-[11.5px] font-semibold text-white cursor-pointer"
                  >
                    Continue with Apple
                  </button>
                </div>
              </div>
              {authError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-[11px] text-rose-200">{authError}</div>
              )}
            </div>
          )}

          {tab === 'signup' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAuthAction(async () => {
                  await signUp({ email: suEmail.trim(), password: suPassword, displayName: suName.trim(), archetype: suArchetype });
                  setSuPassword('');
                });
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[10.5px] text-zinc-400">Display Name</span>
                  <input
                    type="text" required data-testid="signup-name-input" value={suName}
                    onChange={(e) => setSuName(e.target.value)} placeholder="Alex Rivera"
                    className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3 py-2 text-[12px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10.5px] text-zinc-400">Email</span>
                  <input
                    type="email" required data-testid="signup-email-input" value={suEmail}
                    onChange={(e) => setSuEmail(e.target.value)} placeholder="alex@oasis.travel"
                    className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3 py-2 text-[12px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[10.5px] text-zinc-400">Password (8+ chars)</span>
                  <input
                    type="password" required data-testid="signup-password-input" value={suPassword}
                    onChange={(e) => setSuPassword(e.target.value)} placeholder="StrongPass2026!"
                    className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3 py-2 text-[12px] text-white placeholder:text-zinc-500 outline-none focus:border-amber-400/60"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10.5px] text-zinc-400">Initial User Archetype (7 Roles)</span>
                  <select
                    data-testid="signup-archetype-select" value={suArchetype}
                    onChange={(e) => setSuArchetype(e.target.value as UserArchetypeId)}
                    className="w-full rounded-xl bg-[#090A0F] border border-white/12 px-3 py-2 text-[12px] text-amber-200 outline-none"
                  >
                    {ALL_USER_ARCHETYPES.map((archId) => (
                      <option key={archId} value={archId}>{ARCHETYPE_REGISTRY[archId].label}</option>
                    ))}
                  </select>
                </label>
              </div>
              {authError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-[11px] text-rose-200">{authError}</div>
              )}
              <div className="flex justify-end">
                <button type="submit" disabled={busy} data-testid="signup-submit-btn" className="oasis-amber-btn rounded-xl px-4 py-2 text-[12px] font-semibold cursor-pointer disabled:opacity-50">
                  Create Account
                </button>
              </div>
            </form>
          )}

          {tab === 'forgot' && <ForgotPasswordView onResetComplete={() => setAuthModalTab('signin')} />}
          {tab === 'invite' && <InviteWorkspacePanel />}
        </div>
      </div>
    </div>
  );
});
