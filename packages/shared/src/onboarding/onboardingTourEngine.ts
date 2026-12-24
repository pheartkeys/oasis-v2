export type OnboardingWizardStepId = 1 | 2 | 3 | 4;

export type TourMilestoneId =
  | 'pan_4d_plane'
  | 'zoom_lod2b_floor'
  | 'inspect_and_return'
  | 'hold_5way_compass'
  | 'steer_omnicomposer'
  | 'explore_4pod_hud'
  | 'handsfree_peek';

export type TourCanvasEventKind =
  | 'pan'
  | 'zoom_lod2b'
  | 'card_focus_return'
  | 'hold_gesture'
  | 'omnicomposer_submit'
  | 'hud_explore'
  | 'handsfree_toggle';

export interface TourMilestoneDef {
  id: TourMilestoneId;
  order: number;
  title: string;
  instruction: string;
  hint: string;
  triggerEvent: TourCanvasEventKind;
  anchorHint: 'canvas' | 'top_hud' | 'composer' | 'overlay';
}

export const ONBOARDING_TOUR_MILESTONES: readonly TourMilestoneDef[] = [
  { id: 'pan_4d_plane', order: 1, title: 'Look around', instruction: 'Drag the wall of cards in any direction. There is more past every edge.', hint: 'Drag with the mouse, or swipe with two fingers.', triggerEvent: 'pan', anchorHint: 'canvas' },
  { id: 'zoom_lod2b_floor', order: 2, title: 'Zoom in for details', instruction: 'Zoom in until four to six cards fill the screen. Each card shows more as it grows.', hint: 'Pinch, or use + and − at the bottom right.', triggerEvent: 'zoom_lod2b', anchorHint: 'canvas' },
  { id: 'inspect_and_return', order: 3, title: 'Open a card', instruction: 'Click a card for rooms, prices and booking. Close it and you are back where you were.', hint: 'Click any card, then press Esc.', triggerEvent: 'card_focus_return', anchorHint: 'canvas' },
  { id: 'hold_5way_compass', order: 4, title: 'Hold for quick actions', instruction: 'Press and hold a card, then drag: right to star it, left to compare, down to send it to the chat, up to remove it.', hint: 'Hold until the choices appear, then drag to one.', triggerEvent: 'hold_gesture', anchorHint: 'canvas' },
  { id: 'steer_omnicomposer', order: 5, title: 'Just ask', instruction: 'Use the box at the bottom to tell Oasis what you want, or to message your group.', hint: 'Try "step-free" and press Return.', triggerEvent: 'omnicomposer_submit', anchorHint: 'composer' },
  { id: 'explore_4pod_hud', order: 6, title: 'Find everything at the top', instruction: 'Trips on the left, search and filters in the middle, your picks and tools on the right.', hint: 'Open Tools to see what else is there.', triggerEvent: 'hud_explore', anchorHint: 'top_hud' },
  { id: 'handsfree_peek', order: 7, title: 'Hands-free, if you like', instruction: 'Control Oasis by looking and speaking. It stays off until you turn it on.', hint: 'Find Look and speak in Tools, or skip this.', triggerEvent: 'handsfree_toggle', anchorHint: 'overlay' },
] as const;

export interface OnboardingStateSnapshot {
  wizardStep: OnboardingWizardStepId;
  wizardOpen: boolean;
  wizardCompleted: boolean;
  wizardSkipped: boolean;
  tourActive: boolean;
  completedMilestoneIds: TourMilestoneId[];
  skippedMilestoneIds: TourMilestoneId[];
  activeMilestoneId: TourMilestoneId | null;
  progressPct: number;
  updatedAt: number;
}

const VALID_IDS: ReadonlySet<TourMilestoneId> = new Set(ONBOARDING_TOUR_MILESTONES.map((m) => m.id));
const BY_ID: ReadonlyMap<TourMilestoneId, TourMilestoneDef> = new Map(
  ONBOARDING_TOUR_MILESTONES.map((m) => [m.id, m]),
);

const normStep = (step: number | undefined): OnboardingWizardStepId =>
  step === 1 || step === 2 || step === 3 || step === 4 ? step : 1;

function dedupeIds(ids: readonly unknown[] | undefined): TourMilestoneId[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<TourMilestoneId>();
  for (const id of ids) {
    if (typeof id === 'string' && VALID_IDS.has(id as TourMilestoneId)) {
      seen.add(id as TourMilestoneId);
    }
  }
  return [...seen];
}

const calcProgress = (done: readonly TourMilestoneId[], skipped: readonly TourMilestoneId[]) =>
  Math.round((new Set([...done, ...skipped]).size / ONBOARDING_TOUR_MILESTONES.length) * 100);

const nextUnresolved = (
  done: readonly TourMilestoneId[],
  skipped: readonly TourMilestoneId[],
): TourMilestoneId | null => {
  const resolved = new Set<TourMilestoneId>([...done, ...skipped]);
  return ONBOARDING_TOUR_MILESTONES.find((m) => !resolved.has(m.id))?.id ?? null;
};

