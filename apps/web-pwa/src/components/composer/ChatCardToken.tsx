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
      className={`oasis-glass-subtle inline-flex items-center gap-2 rounded-xl border border-white/15 hover:border-amber-400/50 transition select-none cursor-grab active:cursor-grabbing ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-[11.5px]'
      }`}
    >
      <span className="rounded-md bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 shrink-0">
        {VERTICAL_LABELS[token.vertical]} · {ringLabel}
      </span>

      <div className="min-w-0 max-w-[180px]">
        <div className="truncate font-semibold text-white">{token.title}</div>
        {!compact && <div className="truncate text-[10px] text-zinc-400">{token.location}</div>}
      </div>

      <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] shrink-0">
        <span className="font-bold text-emerald-300">${token.effectiveCost.toLocaleString()}</span>
        <span className="inline-flex items-center gap-0.5 text-amber-300 text-[10.5px]">
          <Star className="h-2.5 w-2.5 fill-amber-300" />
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
          className="inline-flex items-center gap-0.5 rounded-lg bg-white/10 hover:bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-100 cursor-pointer"
        >
          <Crosshair className="h-2.5 w-2.5 text-amber-400" />
          Grid
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            dropTokenToTripDock(token.itemId);
          }}
          title="Pin to active TripDock branch"
          className="inline-flex items-center gap-0.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/35 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 cursor-pointer"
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
            className="rounded-full bg-white/10 hover:bg-white/20 p-0.5 text-zinc-300 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
});
