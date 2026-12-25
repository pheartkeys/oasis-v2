import React from 'react';
import { Heart } from 'lucide-react';
import { VERTICAL_LABELS, type MosaicItem, type Vertical } from '@oasis/shared';
import { useGestureStore } from '../../state/useGestureStore';

/** Each kind of trip has one colour. It only tints the small label and the glow at the card's edge. */
const VERTICAL_TINT: Record<Vertical, [tint: string, edge: string]> = {
  resort: ['#0b4a54', '#6fdbe0'],
  hotel: ['#3b2b72', '#c3b1ff'],
  cruise: ['#134080', '#93c3ff'],
  private_jet: ['#36465b', '#c5d3e3'],
  airbnb_cabin: ['#1b4d32', '#93e0ac'],
  experience: ['#78351a', '#ffbd96'],
};

export function cardTint(vertical: Vertical): React.CSSProperties {
  const [tint, edge] = VERTICAL_TINT[vertical];
  return { '--tint': tint, '--tint-edge': edge } as React.CSSProperties;
}

/** How far the shade behind a card's words reaches over its photo: further on a bigger photo, so its edge never shows. */
export const fadePx = (px: number) => ({ '--fade': `${Math.max(72, Math.round(px))}px` }) as React.CSSProperties;

const PILL = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-semibold';

/** One line of labels. One that has no room moves to the next line, out of sight, so none is ever cut in half. */
export const LABEL_ROW = 'flex h-[21px] min-w-0 flex-wrap gap-1 overflow-hidden before:-mr-1 before:h-[21px] before:w-0';

/** How wide a bold price is at a text size of 1px, by its widest font: small San Francisco. All digits have one width. */
export const priceWidth = (price: string) => [...price].reduce((px, c) => px + (/[.,\s]/.test(c) ? 0.36 : 0.685), 0);
/** The biggest text size, up to `max`, that shows a price whole in this room. 0 when that is under 10px: then the opened card has it. */
export const priceSize = (price: string, roomPx: number, max: number) => {
  const px = Math.min(max, Math.floor(roomPx / priceWidth(price)));
  return px >= 10 ? px : 0;
};

/** What kind of option this is, in that kind's own colour. */
export function VerticalPill({ vertical }: { vertical: Vertical }) {
  return (
    <span className={`${PILL} border-(--tint-edge) bg-(--tint) text-(--tint-edge)`} style={cardTint(vertical)}>
      {VERTICAL_LABELS[vertical]}
    </span>
  );
}

/** Only member inventory gets a badge; "open market" is the norm, so it needs none. */
export function MemberPill({ item }: { item: MosaicItem }) {
  if (item.ring === 3) return null;
  return (
    <span className={`${PILL} border-transparent bg-on text-on-ink`}>
      {item.ring === 1 ? 'Abound villa' : 'Bonvoy'}
    </span>
  );
}

export function StatusPill({ children, tone, testId }: { children: React.ReactNode; tone: string; testId?: string }) {
  return <span data-testid={testId} className={`${PILL} border-transparent ${tone}`}>{children}</span>;
}

/** Icon buttons that sit straight on a photo. */
export const PHOTO_BTN = 'tap flex h-7 w-7 pointer-coarse:m-1 items-center justify-center rounded-full border border-line bg-chip text-ink hover:border-line-strong hover:bg-[rgb(9_14_19/0.88)] cursor-pointer';

export function ShortlistButton({ item, active }: { item: MosaicItem; active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={active ? `Remove ${item.title} from shortlist` : `Add ${item.title} to shortlist`}
      title={active ? 'Remove from shortlist' : 'Shortlist'}
      onClick={(e) => {
        e.stopPropagation();
        const { addToShortlist, removeFromShortlist } = useGestureStore.getState();
        if (active) removeFromShortlist(item.id);
        else addToShortlist(item);
      }}
      className={PHOTO_BTN}
    >
      <Heart className={`h-3.5 w-3.5 ${active ? 'fill-coral text-ink-soft' : ''}`} />
    </button>
  );
}
