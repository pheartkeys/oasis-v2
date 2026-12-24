import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Mail, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';

interface ForgotPasswordViewProps {
  onResetComplete?: () => void;
}

export const ForgotPasswordView = React.memo(function ForgotPasswordView({
  onResetComplete,
}: ForgotPasswordViewProps) {
  const devInbox = useAuthVaultStore((s) => s.devInbox);
  const authError = useAuthVaultStore((s) => s.authError);
  const requestPasswordReset = useAuthVaultStore((s) => s.requestPasswordReset);
  const confirmPasswordReset = useAuthVaultStore((s) => s.confirmPasswordReset);

  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetDoneMsg, setResetDoneMsg] = useState<string | null>(null);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setResetDoneMsg(null);
    try {
      await requestPasswordReset(email.trim());
    } catch {
      // authError set by store
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim() || !newPassword) return;
    setBusy(true);
    setResetDoneMsg(null);
    try {
      const res = await confirmPasswordReset(token.trim(), newPassword);
      setResetDoneMsg(
        `Password updated! Revoked ${res.revokedSessionCount} prior session(s). Sign in with your new password.`,
      );
      setToken('');
      setNewPassword('');
    } catch {
      // authError set by store
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="forgot-password-view" className="space-y-4">
      {/* Step 1: Request 15-minute single-use token */}
      <form
        onSubmit={handleRequestReset}
        className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <Mail className="h-3.5 w-3.5 text-ink-soft" />
            <span>Step 1 · Send 15m Single-Use Reset Token</span>
          </div>
          <span className="text-[11px] text-muted font-mono-tabular">TTL 15:00</span>
        </div>
        <div className="flex gap-2">
          <input
            type="email"
            required
            data-testid="forgot-email-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="account@oasis.travel"
            className="flex-1 rounded-xl bg-surface border border-line px-3 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid="forgot-request-btn"
            className="btn-primary rounded-xl px-3.5 py-1.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Send Reset Link
          </button>
        </div>
      </form>

      {/* Local Dev Inbox */}
      {devInbox.length > 0 && (
        <div
          data-testid="dev-inbox-panel"
          className="rounded-xl bg-emerald-50 border border-emerald-300 p-3 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-emerald-800">
              Local Dev Inbox ({devInbox.length})
            </span>
            <span className="text-[11px] text-muted">Single-use HMAC token</span>
          </div>
          <div className="space-y-1.5 max-h-32 overflow-y-auto oasis-scroll">
            {[...devInbox].reverse().map((mail) => (
              <div
                key={mail.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-surface border border-line px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-ink">
                    {mail.subject} · <span className="text-muted">{mail.to}</span>
                  </div>
                  {mail.resetToken && (
                    <div className="truncate font-mono-tabular text-[11px] text-emerald-800">
                      {mail.resetToken}
                    </div>
                  )}
                </div>
                {mail.resetToken && (
                  <button
                    type="button"
                    data-testid="dev-inbox-use-token-btn"
                    onClick={() => setToken(mail.resetToken ?? '')}
                    className="rounded-lg bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 text-[12px] font-semibold text-emerald-800 cursor-pointer shrink-0"
                  >
                    Use Token
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 2: Verify token & rotate password */}
      <form
        onSubmit={handleConfirmReset}
        className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5"
      >
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <KeyRound className="h-3.5 w-3.5 text-ink-soft" />
          <span>Step 2 · Verify Token &amp; Set New Password</span>
        </div>
        <input
          type="text"
          required
          data-testid="reset-token-input"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Paste oasis_rst... token from Dev Inbox"
          className="w-full rounded-xl bg-surface border border-line px-3 py-1.5 font-mono-tabular text-[12px] text-ink placeholder:text-muted outline-none focus:border-ink"
        />
        <div className="flex gap-2">
          <input
            type="password"
            required
            data-testid="reset-new-password-input"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New strong password (8+ chars)"
            className="flex-1 rounded-xl bg-surface border border-line px-3 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid="reset-confirm-btn"
            className="inline-flex items-center gap-1.5 btn-primary rounded-xl px-3.5 py-1.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reset Password
          </button>
        </div>
      </form>

      {authError && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-100 border border-rose-300 px-3 py-2 text-[12px] text-rose-800">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{authError}</span>
        </div>
      )}

      {resetDoneMsg && (
        <div
          data-testid="reset-success-banner"
          className="flex items-center justify-between gap-2 rounded-xl bg-emerald-100 border border-emerald-300 px-3 py-2 text-[12px] text-emerald-800"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{resetDoneMsg}</span>
          </div>
          {onResetComplete && (
            <button
              type="button"
              onClick={onResetComplete}
              className="rounded-lg bg-emerald-400 px-2.5 py-1 text-[12px] font-bold text-ink cursor-pointer shrink-0"
            >
              Sign In
            </button>
          )}
        </div>
      )}
    </div>
  );
});
