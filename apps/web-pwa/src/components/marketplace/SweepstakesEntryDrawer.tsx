import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Gift, ShieldCheck, X } from 'lucide-react';
import { buildOfficialRulesDisclosure, formatSweepstakesCountdown, validateSweepstakesEligibility } from '@oasis/shared';
import { useLayer10Store } from '../../state/useLayer10Store';

/**
 * Compliance-first Sweepstakes Entry Drawer with mandatory "No Purchase Necessary",
 * official rules & odds disclosure, live countdown, and confirmation receipt.
 */
export const SweepstakesEntryDrawer = React.memo(function SweepstakesEntryDrawer() {
  const activeSweepstakesItemId = useLayer10Store((s) => s.activeSweepstakesItemId);
  const sponsoredEntries = useLayer10Store((s) => s.sponsoredEntries);
  const sweepstakesReceipts = useLayer10Store((s) => s.sweepstakesReceipts);
  const consent = useLayer10Store((s) => s.consent);
  const closeSweepstakesDrawer = useLayer10Store((s) => s.closeSweepstakesDrawer);
  const openSweepstakesDrawer = useLayer10Store((s) => s.openSweepstakesDrawer);
  const enterSweepstakes = useLayer10Store((s) => s.enterSweepstakes);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [errorReasons, setErrorReasons] = useState<string[]>([]);

  useEffect(() => {
    if (!activeSweepstakesItemId) return;
    setErrorReasons([]);
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeSweepstakesDrawer(); } };
    window.addEventListener('keydown', onKeyDown);
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => { window.removeEventListener('keydown', onKeyDown); window.clearInterval(timer); };
  }, [activeSweepstakesItemId, closeSweepstakesDrawer]);

  const sweepstakesList = useMemo(
    () => sponsoredEntries.filter((e) => e.commercial.kind === 'sweepstakes' && e.commercial.sweepstakes),
    [sponsoredEntries],
  );
  const activeEntry = useMemo(
    () => sweepstakesList.find((e) => e.item.id === activeSweepstakesItemId) ?? sweepstakesList[0] ?? null,
    [activeSweepstakesItemId, sweepstakesList],
  );

  if (!activeSweepstakesItemId) return null;

  const details = activeEntry?.commercial.sweepstakes;
  const rules = details ? buildOfficialRulesDisclosure(details) : null;
  const countdown = details ? formatSweepstakesCountdown(details.endsAtIso, nowMs) : null;
  const existingReceipt = details ? sweepstakesReceipts.find((r) => r.sweepstakesId === details.sweepstakesId) ?? null : null;
  const eligibility = details
    ? validateSweepstakesEligibility(details, {
        existingEntryCount: sweepstakesReceipts.filter((r) => r.sweepstakesId === details.sweepstakesId).length,
        nowMs,
      })
    : null;

  const handleEnter = () => {
    if (!activeEntry) return;
    const res = enterSweepstakes(activeEntry.item.id);
    setErrorReasons(res.ok ? [] : res.reasons);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Sweepstakes Entry and Official Rules" data-testid="sweepstakes-entry-drawer"
      onClick={closeSweepstakesDrawer} className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4 pb-20"
    >
      <div data-scroll-isolated="true" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] max-h-[80vh] flex flex-col overflow-hidden rounded-[22px] bg-[#12141C]/95 backdrop-blur-2xl border border-amber-400/30 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[12px]"
      >
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/45 text-amber-300">
              <Gift className="h-4 w-4" />
            </span>
            <div>
              <div className="font-semibold text-white text-[13px]">Opt-In Sweepstakes</div>
              <div className="text-[10.5px] text-zinc-400">{activeEntry?.commercial.sponsorName ?? 'Verified Promotions'}</div>
            </div>
          </div>
          <button type="button" aria-label="Close sweepstakes drawer" onClick={closeSweepstakesDrawer}
            className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          ><X className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto oasis-scroll p-5 space-y-4">
          {!consent.sweepstakesEnabled ? (
            <div className="rounded-xl bg-white/[0.04] border border-white/12 p-4 text-zinc-300 space-y-1.5">
              <div className="font-semibold text-white">Sweepstakes are currently hidden</div>
              <p className="text-[11px] text-zinc-400">Re-enable Sponsored Offers in the Intel menu whenever you want to browse giveaways.</p>
            </div>
          ) : !activeEntry || !details || !rules || !countdown ? (
            <div className="rounded-xl bg-white/[0.04] border border-white/12 p-4 text-zinc-300">No active sweepstakes available.</div>
          ) : (
            <>
              {sweepstakesList.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {sweepstakesList.map((swp) => (
                    <button key={swp.item.id} type="button" onClick={() => openSweepstakesDrawer(swp.item.id)}
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold border cursor-pointer ${swp.item.id === activeEntry.item.id ? 'bg-amber-400 text-[#090A0F] border-amber-300' : 'bg-black/45 text-zinc-300 border-white/12'}`}
                    >{swp.item.title}</button>
                  ))}
                </div>
              )}

              <div className="rounded-2xl bg-black/50 border border-white/12 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-amber-400/20 border border-amber-400/50 px-2.5 py-0.5 text-[10.5px] font-mono-tabular font-bold text-amber-200">{rules.prizeValueLabel}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] border border-white/12 px-2.5 py-0.5 text-[10.5px] font-mono-tabular text-sky-200">
                    <Clock className="h-3 w-3" /> {countdown.label}
                  </span>
                </div>
                <h3 className="text-[16px] font-bold text-white leading-snug">{details.prizeTitle}</h3>
                <p className="text-[11.5px] leading-relaxed text-zinc-300">{activeEntry.item.summary}</p>
              </div>

              <div className="rounded-2xl bg-black/45 border border-emerald-400/30 p-4 space-y-2 text-[11px]">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" /> Official Rules &amp; Odds Disclosure
                </div>
                <p className="font-semibold text-amber-100 leading-relaxed">{rules.noPurchaseNotice}</p>
                <div className="space-y-1 text-zinc-300">
                  <div><span className="text-zinc-400">Eligibility:</span> {rules.eligibility}</div>
                  <div><span className="text-zinc-400">Odds:</span> {rules.odds}</div>
                  <div><span className="text-zinc-400">Summary:</span> {rules.summary}</div>
                </div>
              </div>

              {errorReasons.length > 0 && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 p-3 text-[11px] text-rose-200">
                  {errorReasons.map((r) => <div key={r}>• {r}</div>)}
                </div>
              )}

              {existingReceipt ? (
                <div data-testid="sweepstakes-receipt-code" className="rounded-2xl bg-emerald-500/15 border border-emerald-400/45 p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Entry Confirmed · No Purchase Necessary Acknowledged
                  </div>
                  <div className="font-mono-tabular text-[18px] font-bold text-white tracking-wider">{existingReceipt.confirmationCode}</div>
                  <div className="text-[10.5px] text-zinc-300 font-mono-tabular">
                    Entered {new Date(existingReceipt.enteredAt).toLocaleString()} · Entry ID {existingReceipt.entryId}
                  </div>
                </div>
              ) : (
                <button type="button" data-testid="sweepstakes-enter-btn" disabled={!eligibility?.eligible} onClick={handleEnter}
                  className="oasis-amber-btn w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-[12.5px] font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                ><Gift className="h-4 w-4" /> Enter Drawing (No Purchase Necessary)</button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
});
