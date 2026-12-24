import React from 'react';
import { Crosshair, Pin, Star, X } from 'lucide-react';
import { VERTICAL_LABELS, type EmbeddedCardTokenPayload } from '@oasis/shared';
import {
  dropTokenToTripDock,
  OASIS_TOKEN_MIME,
  pullTokenToSpatialGrid,
} from './cardChatBridge';

export interface ChatCardTokenProps {
  token: EmbeddedCardTokenPayload;
  onUnstage?: (itemId: string) => void;
  compact?: boolean;
}

export const ChatCardToken = React.memo(function ChatCardToken({
  token,
  onUnstage,
  compact = false,
}: ChatCardTokenProps) {
  const ringLabel =
    token.ring === 1 ? 'R1 Abound' : token.ring === 2 ? 'R2 Bonvoy' : 'R3 Market';

  return (
    <div
      draggable
      data-testid={`chat-card-token-${token.itemId}`}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'copyMove';
        e.dataTransfer.setData(OASIS_TOKEN_MIME, JSON.stringify(token));
        e.dataTransfer.setData('text/plain', token.itemId);
      }}
      className={`oasis-glass-subtle inline-flex items-center gap-2 rounded-xl border border-line-strong hover:border-ink/50 transition select-none cursor-grab active:cursor-grabbing ${
        compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[13px]'
      }`}
    >
      <span className="rounded-md bg-ink/[0.07] border border-line-strong px-1.5 py-0.5 text-[11px] font-semibold text-ink shrink-0">
        {VERTICAL_LABELS[token.vertical]} · {ringLabel}
      </span>

      <div className="min-w-0 max-w-[180px]">
        <div className="truncate font-semibold text-ink">{token.title}</div>
        {!compact && <div className="truncate text-[11px] text-muted">{token.location}</div>}
      </div>

      <div className="flex items-center gap-1.5 font-mono-tabular text-[12px] shrink-0">
        <span className="font-bold text-emerald-800">${token.effectiveCost.toLocaleString()}</span>
        <span className="inline-flex items-center gap-0.5 text-ink text-[12px]">
          <Star className="h-2.5 w-2.5 fill-star" />
          {token.rating.toFixed(2)}
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            pullTokenToSpatialGrid(token.itemId);
          }}
          title="Spotlight on Spatial Grid"
          className="inline-flex items-center gap-0.5 rounded-lg bg-ink/[0.06] hover:bg-ink/10 px-1.5 py-0.5 text-[11px] font-semibold text-ink cursor-pointer"
        >
          <Crosshair className="h-2.5 w-2.5 text-ink-soft" />
          Grid
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            dropTokenToTripDock(token.itemId);
          }}
          title="Pin to active TripDock branch"
          className="inline-flex items-center gap-0.5 rounded-lg bg-ink/[0.07] hover:bg-ink/[0.14] border border-line-strong px-1.5 py-0.5 text-[11px] font-semibold text-ink cursor-pointer"
        >
          <Pin className="h-2.5 w-2.5" />
          + Pin
        </button>
        {onUnstage && (
          <button
            type="button"
            aria-label={`Remove staged ${token.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onUnstage(token.itemId);
            }}
            className="rounded-full bg-ink/[0.06] hover:bg-ink/10 p-0.5 text-ink-soft cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
});
