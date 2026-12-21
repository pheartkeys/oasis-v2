import React from 'react';
import {
  ArrowLeft,
  Gift,
  Layers,
  PhoneCall,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { useLayer11Store } from '../../state/useLayer11Store';

const TERMS_SECTIONS = [
  {
    icon: Terminal,
    title: 'First-Party BYOS CLI Usage',
    body: 'Bring-Your-Own-Subscription (BYOS) routing executes only your authorized local CLI sessions (such as claude, codex, grok, or antigravity) or user-supplied API keys. You remain responsible for complying with each upstream provider’s subscription terms and rate limits.',
  },
  {
    icon: Layers,
    title: 'Two-Tier LOD 3+ Live Supplier Booking Disclaimers',
    body: 'Spatial canvas comparisons at LOD 0–2 reflect cached or estimated effective-cost valuations for rapid planning. Live supplier fares, cancellation windows, resort fees, and taxes are verified at LOD 3+ hydration immediately prior to checkout.',
  },
  {
    icon: ShieldAlert,
    title: 'Tier 3 Human Confirmation Responsibility',
    body: 'No AI agent or automated workflow may finalize paid bookings, redeem irreversible loyalty points, cancel a PNR, or transmit external financial commitments without an explicit Tier 3 human confirmation token issued by the traveler or authorized advisor.',
  },
  {
    icon: Gift,
    title: 'Sponsored Offers & Sweepstakes (No Purchase Necessary)',
    body: 'Commercial placements are always explicitly labeled and governed by Opt-In Consent Center preferences. Promotional sweepstakes require No Purchase Necessary to enter, void where prohibited, and issue verifiable entry receipts independent of booking activity.',
  },
  {
    icon: PhoneCall,
    title: 'Jurisdiction-Aware Telecom Two-Party Recording Compliance',
    body: 'Automated concierge calls and hold-queue monitors apply jurisdiction-aware preamble notices before audio processing or transcription begins in two-party or all-party consent regions. You agree not to disable required disclosure notices.',
  },
] as const;

export const TermsPage = React.memo(function TermsPage() {
  const navigateRoute = useLayer11Store((s) => s.navigateRoute);

  return (
    <div
      data-testid="terms-page"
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
              onClick={() => navigateRoute('privacy')}
              className="rounded-full px-3 py-1.5 text-zinc-300 hover:bg-white/10 cursor-pointer"
            >
              Privacy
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
            Oasis v2 · Terms of Service · Effective 2026.12
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Terms of Service</h1>
          <p className="text-[13px] text-zinc-400 max-w-2xl">
            Key operating terms governing BYOS model orchestration, live travel booking tiers,
            sponsored placements, and telecom concierge compliance.
          </p>
        </div>

        <div className="space-y-3">
          {TERMS_SECTIONS.map(({ icon: Icon, title, body }, idx) => (
            <article key={title} className="oasis-glass-subtle rounded-[20px] p-5 flex gap-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-400/15 border border-sky-400/30 text-sky-300">
                <Icon className="h-4 w-4" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-[14px] font-semibold text-white">
                  <span className="font-mono-tabular text-amber-300 mr-2">0{idx + 1}.</span>
                  {title}
                </h2>
                <p className="text-[12.5px] text-zinc-300 leading-relaxed">{body}</p>
              </div>
            </article>
          ))}
        </div>

        <div className="oasis-glass rounded-[20px] p-5 flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <span className="text-zinc-400">
            Want to review or revoke optional promotional, telemetry, or hands-free permissions?
          </span>
          <button
            type="button"
            onClick={() => navigateRoute('consent')}
            className="rounded-full bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-1.5 font-semibold text-amber-200 cursor-pointer"
          >
            Open Opt-In Consent Center
          </button>
        </div>
      </div>
    </div>
  );
});
