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
      className="fixed top-(--hud-top) left-1/2 -translate-x-1/2 z-[36] w-[min(92vw,520px)] pointer-events-auto"
    >
      <div className="oasis-glass rounded-[20px] p-4 space-y-3 border border-line-strong">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 text-[12px] font-mono-tabular">
              <span className="inline-flex items-center gap-1 rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 text-ink font-semibold">
                <Sparkles className="h-3 w-3" />
                Step {milestone.order}/{total}
              </span>
              <span className="text-muted">{onboarding.progressPct}% complete</span>
              <span className="rounded-full bg-sunk border border-line px-2 py-0.5 text-[11px] text-ink-soft">
                {milestone.anchorHint.replace('_', ' ')}
              </span>
            </div>
            <h2 className="text-[15px] font-bold text-ink leading-tight">{milestone.title}</h2>
          </div>

          <button
            type="button"
            onClick={stopTour}
            aria-label="Close gesture tour"
            className="rounded-full bg-ink/[0.06] hover:bg-ink/10 p-1 text-ink-soft cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="text-[13px] text-ink leading-snug">{milestone.instruction}</p>
        <p className="rounded-xl bg-surface border border-line px-3 py-1.5 text-[12px] text-ink">
          Hint: {milestone.hint}
        </p>

        <div className="h-1.5 w-full rounded-full bg-ink/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-coral to-emerald-400 transition-all duration-300"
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
                      ? 'w-6 bg-coral'
                      : isDone
                        ? 'w-2.5 bg-emerald-400'
                        : isSkipped
                          ? 'w-2.5 bg-line-strong'
                          : 'w-2 bg-ink/10'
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
              className="inline-flex items-center gap-1 rounded-full bg-sunk hover:bg-ink/10 border border-line px-2.5 py-1 text-[12px] text-ink-soft cursor-pointer"
            >
              <SkipForward className="h-3 w-3" />
              Skip Step
            </button>
            <button
              type="button"
              data-testid="tour-next-btn"
              onClick={completeActiveMilestone}
              className="inline-flex items-center gap-1 rounded-full btn-primary px-3 py-1 text-[12px] cursor-pointer"
            >
              <Check className="h-3 w-3" />
              Complete Step
            </button>
            <button
              type="button"
              data-testid="tour-finish-btn"
              onClick={stopTour}
              className="rounded-full border border-line-strong bg-sunk hover:bg-ink/[0.06] px-2.5 py-1 text-[12px] text-ink cursor-pointer"
            >
              Finish Tour
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
});
