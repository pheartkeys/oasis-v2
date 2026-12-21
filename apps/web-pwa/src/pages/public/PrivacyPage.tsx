import React, { useState } from 'react';
import {
  ArrowLeft,
  CameraOff,
  CreditCard,
  Database,
  Download,
  Lock,
  Trash2,
} from 'lucide-react';
import { useLayer11Store } from '../../state/useLayer11Store';
import { useLayer5Store } from '../../state/useLayer5Store';

const PRIVACY_SECTIONS = [
  {
    icon: Database,
    title: 'Local-First SQLite v10 Storage',
    body: 'Trip canvases, CRDT snapshots, shortlist state, consent logs, and onboarding progress persist on your device in SQLite v10 WAL mode. No centralized travel graph sells or resells your browsing trails.',
  },
  {
    icon: Lock,
    title: 'Zero-Knowledge Encrypted Vault & 4-Scope E2EE Yjs Rooms',
    body: 'Credentials, loyalty accounts, and payment metadata live inside AES-256-GCM encrypted envelopes wrapped via OS keychain / master passphrase. Collaborative trip rooms isolate public_room, advisor_backstage, pairwise_dm, and local_enclave scopes.',
  },
  {
    icon: CameraOff,
    title: 'On-Device MediaPipe kkrausse/gaze-m69 Processing',
    body: 'Optional hands-free gaze tracking executes strictly inside the local renderer using the commercial MediaPipe kkrausse/gaze-m69 model. Raw webcam frames are never recorded, stored, or uploaded to any remote server.',
  },
  {
    icon: CreditCard,
    title: 'PCI-Tokenized Payments (tok_oasis_*)',
    body: 'Raw PAN card numbers never enter prompt context, telemetry buffers, or trip logs. Card authorizations mint opaque tok_oasis_* tokens that gate Tier 3 human confirmation workflows.',
  },
] as const;

export const PrivacyPage = React.memo(function PrivacyPage() {
  const navigateRoute = useLayer11Store((s) => s.navigateRoute);
  const resetLocalDataAndConsent = useLayer11Store((s) => s.resetLocalDataAndConsent);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const handleOpenExport = () => {
    navigateRoute('app');
    useLayer5Store.getState().setExportModalOpen(true);
  };

  const handleConfirmWipe = () => {
    resetLocalDataAndConsent();
    setConfirmWipe(false);
  };

  return (
    <div
      data-testid="privacy-page"
      className="h-screen w-screen overflow-y-auto oasis-scroll bg-[#090A0F] text-zinc-100"
    >
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#090A0F]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-5xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigateRoute('landing')}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/12 px-3 py-1.5 text-[12px] text-zinc-200 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Landing
          </button>
          <nav className="flex flex-wrap items-center gap-2 text-[12px]">
            <button
              type="button"
              onClick={() => navigateRoute('terms')}
              className="rounded-full px-3 py-1.5 text-zinc-300 hover:bg-white/10 cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('consent')}
              className="rounded-full px-3 py-1.5 text-zinc-300 hover:bg-white/10 cursor-pointer"
            >
              Opt-In Consent Center
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('app')}
              className="rounded-full oasis-amber-btn px-3.5 py-1.5 text-[12px] cursor-pointer"
            >
              Enter Canvas
            </button>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-5 py-8 space-y-6">
        <div className="oasis-glass rounded-[24px] p-6 space-y-2">
          <div className="text-[10.5px] font-mono-tabular uppercase tracking-wider text-amber-300">
            Oasis v2 · Privacy Architecture · Policy 2026.12
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Privacy Policy</h1>
          <p className="text-[13px] text-zinc-400 max-w-2xl">
            Built local-first so your travel plans, loyalty balances, credentials, and gaze signals
            remain under your explicit control.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          {PRIVACY_SECTIONS.map(({ icon: Icon, title, body }) => (
            <article key={title} className="oasis-glass-subtle rounded-[20px] p-5 space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-300">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="text-[14px] font-semibold text-white">{title}</h2>
              </div>
              <p className="text-[12.5px] text-zinc-300 leading-relaxed">{body}</p>
            </article>
          ))}
        </div>

        <section className="oasis-glass rounded-[24px] p-6 space-y-4">
          <div>
            <h2 className="text-[15px] font-semibold text-white">Your Data Controls</h2>
            <p className="text-[12px] text-zinc-400">
              Export portable trip bundles (`.ics` / `.oasis`) or clear local browser preferences
              and lock your encrypted vault immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleOpenExport}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-2 text-[12px] font-semibold text-white cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-amber-300" />
              Export Trip Bundle
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('consent')}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/12 px-4 py-2 text-[12px] text-zinc-200 cursor-pointer"
            >
              Manage Consent Toggles
            </button>
            {!confirmWipe ? (
              <button
                type="button"
                onClick={() => setConfirmWipe(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 px-4 py-2 text-[12px] font-semibold text-rose-200 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Local Reset &amp; Wipe
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full border border-rose-400/50 bg-rose-500/20 px-3 py-1.5 text-[11.5px]">
                <span className="text-rose-100">Clear local data?</span>
                <button
                  type="button"
                  onClick={handleConfirmWipe}
                  className="rounded-full bg-rose-400 px-2.5 py-0.5 font-bold text-[#090A0F] cursor-pointer"
                >
                  Confirm Wipe
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmWipe(false)}
                  className="text-zinc-200 hover:text-white px-1 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
});
