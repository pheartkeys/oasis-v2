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
      className="h-screen w-screen overflow-y-auto oasis-scroll bg-ground text-ink"
    >
      <header className="sticky top-0 z-20 border-b border-line bg-surface backdrop-blur-xl">
        <div className="mx-auto max-w-5xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigateRoute('landing')}
            className="inline-flex items-center gap-1.5 rounded-full bg-sunk hover:bg-ink/10 border border-line px-3 py-1.5 text-[13px] text-ink cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Landing
          </button>
          <nav className="flex flex-wrap items-center gap-2 text-[13px]">
            <button
              type="button"
              onClick={() => navigateRoute('privacy')}
              className="rounded-full px-3 py-1.5 text-ink-soft hover:bg-ink/[0.06] cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('consent')}
              className="rounded-full px-3 py-1.5 text-ink-soft hover:bg-ink/[0.06] cursor-pointer"
            >
              Opt-In Consent Center
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('app')}
              className="rounded-full btn-primary px-3.5 py-1.5 text-[13px] cursor-pointer"
            >
              Enter Canvas
            </button>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-5 py-8 space-y-6">
        <div className="oasis-glass rounded-[24px] p-6 space-y-2">
          <div className="text-[12px] font-mono-tabular text-ink">
            Oasis v2 · Terms of Service · Effective 2026.12
          </div>
          <h1 className="text-2xl font-bold text-ink tracking-tight">Terms of Service</h1>
          <p className="text-[14px] text-muted max-w-2xl">
            Key operating terms governing BYOS model orchestration, live travel booking tiers,
            sponsored placements, and telecom concierge compliance.
          </p>
        </div>

        <div className="space-y-3">
          {TERMS_SECTIONS.map(({ icon: Icon, title, body }, idx) => (
            <article key={title} className="oasis-glass-subtle rounded-[20px] p-5 flex gap-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 border border-sky-300 text-sky-800">
                <Icon className="h-4 w-4" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-[15px] font-semibold text-ink">
                  <span className="font-mono-tabular text-ink mr-2">0{idx + 1}.</span>
                  {title}
                </h2>
                <p className="text-[14px] text-ink-soft leading-relaxed">{body}</p>
              </div>
            </article>
          ))}
        </div>

        <div className="oasis-glass rounded-[20px] p-5 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <span className="text-muted">
            Want to review or revoke optional promotional, telemetry, or hands-free permissions?
          </span>
          <button
            type="button"
            onClick={() => navigateRoute('consent')}
            className="rounded-full bg-ink/[0.06] hover:bg-ink/10 border border-line-strong px-4 py-1.5 font-semibold text-ink cursor-pointer"
          >
            Open Opt-In Consent Center
          </button>
        </div>
      </div>
    </div>
  );
});
