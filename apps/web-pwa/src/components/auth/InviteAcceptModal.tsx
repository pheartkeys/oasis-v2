import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Link2, ShieldCheck, UserPlus, X } from 'lucide-react';
import type { RoomRole } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useAuthVaultStore } from '../../state/useAuthVaultStore';
import { useSpatialStore } from '../../state/useSpatialStore';

const INVITE_ROLES: readonly RoomRole[] = ['Organizer', 'Editor', 'Viewer'];

export const InviteWorkspacePanel = React.memo(function InviteWorkspacePanel() {
  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const activeRt = useTripRegistryStore((s) => s.getActiveRuntime());
  const invites = useAuthVaultStore((s) => s.invites);
  const pendingInviteToken = useAuthVaultStore((s) => s.pendingInviteToken);
  const lastInviteAcceptance = useAuthVaultStore((s) => s.lastInviteAcceptance);
  const authError = useAuthVaultStore((s) => s.authError);
  const createTripInvite = useAuthVaultStore((s) => s.createTripInvite);
  const acceptTripInvite = useAuthVaultStore((s) => s.acceptTripInvite);
  const setToast = useSpatialStore((s) => s.setToast);

  const [role, setRole] = useState<RoomRole>('Editor');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [tokenInput, setTokenInput] = useState(pendingInviteToken ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (pendingInviteToken) setTokenInput(pendingInviteToken);
  }, [pendingInviteToken]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const rec = await createTripInvite({ role, recipientEmail: recipientEmail.trim() || undefined });
      setRecipientEmail('');
      setTokenInput(rec.deepLink);
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusy(true);
    try {
      await acceptTripInvite(tokenInput.trim());
    } finally {
      setBusy(false);
    }
  };

  const copyText = (value: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => {});
    }
    setToast(`Copied ${label}`);
  };

  return (
    <div className="space-y-4">
      {/* Organizer Invite Generator */}
      <form
        onSubmit={handleGenerate}
        className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <UserPlus className="h-3.5 w-3.5 text-ink-soft" />
            <span>Generate Role-Scoped Workspace Invite</span>
          </div>
          <span className="rounded-full bg-sunk border border-line px-2 py-0.5 text-[11px] font-mono-tabular text-ink">
            {activeRt.title} · {activeTripId}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            aria-label="Invite Role"
            data-testid="invite-role-select"
            value={role}
            onChange={(e) => setRole(e.target.value as RoomRole)}
            className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none"
          >
            {INVITE_ROLES.map((r) => (
              <option key={r} value={r}>
                Role: {r}
              </option>
            ))}
          </select>
          <input
            type="email"
            data-testid="invite-recipient-email-input"
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            placeholder="Optional recipient email"
            className="rounded-xl bg-surface border border-line px-3 py-1.5 text-[13px] text-ink placeholder:text-muted outline-none focus:border-ink"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid="create-invite-btn"
            className="btn-primary rounded-xl px-3 py-1.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
          >
            Generate Invite Link
          </button>
        </div>

        {invites.length > 0 && (
          <div className="space-y-1.5 pt-1 max-h-36 overflow-y-auto oasis-scroll">
            {invites.slice(0, 4).map((inv) => (
              <div
                key={inv.inviteId}
                data-testid="generated-invite-card"
                className="rounded-lg bg-surface border border-line p-2 space-y-1 text-[12px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    {inv.role} · {inv.tripId}
                    {inv.recipientEmail ? ` · ${inv.recipientEmail}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTokenInput(inv.deepLink)}
                    className="text-[11px] text-emerald-800 hover:underline cursor-pointer"
                  >
                    Use Below
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <code className="flex-1 truncate text-ink-soft font-mono-tabular">{inv.deepLink}</code>
                  <button
                    type="button"
                    onClick={() => copyText(inv.deepLink, 'oasis:// deep link')}
                    className="inline-flex items-center gap-1 rounded bg-ink/[0.06] hover:bg-ink/10 px-1.5 py-0.5 text-[11px] text-ink cursor-pointer"
                  >
                    <Copy className="h-2.5 w-2.5" /> App
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <code className="flex-1 truncate text-muted font-mono-tabular">{inv.webUrl}</code>
                  <button
                    type="button"
                    onClick={() => copyText(inv.webUrl, 'https:// web invite link')}
                    className="inline-flex items-center gap-1 rounded bg-ink/[0.06] hover:bg-ink/10 px-1.5 py-0.5 text-[11px] text-ink cursor-pointer"
                  >
                    <Copy className="h-2.5 w-2.5" /> Web
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </form>

      {/* Paste & Accept Invite */}
      <form
        onSubmit={handleAccept}
        className="rounded-xl bg-surface border border-line p-3.5 space-y-2.5"
      >
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <Link2 className="h-3.5 w-3.5 text-emerald-700" />
          <span>Accept Workspace Invite (App Deep Link, Web URL, or Token)</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            required
            data-testid="accept-invite-input"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="oasis://invite?token=... or https://app.oasis.travel/invite?token=..."
            className="flex-1 rounded-xl bg-surface border border-line px-3 py-1.5 font-mono-tabular text-[12px] text-ink placeholder:text-muted outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid="accept-invite-btn"
            className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-1.5 text-[13px] font-bold text-ink cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Accept &amp; Join
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[12px] text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
          <span>
            Enrolls peer into <code className="text-ink">publicRoomDoc</code> (and{' '}
            <code className="text-ink">advisorBackstageDoc</code> only when qualified).{' '}
            <code className="text-emerald-800">pairwiseDmDocs</code> remain strictly isolated.
          </span>
        </div>
      </form>

      {lastInviteAcceptance && (
        <div
          data-testid="invite-acceptance-status"
          className={`rounded-xl border px-3 py-2 text-[12px] flex items-center justify-between gap-2 ${
            lastInviteAcceptance.accepted
              ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
              : 'bg-rose-100 border-rose-300 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {lastInviteAcceptance.accepted ? (
              <span>
                Enrolled in <strong>{lastInviteAcceptance.tripId}</strong> as{' '}
                <strong>{lastInviteAcceptance.role}</strong> · Scopes:{' '}
                <code>{lastInviteAcceptance.grantedScopes.join(', ')}</code> · Pairwise DMs: Isolated
              </span>
            ) : (
              <span>Invite rejected: {lastInviteAcceptance.reason}</span>
            )}
          </div>
          {lastInviteAcceptance.accepted && lastInviteAcceptance.publicReadOnly && (
            <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[11px] font-semibold">
              Read-Only Viewer
            </span>
          )}
        </div>
      )}

      {authError && !lastInviteAcceptance?.reason && (
        <div className="rounded-xl bg-rose-100 border border-rose-300 px-3 py-2 text-[12px] text-rose-800">
          {authError}
        </div>
      )}
    </div>
  );
});

export const InviteAcceptModal = React.memo(function InviteAcceptModal() {
  const open = useAuthVaultStore((s) => s.inviteModalOpen);
  const setInviteModalOpen = useAuthVaultStore((s) => s.setInviteModalOpen);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Trip Workspace Invites"
      data-testid="invite-modal"
      onClick={() => setInviteModalOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-4"
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[660px] max-h-[86vh] flex flex-col overflow-hidden rounded-[22px] bg-surface backdrop-blur-2xl border border-line shadow-panel text-[13px]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-ink-soft" />
            <h2 className="text-[15px] font-bold text-ink">Trip Workspace Invites</h2>
          </div>
          <button
            type="button"
            aria-label="Close invite modal"
            onClick={() => setInviteModalOpen(false)}
            className="rounded-full bg-ink/[0.06] p-1.5 text-ink-soft hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto oasis-scroll p-5">
          <InviteWorkspacePanel />
        </div>
      </div>
    </div>
  );
});
