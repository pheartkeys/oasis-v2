import React from 'react';
import { Check, SkipForward, Sparkles, X } from 'lucide-react';
import { ONBOARDING_TOUR_MILESTONES } from '@oasis/shared';
import { useLayer11Store } from '../../state/useLayer11Store';

export const InteractiveGestureTour = React.memo(function InteractiveGestureTour() {
  const onboarding = useLayer11Store((s) => s.onboarding);
  const completeActiveMilestone = useLayer11Store((s) => s.completeActiveMilestone);
  const skipActiveMilestone = useLayer11Store((s) => s.skipActiveMilestone);
  const stopTour = useLayer11Store((s) => s.stopTour);

  if (!onboarding.tourActive) return null;

  const total = ONBOARDING_TOUR_MILESTONES.length;
  const activeIdx = Math.max(
    0,
    ONBOARDING_TOUR_MILESTONES.findIndex((m) => m.id === onboarding.activeMilestoneId),
  );
  const milestone = ONBOARDING_TOUR_MILESTONES[activeIdx];
  const completedSet = new Set(onboarding.completedMilestoneIds);
  const skippedSet = new Set(onboarding.skippedMilestoneIds);

  return (
    <aside
      data-testid="interactive-gesture-tour"
      aria-label="Interactive Gesture Tour"
      className="fixed top-[64px] left-1/2 -translate-x-1/2 z-[36] w-[min(92vw,520px)] pointer-events-auto"
    >
      <div className="oasis-glass rounded-[20px] p-4 space-y-3 border border-amber-400/35">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 text-[10.5px] font-mono-tabular">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-amber-300 font-semibold">
                <Sparkles className="h-3 w-3" />
                Step {milestone.order}/{total}
              </span>
              <span className="text-zinc-400">{onboarding.progressPct}% complete</span>
              <span className="rounded-full bg-white/[0.06] border border-white/10 px-2 py-0.5 text-[9.5px] text-zinc-300 uppercase">
                {milestone.anchorHint.replace('_', ' ')}
              </span>
            </div>
            <h2 className="text-[14px] font-bold text-white leading-tight">{milestone.title}</h2>
          </div>

          <button
            type="button"
            onClick={stopTour}
            aria-label="Close gesture tour"
            className="rounded-full bg-white/10 hover:bg-white/20 p-1 text-zinc-300 cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="text-[12px] text-zinc-200 leading-snug">{milestone.instruction}</p>
        <p className="rounded-xl bg-black/35 border border-white/10 px-3 py-1.5 text-[11px] text-amber-200/90">
          Hint: {milestone.hint}
        </p>

        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${Math.max(6, onboarding.progressPct)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1" aria-label="Tour milestone progress">
            {ONBOARDING_TOUR_MILESTONES.map((m) => {
              const isDone = completedSet.has(m.id);
              const isSkipped = skippedSet.has(m.id);
              const isActive = m.id === milestone.id;
              return (
                <span
                  key={m.id}
                  title={`${m.order}. ${m.title}`}
                  className={`h-2 rounded-full transition-all ${
                    isActive
                      ? 'w-6 bg-amber-400'
                      : isDone
                        ? 'w-2.5 bg-emerald-400'
                        : isSkipped
                          ? 'w-2.5 bg-zinc-500'
                          : 'w-2 bg-white/20'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="tour-skip-btn"
              onClick={skipActiveMilestone}
              className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/12 px-2.5 py-1 text-[11px] text-zinc-300 cursor-pointer"
            >
              <SkipForward className="h-3 w-3" />
              Skip Step
            </button>
            <button
              type="button"
              data-testid="tour-next-btn"
              onClick={completeActiveMilestone}
              className="inline-flex items-center gap-1 rounded-full oasis-amber-btn px-3 py-1 text-[11px] cursor-pointer"
            >
              <Check className="h-3 w-3" />
              Complete Step
            </button>
            <button
              type="button"
              data-testid="tour-finish-btn"
              onClick={stopTour}
              className="rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/12 px-2.5 py-1 text-[11px] text-zinc-200 cursor-pointer"
            >
              Finish Tour
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
});
