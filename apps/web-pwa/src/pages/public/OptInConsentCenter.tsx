import React from 'react';
import { ArrowLeft, CheckCircle2, History, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  ALL_CONSENT_CATEGORIES,
  CONSENT_CATEGORY_META,
  CONSENT_POLICY_VERSION,
  type ConsentAuditRecord,
} from '@oasis/shared';
import { useLayer10Store } from '../../state/useLayer10Store';
import { useLayer11Store } from '../../state/useLayer11Store';

interface OptInConsentTogglesProps {
  compact?: boolean;
  source?: ConsentAuditRecord['source'];
}

export const OptInConsentToggles = React.memo(function OptInConsentToggles({
  compact = false,
  source = 'consent_center',
}: OptInConsentTogglesProps) {
  const consentPrefs = useLayer11Store((s) => s.consentPrefs);
  const setConsentCategory = useLayer11Store((s) => s.setConsentCategory);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {ALL_CONSENT_CATEGORIES.map((id) => {
        const meta = CONSENT_CATEGORY_META[id];
        const checked = consentPrefs[id];
        return (
          <label
            key={id}
            className={`flex items-start gap-3 rounded-2xl border transition cursor-pointer ${
              compact ? 'p-2.5' : 'p-3.5'
            } ${
              checked
                ? 'border-amber-400/35 bg-amber-400/[0.06]'
                : 'border-white/10 bg-white/[0.03] hover:border-white/20'
            }`}
          >
            <input
              type="checkbox"
              data-testid={`consent-toggle-${id}`}
              checked={checked}
              onChange={(e) => setConsentCategory(id, e.target.checked, source)}
              className="mt-0.5 h-4 w-4 accent-amber-400 rounded cursor-pointer shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-white">{meta.title}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono-tabular border ${
                    checked
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                      : 'bg-white/5 text-zinc-400 border-white/10'
                  }`}
                >
                  {checked ? 'Granted' : 'Off'}
                </span>
              </div>
              <p className="text-[11.5px] text-zinc-400 leading-snug">{meta.summary}</p>
              {!compact && (
                <div className="pt-1 text-[10px] font-mono-tabular text-amber-200/80">
                  Subsystem: {meta.affectsSubsystem}
                </div>
              )}
            </div>
          </label>
        );
      })}
    </div>
  );
});

export const OptInConsentCenter = React.memo(function OptInConsentCenter() {
  const navigateRoute = useLayer11Store((s) => s.navigateRoute);
  const consentPrefs = useLayer11Store((s) => s.consentPrefs);
  const consentAuditLog = useLayer11Store((s) => s.consentAuditLog);
  const revokeAllOptional = useLayer11Store((s) => s.revokeAllOptional);
  const commercialConsent = useLayer10Store((s) => s.consent);

  const activeCommercialFlags = [
    commercialConsent.sponsoredOffersEnabled,
    commercialConsent.localBusinessOffersEnabled,
    commercialConsent.nativeAdsEnabled,
    commercialConsent.sweepstakesEnabled,
  ].filter(Boolean).length;

  return (
    <div
      data-testid="consent-center-page"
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
              onClick={() => navigateRoute('terms')}
              className="rounded-full px-3 py-1.5 text-zinc-300 hover:bg-white/10 cursor-pointer"
            >
              Terms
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
        <div className="oasis-glass rounded-[24px] p-6 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10.5px] font-mono-tabular text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Policy v{CONSENT_POLICY_VERSION} · Live Enforcement
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Opt-In Consent Center</h1>
            <p className="text-[13px] text-zinc-400">
              Every optional subsystem obeys these toggles immediately—no reload required. Revoking
              commercial categories suppresses sponsored cards and sweepstakes across the 4D canvas.
            </p>
          </div>
          <button
            type="button"
            data-testid="consent-revoke-all-btn"
            onClick={() => revokeAllOptional('consent_center')}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 px-4 py-2 text-[12px] font-semibold text-rose-200 cursor-pointer"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Revoke All Optional
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-[12px]">
          <div className="oasis-glass-subtle rounded-2xl p-4 space-y-1">
            <div className="text-zinc-400 text-[11px]">Commercial Canvas Status</div>
            <div className="font-mono-tabular font-semibold text-white">
              {activeCommercialFlags === 0
                ? '0 commercial cards active'
                : `${activeCommercialFlags}/4 commercial channels active`}
            </div>
          </div>
          <div className="oasis-glass-subtle rounded-2xl p-4 space-y-1">
            <div className="text-zinc-400 text-[11px]">Local Telemetry Queue</div>
            <div className="font-mono-tabular font-semibold text-white">
              {consentPrefs.localTelemetryDiagnostics ? 'Recording locally' : 'Suppressed (queue cleared)'}
            </div>
          </div>
          <div className="oasis-glass-subtle rounded-2xl p-4 space-y-1">
            <div className="text-zinc-400 text-[11px]">Hands-Free Gaze &amp; Mic</div>
            <div className="font-mono-tabular font-semibold text-white">
              {consentPrefs.handsFreeGazeAndMic ? 'Opted in (on-device)' : 'Disabled'}
            </div>
          </div>
        </div>

        <section className="oasis-glass rounded-[24px] p-5 space-y-3">
          <h2 className="text-[14px] font-semibold text-white flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-amber-400" />
            Revocable Consent Categories (7)
          </h2>
          <OptInConsentToggles source="consent_center" />
        </section>

        <section className="oasis-glass rounded-[24px] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-white flex items-center gap-2">
              <History className="h-4 w-4 text-sky-400" />
              Immutable Consent Audit Ledger
            </h2>
            <span className="text-[11px] font-mono-tabular text-zinc-400">
              {consentAuditLog.length} event{consentAuditLog.length === 1 ? '' : 's'}
            </span>
          </div>
          <div
            data-testid="consent-audit-log"
            className="max-h-64 overflow-y-auto oasis-scroll rounded-2xl border border-white/10 bg-black/40 divide-y divide-white/[0.06]"
          >
            {consentAuditLog.length === 0 ? (
              <div className="px-4 py-6 text-center text-[12px] text-zinc-500">
                No preference changes recorded in this session yet.
              </div>
            ) : (
              [...consentAuditLog].reverse().map((rec) => (
                <div
                  key={rec.auditId}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono-tabular font-semibold ${
                        rec.granted
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {rec.granted ? 'GRANT' : 'REVOKE'}
                    </span>
                    <span className="font-mono-tabular text-zinc-200 truncate">{rec.category}</span>
                    <span className="text-zinc-500">via {rec.source}</span>
                  </div>
                  <div className="font-mono-tabular text-zinc-400">
                    {rec.timestampIso} · v{rec.policyVersion}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
});
