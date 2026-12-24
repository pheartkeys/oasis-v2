import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Plane,
  Sparkles,
  Star,
  Wallet,
} from 'lucide-react';
import { cardTint } from '../cards/cardLabels';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const URGENCY_BADGE = {
  critical: 'bg-rose-100 text-rose-800 border-rose-500',
  warning: 'bg-ink/[0.07] text-ink border-ink/50',
  nominal: 'bg-emerald-100 text-emerald-800 border-emerald-300',
} as const;

export const MemoriesJournalView = React.memo(function MemoriesJournalView() {
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const tripSegmentsCount = useSpatialStore((s) => s.tripSegments.length);
  const journal = useLayer9Store((s) => s.memoriesJournal);
  const profileRefinementOptIn = useLayer9Store((s) => s.profileRefinementOptIn);
  const refreshMemoriesJournal = useLayer9Store((s) => s.refreshMemoriesJournal);
  const rateMemoryStop = useLayer9Store((s) => s.rateMemoryStop);
  const setProfileRefinementOptIn = useLayer9Store((s) => s.setProfileRefinementOptIn);
  const markIouSettled = useLayer9Store((s) => s.markIouSettled);

  useEffect(() => {
    if (viewMode === 'memories') refreshMemoriesJournal();
  }, [viewMode, activeTripId, tripSegmentsCount, refreshMemoriesJournal]);

  if (viewMode !== 'memories') return null;

  const deltaEntries = journal ? Object.entries(journal.ratingDeltas) : [];

  return (
    <section
      data-testid="memories-journal-view"
      aria-label="Post-Trip Memories Journal"
      className="fixed inset-0 z-[28] bg-ground pt-(--hud-top) pb-[148px] px-4 overflow-y-auto oasis-scroll text-ink"
    >
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Trip Summary Header */}
        <header className="oasis-glass rounded-[22px] border border-line p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.07] border border-line-strong px-2.5 py-0.5 text-[11px] font-semibold text-ink">
              <Sparkles className="h-3 w-3" /> After your trip
            </div>
            <h1 className="text-[22px] font-bold tracking-tight text-ink">
              {journal?.tripTitle ?? 'Trip Memories'} — {journal?.destination ?? 'Destination'}
            </h1>
            <div className="flex items-center gap-2 text-[13px] text-muted">
              <Calendar className="h-3.5 w-3.5 text-ink-soft" />
              <span>{journal?.completedDates ?? 'Dates TBD'}</span>
              <span>·</span>
              <span>{journal?.stops.length ?? 0} {journal?.stops.length === 1 ? 'stop' : 'stops'}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono-tabular">
            <div className="rounded-2xl bg-surface border border-line px-4 py-2 text-right">
              <div className="text-[11px] text-muted">You spent</div>
              <div className="text-[18px] font-bold text-ink">
                ${(journal?.totalSpendUsd ?? 0).toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl bg-emerald-50 border border-emerald-300 px-4 py-2 text-right">
              <div className="text-[11px] text-emerald-800">Points and perks saved</div>
              <div className="text-[18px] font-bold text-emerald-800">
                ${(journal?.effectiveSavingsUsd ?? 0).toLocaleString()}
              </div>
            </div>
          </div>
        </header>

        {/* Opt-In Profile Refinement Bar */}
        <div className="oasis-glass rounded-2xl border border-line p-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="memories-optin-toggle"
              checked={profileRefinementOptIn}
              onChange={(e) => setProfileRefinementOptIn(e.target.checked)}
              className="h-4 w-4 accent-coral rounded cursor-pointer"
            />
            <span className="font-semibold text-ink">
              Learn my taste from these ratings
            </span>
            <span className="text-[12px] text-muted">
              Small nudges to what ranks first. You can turn it off anytime.
            </span>
          </label>

          {profileRefinementOptIn ? (
            <div className="flex flex-wrap items-center gap-1.5 font-mono-tabular text-[12px]">
              {deltaEntries.length === 0 ? (
                <span className="text-muted">Rate a stop below to see what changes.</span>
              ) : (
                deltaEntries.map(([k, v]) => (
                  <span
                    key={k}
                    className={`rounded-full border px-2 py-0.5 ${
                      v >= 0
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                        : 'bg-rose-100 border-rose-300 text-rose-800'
                    }`}
                  >
                    {k}: {v >= 0 ? '+' : ''}{v.toFixed(3)}
                  </span>
                ))
              )}
            </div>
          ) : (
            <span className="rounded-full bg-sunk border border-line px-2.5 py-0.5 text-[12px] text-muted">
              Off
            </span>
          )}
        </div>

        {/* Spatial Highlight Mosaic Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(journal?.stops ?? []).map((stop) => (
            <article
              key={stop.segmentId}
              style={cardTint(stop.vertical)}
              className="on-photo relative flex min-h-80 flex-col justify-between overflow-hidden rounded-[20px] border border-[color-mix(in_srgb,var(--tint-edge)_70%,transparent)] bg-night shadow-lift"
            >
              {stop.imageUrl && (
                <img src={stop.imageUrl} alt={stop.title} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
              )}
              <div className="relative flex items-center justify-between p-3 text-[12px]">
                <span className="rounded-full bg-chip px-2 py-0.5 text-ink">{stop.location}</span>
                <span className="rounded-full bg-chip px-2 py-0.5 font-mono-tabular font-semibold text-ink">
                  ${stop.effectiveCostUsd.toLocaleString()}
                </span>
              </div>

              <div className="photo-fade space-y-2 p-3.5 pt-1">
                <div>
                  <div className="text-[12px] font-mono-tabular text-muted">{stop.dateRange}</div>
                  <h2 className="text-[17px] font-medium text-ink leading-snug">{stop.title}</h2>
                  <p className="mt-1 text-[13px] text-ink-soft line-clamp-2">{stop.highlightNote}</p>
                </div>

                <div className="pt-2 border-t border-line flex items-center justify-between">
                  <span className="text-[12px] text-muted">Your rating</span>
                  <div className="flex items-center gap-0.5">
                    {([1, 2, 3, 4, 5] as const).map((star) => {
                      const active = (stop.userRating ?? 0) >= star;
                      return (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Rate ${stop.title} ${star} stars`}
                          onClick={() => rateMemoryStop(stop.segmentId, star)}
                          className="p-0.5 cursor-pointer"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              active ? 'fill-star text-star' : 'text-muted hover:text-ink'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Bottom 2-Column Settlement & E-Credit Panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Group IOU Settlement Links */}
          <div className="oasis-glass rounded-[20px] border border-line p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-[14px] font-bold text-ink">
                <Wallet className="h-4 w-4 text-ink-soft" />
                Who owes whom
              </h2>
              <span className="font-mono-tabular text-[12px] text-muted">
                {journal?.iouLinks.length ?? 0} to settle
              </span>
            </div>

            {!journal || journal.iouLinks.length === 0 ? (
              <p className="text-[13px] text-muted rounded-xl bg-surface border border-line p-3">
                Everyone is even. Add shared costs in Tools, Loyalty wallet, and you'll get Stripe, Venmo and Splitwise links here.
              </p>
            ) : (
              <div className="space-y-2">
                {journal.iouLinks.map((lnk) => (
                  <div
                    key={lnk.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      lnk.settled ? 'bg-emerald-50 border-emerald-300' : 'bg-surface border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="font-semibold text-ink">
                        {lnk.fromUserId} → {lnk.toUserId}
                      </span>
                      <span className="font-mono-tabular font-bold text-ink">
                        ${lnk.amountUsd.toFixed(2)} {lnk.currency}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                      <a href={lnk.stripeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-indigo-100 border border-indigo-300 px-2.5 py-0.5 text-indigo-800 hover:bg-indigo-200">
                        Stripe <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      <a href={lnk.venmoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-300 px-2.5 py-0.5 text-sky-800 hover:bg-sky-200">
                        Venmo <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      <a href={lnk.splitwiseUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-emerald-800 hover:bg-emerald-200">
                        Splitwise <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      {lnk.settled ? (
                        <span className="ml-auto inline-flex items-center gap-1 text-emerald-800 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => markIouSettled(lnk.id)}
                          className="btn-glass ml-auto rounded-full px-2.5 py-0.5 cursor-pointer"
                        >
                          Mark Settled
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Residual Airline E-Credit Expiration Alerts */}
          <div className="oasis-glass rounded-[20px] border border-line p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-[14px] font-bold text-ink">
                <Plane className="h-4 w-4 text-ink-soft" />
                Flight credits about to expire
              </h2>
              <span className="text-[12px] text-muted">in the next 120 days</span>
            </div>

            {!journal || journal.eCreditAlerts.length === 0 ? (
              <p className="text-[13px] text-muted rounded-xl bg-surface border border-line p-3">
                None right now. If a flight is cancelled for credit, it shows up here with the days left to use it.
              </p>
            ) : (
              <div className="space-y-2">
                {journal.eCreditAlerts.map((alert) => (
                  <div
                    key={alert.creditId}
                    className="rounded-xl bg-surface border border-line p-3 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-3.5 w-3.5 text-ink-soft shrink-0" />
                        <span className="font-semibold text-ink truncate">{alert.carrier}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${URGENCY_BADGE[alert.urgency]}`}>
                          {alert.urgency}
                        </span>
                      </div>
                      <div className="text-[12px] text-muted font-mono-tabular">
                        Expires {alert.expiresAtIso.slice(0, 10)} · {alert.daysRemaining} days left
                      </div>
                    </div>
                    <div className="font-mono-tabular text-[15px] font-bold text-ink shrink-0">
                      ${alert.amountUsd.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
});