const emptyState = (nowMs = Date.now()): OnboardingStateSnapshot => ({
  wizardStep: 1,
  wizardOpen: false,
  wizardCompleted: false,
  wizardSkipped: false,
  tourActive: false,
  completedMilestoneIds: [],
  skippedMilestoneIds: [],
  activeMilestoneId: null,
  progressPct: 0,
  updatedAt: nowMs,
});

export class OnboardingTourEngine {
  private state: OnboardingStateSnapshot;

  constructor(initial?: Partial<OnboardingStateSnapshot>) {
    this.state = emptyState();
    if (initial) this.hydrate(initial);
  }

  public getSnapshot(): OnboardingStateSnapshot {
    return {
      ...this.state,
      completedMilestoneIds: [...this.state.completedMilestoneIds],
      skippedMilestoneIds: [...this.state.skippedMilestoneIds],
    };
  }

  public setWizardStep(step: OnboardingWizardStepId): OnboardingStateSnapshot {
    return this.patch({ wizardStep: normStep(step) });
  }

  public openWizard(step?: OnboardingWizardStepId): OnboardingStateSnapshot {
    return this.patch({
      wizardOpen: true,
      ...(step !== undefined ? { wizardStep: normStep(step) } : {}),
    });
  }

  public completeWizard(): OnboardingStateSnapshot {
    return this.patch({ wizardCompleted: true, wizardSkipped: false, wizardOpen: false });
  }

  public skipWizard(): OnboardingStateSnapshot {
    return this.patch({ wizardSkipped: true, wizardCompleted: false, wizardOpen: false });
  }

  public startTour(): OnboardingStateSnapshot {
    let nextId = nextUnresolved(this.state.completedMilestoneIds, this.state.skippedMilestoneIds);
    if (nextId === null) {
      this.state.completedMilestoneIds = [];
      this.state.skippedMilestoneIds = [];
      nextId = ONBOARDING_TOUR_MILESTONES[0].id;
    }
    return this.patch({
      tourActive: true,
      activeMilestoneId: nextId,
      progressPct: calcProgress(this.state.completedMilestoneIds, this.state.skippedMilestoneIds),
    });
  }

  public stopTour(): OnboardingStateSnapshot {
    return this.patch({ tourActive: false, activeMilestoneId: null });
  }

  public recordCanvasEvent(event: TourCanvasEventKind): {
    matchedMilestoneId: TourMilestoneId | null;
    snapshot: OnboardingStateSnapshot;
  } {
    const active = this.state.tourActive && this.state.activeMilestoneId
      ? BY_ID.get(this.state.activeMilestoneId)
      : undefined;
    if (!active || active.triggerEvent !== event) {
      return { matchedMilestoneId: null, snapshot: this.getSnapshot() };
    }
    return { matchedMilestoneId: active.id, snapshot: this.resolveActive('completed') };
  }

  public completeActiveMilestone(): OnboardingStateSnapshot {
    return this.resolveActive('completed');
  }

  public skipActiveMilestone(): OnboardingStateSnapshot {
    return this.resolveActive('skipped');
  }

  public hydrate(data: Partial<OnboardingStateSnapshot>): OnboardingStateSnapshot {
    const completed = dedupeIds(data.completedMilestoneIds);
    const completedSet = new Set(completed);
    const skipped = dedupeIds(data.skippedMilestoneIds).filter((id) => !completedSet.has(id));
    const unresolved = nextUnresolved(completed, skipped);
    const tourActive = Boolean(data.tourActive) && unresolved !== null;
    const requested = data.activeMilestoneId && VALID_IDS.has(data.activeMilestoneId)
      ? data.activeMilestoneId
      : null;
    const activeId = requested && !completedSet.has(requested) && !skipped.includes(requested)
      ? requested
      : unresolved;

    this.state = {
      wizardStep: normStep(data.wizardStep),
      wizardOpen: Boolean(data.wizardOpen),
      wizardCompleted: Boolean(data.wizardCompleted),
      wizardSkipped: Boolean(data.wizardSkipped),
      tourActive,
      completedMilestoneIds: completed,
      skippedMilestoneIds: skipped,
      activeMilestoneId: tourActive ? activeId : null,
      progressPct: calcProgress(completed, skipped),
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
    };
    return this.getSnapshot();
  }

  public reset(): OnboardingStateSnapshot {
    this.state = emptyState();
    return this.getSnapshot();
  }

  private patch(updates: Partial<OnboardingStateSnapshot>): OnboardingStateSnapshot {
    this.state = { ...this.state, ...updates, updatedAt: Date.now() };
    return this.getSnapshot();
  }

  private resolveActive(outcome: 'completed' | 'skipped'): OnboardingStateSnapshot {
    const activeId = this.state.activeMilestoneId;
    if (!this.state.tourActive || !activeId) return this.getSnapshot();
    const done = this.state.completedMilestoneIds.filter((id) => id !== activeId);
    const skip = this.state.skippedMilestoneIds.filter((id) => id !== activeId);
    if (outcome === 'completed') done.push(activeId);
    else skip.push(activeId);
    const nextId = nextUnresolved(done, skip);
    return this.patch({
      completedMilestoneIds: done,
      skippedMilestoneIds: skip,
      activeMilestoneId: nextId,
      tourActive: nextId !== null,
      progressPct: calcProgress(done, skip),
    });
  }
}
