import React from 'react';
import { Trash2 } from 'lucide-react';
import type { MosaicItem } from '@oasis/shared';
import { DecodedGlassImage } from '../cards/DecodedGlassImage';

interface PhotoRowProps {
  /** Missing when the card isn't loaded any more; the row then shows plain glass. */
  item?: MosaicItem;
  title: string;
  detail: string;
  price: number;
  onRemove: () => void;
  removeLabel: string;
  testId?: string;
  children?: React.ReactNode;
}

/** A saved card in the side panel: its photo, with the facts and buttons on top. */
export function PhotoRow({ item, title, detail, price, onRemove, removeLabel, testId, children }: PhotoRowProps) {
  return (
    <li data-testid={testId} className="relative isolate flex min-h-32 flex-col justify-end overflow-hidden rounded-2xl border border-line bg-surface">
      {item && <DecodedGlassImage src={item.imageUrl} alt="" fallbackGradient={item.fallbackGradient} widthPx={360} className="-z-10" />}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-chip text-ink hover:border-line-strong cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
      <div className="space-y-2 bg-linear-to-t from-black/80 via-black/60 via-70% to-transparent px-3 pb-2.5 pt-10">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold">{title}</div>
            <div className="truncate text-[12px] text-ink-soft">{detail}</div>
          </div>
          <span className="font-mono-tabular shrink-0 text-[14px] font-semibold">${price.toLocaleString()}</span>
        </div>
        {children}
      </div>
    </li>
  );
}
