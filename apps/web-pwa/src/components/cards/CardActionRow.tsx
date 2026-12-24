import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CalendarDays, MessageCircle, Pin, Users, X } from 'lucide-react';
import type { CardActionId, CardAttention, ComposerTargetId, MosaicItem } from '@oasis/shared';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { messageBox, targetName, toCardTokenPayload } from '../composer/cardChatBridge';
import { PHOTO_BTN, ShortlistButton } from './cardLabels';

const ACTION_ROW_PX = 34;
/** Rows sit further apart on touch, so each button keeps a full-size target. */
export const actionRowsPx = (rows: number) => rows * ACTION_ROW_PX + Math.max(0, rows - 1) * 6;
const GAP_PX = 6;
/** On touch, round buttons stand further apart. */
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** How many round buttons fit side by side, best first. The rest are on the opened card. */
export const iconsThatFit = (widthPx: number, touch = TOUCH) => Math.max(0, Math.floor((widthPx + 4) / (touch ? 40 : 32)));
/** Room each button needs with its words on. The heart and the cross are clear without any. */
const LABEL_PX: Partial<Record<CardActionId, number>> = { add_to_trip: 104, ask_group: 98, best_date: 150, compare: 92, ask_oasis: 98 };

/** Best first: as many actions as fit get words (two on ranks 2 to 9), and every other one stays an icon. */
export function splitCardActions(
  actions: readonly CardActionId[], roomPx: number, rows: number, rank: number,
): { labelled: CardActionId[]; icons: CardActionId[]; rows: number } {
  // Smaller cards keep the three quick buttons they have always had.
  if (rank > 9) return { labelled: [], icons: ['shortlist', 'compare', 'dismiss'], rows: 0 };
  const labelled: CardActionId[] = [];
  let left = rows > 0 ? roomPx : 0, row = 1;
  for (const id of actions) {
    const width = LABEL_PX[id];
    if (!width || (rank > 1 && labelled.length === 2)) continue;
    if (width > left && row < rows) { left = roomPx; row++; }
    if (width > left) break;
    labelled.push(id);
    left -= width + GAP_PX;
  }
  return { labelled, icons: actions.filter((id) => !labelled.includes(id)), rows: labelled.length ? Math.min(row, rows) : 0 };
}

/** The cheapest day around the trip's dates, if any beats the price on the card. */
export function bestDay(item: MosaicItem, checkIn: string): { label: string; saving: number } | null {
  const [best] = [...item.dateFlexCurve].sort((a, b) => a.price - b.price || Math.abs(a.offsetDays) - Math.abs(b.offsetDays));
  if (!best || best.offsetDays === 0 || best.price >= item.price) return null;
  const date = new Date(Date.parse(checkIn) + best.offsetDays * 86_400_000);
  return { label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), saving: item.price - best.price };
}

/** Puts the card in the message box for the person to send. Nothing goes out by itself. */
function stageCard(item: MosaicItem, target: ComposerTargetId, byPointer: boolean): void {
  const { activeComposerTarget, setActiveComposerTarget, stageCardToken, stagedCardTokens } = useGovernanceUiStore.getState();
  const { setToast } = useSpatialStore.getState();
  const box = messageBox();
  // Words written for one person, and cards picked for them, never move to another.
  if ((box?.value.trim() || stagedCardTokens.length > 0) && activeComposerTarget !== target) {
    setToast(`Send or clear your message to ${targetName(activeComposerTarget)} first`);
    return;
  }
  setActiveComposerTarget(target);
  stageCardToken(toCardTokenPayload(item));
  // In the box, a second or a held Enter would send. So the keyboard stays on the card, and hears where the card went.
  if (byPointer) box?.focus();
  else setToast(`${item.title} is in your message to ${targetName(target)}. Press M to write it`);
}

export interface CardActionHandlers {
  item: MosaicItem;
  isPinned: boolean;
  isShortlisted: boolean;
  isInCompareTray: boolean;
  onToggleCompare: (itemId: string) => void;
  onEliminate: (itemId: string) => void;
  onQuickPin: (item: MosaicItem) => void;
  /** An opened card leaves first, since it covers the message box on a small screen. */
  onAsk?: () => void;
}

const UNRANKED: Pick<CardAttention, 'actions' | 'rank'> = { actions: [], rank: Infinity };

/** Splits a card's actions for the height it can spare, and holds its cheaper-day preview: only this card shows it, the trip's dates stay. */
export function useCardActions(item: MosaicItem, attention: Pick<CardAttention, 'actions' | 'rank'> | undefined, roomPx: number, sparePx: number) {
  const { actions, rank } = attention ?? UNRANKED;
  const checkIn = useSpatialStore((s) => s.tripDates.checkIn);
  const [previewing, setPreviewing] = useState(false);
  const day = useMemo(() => (actions.includes('best_date') ? bestDay(item, checkIn) : null), [actions, checkIn, item]);
  const rows = [2, 1].find((n) => actionRowsPx(n) <= sparePx) ?? 0;
  const split = splitCardActions(day ? actions : actions.filter((id) => id !== 'best_date'), roomPx, rows, rank);
  return { ...split, day, previewed: previewing ? day : null, togglePreview: () => setPreviewing((on) => !on) };
}
type CardActions = ReturnType<typeof useCardActions>;

