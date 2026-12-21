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
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const URGENCY_BADGE = {
  critical: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
  warning: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  nominal: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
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
      className="fixed inset-0 z-[28] bg-[#090A0F] pt-[96px] pb-[148px] px-4 overflow-y-auto oasis-scroll text-zinc-100"
    >
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Trip Summary Header */}
        <header className="oasis-glass rounded-[22px] border border-white/12 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
              <Sparkles className="h-3 w-3" /> Post-Trip Memories &amp; Settlement Mode
            </div>
            <h1 className="text-[22px] font-bold tracking-tight text-white">
              {journal?.tripTitle ?? 'Trip Memories'} — {journal?.destination ?? 'Destination'}
            </h1>
            <div className="flex items-center gap-2 text-[12px] text-zinc-400">
              <Calendar className="h-3.5 w-3.5 text-amber-400" />
              <span>{journal?.completedDates ?? 'Dates TBD'}</span>
              <span>·</span>
              <span>{journal?.stops.length ?? 0} spatial highlights</span>
            </div>
          </div>

          <div className="flex items-center gap-3 font-mono-tabular">
            <div className="rounded-2xl bg-black/45 border border-white/10 px-4 py-2 text-right">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">Total Spend</div>
              <div className="text-[18px] font-bold text-white">
                ${(journal?.totalSpendUsd ?? 0).toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/35 px-4 py-2 text-right">
              <div className="text-[10px] uppercase tracking-wider text-emerald-300">Effective Savings</div>
              <div className="text-[18px] font-bold text-emerald-300">
                ${(journal?.effectiveSavingsUsd ?? 0).toLocaleString()}
              </div>
            </div>
          </div>
        </header>

        {/* Opt-In Profile Refinement Bar */}
        <div className="oasis-glass rounded-2xl border border-white/12 p-4 flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="memories-optin-toggle"
              checked={profileRefinementOptIn}
              onChange={(e) => setProfileRefinementOptIn(e.target.checked)}
              className="h-4 w-4 accent-amber-400 rounded cursor-pointer"
            />
            <span className="font-semibold text-white">
              Refine long-term TravelerProfile from my ratings
            </span>
            <span className="text-[11px] text-zinc-400">
              (Strictly opt-in · damped deltas bounded to [-0.08, +0.08])
            </span>
          </label>

          {profileRefinementOptIn ? (
            <div className="flex flex-wrap items-center gap-1.5 font-mono-tabular text-[10.5px]">
              {deltaEntries.length === 0 ? (
                <span className="text-zinc-400">Rate any stop below to compute bounded weight deltas.</span>
              ) : (
                deltaEntries.map(([k, v]) => (
                  <span
                    key={k}
                    className={`rounded-full border px-2 py-0.5 ${
                      v >= 0
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                    }`}
                  >
                    {k}: {v >= 0 ? '+' : ''}{v.toFixed(3)}
                  </span>
                ))
              )}
            </div>
          ) : (
            <span className="rounded-full bg-white/[0.06] border border-white/12 px-2.5 py-0.5 text-[10.5px] text-zinc-400">
              Profile weights untouched (Opt-out default)
            </span>
          )}
        </div>

        {/* Spatial Highlight Mosaic Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(journal?.stops ?? []).map((stop) => (
            <article
              key={stop.segmentId}
              className="oasis-glass rounded-[20px] border border-white/12 overflow-hidden flex flex-col"
            >
              <div className="h-36 w-full bg-gradient-to-br from-[#172133] via-[#101622] to-[#261c10] relative overflow-hidden">
                {stop.imageUrl && (
                  <img
                    src={stop.imageUrl}
                    alt={stop.title}
                    className="h-full w-full object-cover opacity-85"
                    loading="lazy"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#090A0F]/85 via-transparent to-transparent" />
                <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10.5px]">
                  <span className="rounded-full bg-black/65 border border-white/15 px-2 py-0.5 text-amber-200">
                    {stop.location}
                  </span>
                  <span className="font-mono-tabular rounded-full bg-black/65 border border-white/15 px-2 py-0.5 text-zinc-100">
                    ${stop.effectiveCostUsd.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-mono-tabular text-zinc-400">{stop.dateRange}</div>
                  <h2 className="text-[14px] font-bold text-white leading-snug">{stop.title}</h2>
                  <p className="mt-1 text-[11.5px] text-zinc-300 line-clamp-2">{stop.highlightNote}</p>
                </div>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                  <span className="text-[10.5px] text-zinc-400">Your rating</span>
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
                              active ? 'fill-amber-400 text-amber-400' : 'text-zinc-600 hover:text-amber-300'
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
          <div className="oasis-glass rounded-[20px] border border-white/12 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-[13.5px] font-bold text-white">
                <Wallet className="h-4 w-4 text-amber-400" />
                Group IOU Settlement Links
              </h2>
              <span className="font-mono-tabular text-[10.5px] text-zinc-400">
                {journal?.iouLinks.length ?? 0} minimal transfer(s)
              </span>
            </div>

            {!journal || journal.iouLinks.length === 0 ? (
              <p className="text-[11.5px] text-zinc-400 rounded-xl bg-black/35 border border-white/10 p-3">
                All shared group expenses are currently balanced. Add group costs in Wallet &amp; Overlays to generate minimal Stripe, Venmo, and Splitwise links.
              </p>
            ) : (
              <div className="space-y-2">
                {journal.iouLinks.map((lnk) => (
                  <div
                    key={lnk.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      lnk.settled ? 'bg-emerald-500/8 border-emerald-400/30' : 'bg-black/40 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-semibold text-white">
                        {lnk.fromUserId} → {lnk.toUserId}
                      </span>
                      <span className="font-mono-tabular font-bold text-amber-300">
                        ${lnk.amountUsd.toFixed(2)} {lnk.currency}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <a href={lnk.stripeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/35 px-2.5 py-0.5 text-indigo-200 hover:bg-indigo-500/30">
                        Stripe <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      <a href={lnk.venmoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 border border-sky-400/35 px-2.5 py-0.5 text-sky-200 hover:bg-sky-500/30">
                        Venmo <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      <a href={lnk.splitwiseUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/35 px-2.5 py-0.5 text-emerald-200 hover:bg-emerald-500/30">
                        Splitwise <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                      {lnk.settled ? (
                        <span className="ml-auto inline-flex items-center gap-1 text-emerald-300 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => markIouSettled(lnk.id)}
                          className="ml-auto rounded-full bg-amber-400 text-[#090A0F] font-semibold px-2.5 py-0.5 cursor-pointer"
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
          <div className="oasis-glass rounded-[20px] border border-white/12 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-[13.5px] font-bold text-white">
                <Plane className="h-4 w-4 text-amber-400" />
                Residual Airline E-Credit Alerts
              </h2>
              <span className="text-[10.5px] text-zinc-400">critical &lt;45d · warning &lt;120d</span>
            </div>

            {!journal || journal.eCreditAlerts.length === 0 ? (
              <p className="text-[11.5px] text-zinc-400 rounded-xl bg-black/35 border border-white/10 p-3">
                No expiring residual airline eCredits detected for this trip. Cancelled flight credits automatically surface here with countdown alerts.
              </p>
            ) : (
              <div className="space-y-2">
                {journal.eCreditAlerts.map((alert) => (
                  <div
                    key={alert.creditId}
                    className="rounded-xl bg-black/40 border border-white/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        <span className="font-semibold text-white truncate">{alert.carrier}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[9.5px] uppercase font-bold ${URGENCY_BADGE[alert.urgency]}`}>
                          {alert.urgency}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-zinc-400 font-mono-tabular">
                        Expires {alert.expiresAtIso.slice(0, 10)} · {alert.daysRemaining}d remaining
                      </div>
                    </div>
                    <div className="font-mono-tabular text-[15px] font-bold text-amber-300 shrink-0">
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
