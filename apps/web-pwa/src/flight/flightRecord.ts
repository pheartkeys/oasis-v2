import { commandBus, type AgentExecutionMode } from '@oasis/shared';
import { useGovernanceUiStore } from '../state/useGovernanceUiStore';
import { useLayer9Store } from '../state/useLayer9Store';
import { useSpatialStore } from '../state/useSpatialStore';
import { useReplyStore } from './useReplyStore';

/**
 * What the current answer really did. Its closing words, its Undo and its list of changes all come from here,
 * so they can't tell different stories.
 */

/** The parts of the screen a command can change that the trip's own undo list doesn't cover. */
interface View {
  /** What is open on top of the cards: one card, a comparison, or nothing. */
  onTop: { card: string | null; lod: 3 | 4 | null; comparing: readonly string[] | null };
  panel: ReturnType<typeof useSpatialStore.getState>['sidePanel'];
  mode: AgentExecutionMode;
}

interface Change {
  label: string;
  /** Its step in the trip's undo list, if it made one. */
  step: string | null;
  before: View;
  after: View;
  /** Takes the camera back to where it was. */
  back?: () => void;
}

let changes: Change[] = [];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const lastStep = () => commandBus.getTripHistorySnapshot(useSpatialStore.getState().activeTripId).lastUndoId;

function look(): View {
  const s = useSpatialStore.getState();
  return {
    onTop: { card: s.focusedItemId, lod: s.focusedLod, comparing: s.compareOverlayOpen ? s.compareItemIds : null },
    panel: s.sidePanel,
    mode: useGovernanceUiStore.getState().agentExecutionMode,
  };
}

function publish(next: Change[]): void {
  changes = next;
  useReplyStore.setState({ did: changes.map((c) => c.label) });
}

export function beginFlight(): void {
  publish([]);
}

/** Makes a change that one tap on Undo takes back. Something that turns out to change nothing isn't listed. */
export function recordChange(label: string, change: () => void, back?: () => void): void {
  const before = look();
  const stepBefore = lastStep();
  change();
  const after = look();
  const step = lastStep() === stepBefore ? null : lastStep();
  if (step || back || !same(before, after)) publish([...changes, { label, step, before, after, back }]);
}

/** False when the person has done something of their own on top of it since, which stays. */
function takeBack({ step, before, after, back }: Change): boolean {
  const sp = useSpatialStore.getState();
  if (step && lastStep() !== step) return false;
  if (step) commandBus.undo(sp.activeTripId);
  // Only what the change itself moved, and only if it is still where the change left it.
  const now = look();
  const mine = (part: keyof View) => !same(before[part], after[part]) && same(now[part], after[part]);
  if (mine('onTop')) {
    const { card, lod, comparing } = before.onTop;
    if (now.onTop.comparing) sp.closeCompareOverlay();
    if (comparing) sp.openCompareOverlay([...comparing]);
    else sp.setFocusedItem(card, lod);
  }
  if (mine('panel')) sp.setSidePanel(before.panel);
  if (mine('mode')) useGovernanceUiStore.getState().setAgentExecutionMode(before.mode);
  back?.();
  return true;
}

/** For a model that takes back its own last change. False when it has none left to take back. */
export function undoLastChange(): boolean {
  const last = changes.at(-1);
  if (!last || !takeBack(last)) return false;
  publish(changes.slice(0, -1));
  return true;
}

export function undoFlight(): void {
  const kept = changes.reduceRight((n, c) => (takeBack(c) ? n : n + 1), 0);
  useSpatialStore.getState().setToast(kept ? 'Undid what I could. Your own changes since then are kept.' : 'Undone');
  publish([]);
}

/** What to say for an answer that came without words of its own. */
export function closingWords(finished: boolean): string {
  const { did, offers } = useReplyStore.getState();
  const previewed = useLayer9Store.getState().dryRunGhostDiffs.length > 0;
  const pointed = useGovernanceUiStore.getState().guideHighlightedIds.length > 0;
  if (!did.length && !offers.length && !previewed && !pointed) return 'I didn’t change anything.';
  if (!finished) return 'Here’s how far I got.';
  if (did.length) return 'Done.';
  if (offers.length) return 'Here’s what I suggest.';
  return previewed ? 'Here’s what I would change.' : 'I’ve pointed out the ones that fit.';
}