/** A key press on a button is a click too, one with no `detail`. */
function act(run: (byPointer: boolean) => void): React.MouseEventHandler {
  return (e) => {
    e.stopPropagation();
    run(e.detail > 0);
  };
}

export function CompareButton({ item, active, onToggle, text = false }: {
  item: MosaicItem; active: boolean; onToggle: (itemId: string) => void; text?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={active ? `Remove ${item.title} from compare` : `Add ${item.title} to compare`}
      title={active ? 'Remove from compare' : 'Compare'}
      onClick={act(() => onToggle(item.id))}
      className={`tap inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-full border text-[12px] font-semibold cursor-pointer ${text ? 'px-2.5' : 'pointer-coarse:m-1'} ${
        active ? 'border-sky-300 bg-sky-300 text-night' : 'border-line bg-chip text-ink hover:border-line-strong hover:bg-[rgb(9_14_19/0.88)]'
      }`}
    >
      <ArrowLeftRight className={text ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      {text && (active ? 'Comparing' : 'Compare')}
    </button>
  );
}

/** What a tap does: the words, the icon and the handler for one action. */
function describe(id: CardActionId, h: CardActionHandlers, { day, previewed, togglePreview }: CardActions) {
  const { title } = h.item;
  const ask = (target: ComposerTargetId) => (byPointer: boolean) => {
    h.onAsk?.();
    stageCard(h.item, target, byPointer);
  };
  switch (id) {
    case 'add_to_trip': {
      const text = h.isPinned ? 'In trip' : 'Add to trip';
      return { Icon: Pin, text, name: `${text}: ${title}`, run: () => h.onQuickPin(h.item) };
    }
    case 'ask_group':
      return { Icon: Users, text: 'Ask group', name: `Ask group about ${title}`, run: ask('#trip-general') };
    case 'ask_oasis':
      return { Icon: MessageCircle, text: 'Ask Oasis', name: `Ask Oasis about ${title}`, run: ask('grid:@oasis') };
    case 'best_date': {
      const text = `${day!.label}: $${day!.saving.toLocaleString()} less`;
      return { Icon: CalendarDays, text, name: `${text}, show this price for ${title}`, pressed: Boolean(previewed), run: togglePreview };
    }
    default:
      return { Icon: X, text: 'Not for me', name: `Dismiss ${title}`, run: () => h.onEliminate(h.item.id) };
  }
}

const LABEL_BTN = 'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold cursor-pointer';
/** Coral only while nothing else on screen is: one main action per view. */
const MAIN_ACTION = '[body:not(:has(.btn-primary))_&]:border-transparent! [body:not(:has(.btn-primary))_&]:bg-coral! [body:not(:has(.btn-primary))_&]:text-night!';

/** The actions with words on, best first. */
export function CardActionRow({ handlers: h, actions, main }: { handlers: CardActionHandlers; actions: CardActions; main: boolean }) {
  if (actions.labelled.length === 0) return null;
  return (
    <div data-testid="card-action-row" className="flex shrink-0 flex-wrap gap-1.5 pointer-coarse:gap-y-3">
      {actions.labelled.map((id, i) => {
        if (id === 'compare') return <CompareButton key={id} item={h.item} active={h.isInCompareTray} onToggle={h.onToggleCompare} text />;
        const { Icon, text, name, pressed, run } = describe(id, h, actions);
        const inTrip = id === 'add_to_trip' && h.isPinned;
        const tone = inTrip ? 'tap bg-emerald-300 text-night' : pressed ? 'tap border border-transparent bg-on text-on-ink' : 'btn-glass';
        return (
          <button
            key={id} type="button" aria-label={name} aria-pressed={pressed} title={name} onClick={act(run)}
            className={`${LABEL_BTN} ${tone} ${main && i === 0 && !inTrip ? MAIN_ACTION : ''}`}
          >
            <Icon className="h-3 w-3" /> {text}
          </button>
        );
      })}
    </div>
  );
}

/** The rest, as round buttons that sit on the photo. */
export function CardActionIcons({ handlers: h, actions, compareText = false }: {
  handlers: CardActionHandlers; actions: CardActions; compareText?: boolean;
}) {
  return actions.icons.map((id) => {
    if (id === 'shortlist') return <ShortlistButton key={id} item={h.item} active={h.isShortlisted} />;
    if (id === 'compare') return <CompareButton key={id} item={h.item} active={h.isInCompareTray} onToggle={h.onToggleCompare} text={compareText} />;
    const { Icon, text, name, pressed, run } = describe(id, h, actions);
    return (
      <button key={id} type="button" aria-label={name} aria-pressed={pressed} title={text} onClick={act(run)} className={PHOTO_BTN}>
        <Icon className="h-3.5 w-3.5" />
      </button>
    );
  });
}
