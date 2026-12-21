import React, { useEffect } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { EliminationReason } from '@oasis/shared';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const REASON_CHIPS: ReadonlyArray<{ id: EliminationReason; label: string }> = [
  { id: 'just_this_one', label: 'Just this one' },
  { id: 'too_pricey', label: 'Too pricey' },
  { id: 'too_far', label: 'Too far' },
  { id: 'wrong_vibe', label: 'Too crowded / wrong vibe' },
];

export const EliminationToast = React.memo(function EliminationToast() {
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const toast = useLayer4Store((s) => s.contexts[activeTripId]?.activeEliminationToast ?? null);
  const updateEliminationReason = useLayer4Store((s) => s.updateEliminationReason);
  const undoLastElimination = useLayer4Store((s) => s.undoLastElimination);
  const dismissEliminationToast = useLayer4Store((s) => s.dismissEliminationToast);

  useEffect(() => {
    if (!toast) return;
    const ms = Math.max(400, toast.expiresAt - Date.now());
    const timer = window.setTimeout(() => dismissEliminationToast(activeTripId), ms);
    return () => window.clearTimeout(timer);
  }, [activeTripId, dismissEliminationToast, toast]);

  if (!toast) return null;
  const { record } = toast;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="elimination-toast"
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-full max-w-[640px] px-3"
    >
      <div className="rounded-2xl bg-[#12141C]/90 backdrop-blur-2xl border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.7)] px-4 py-3 space-y-2.5 text-[12px]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2">
            <span className="font-semibold text-white truncate">Removed {record.title}</span>
            {record.decision.clusterTriggered && (
              <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200 whitespace-nowrap">
                3-Cluster Learned
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => undoLastElimination()}
              className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold text-[#090A0F] hover:brightness-105 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Undo (Cmd+Z)
            </button>
            <button
              type="button"
              aria-label="Dismiss toast"
              onClick={() => dismissEliminationToast(activeTripId)}
              className="rounded-full bg-white/10 p-1 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] text-zinc-400 mr-1">Scope learning:</span>
          {REASON_CHIPS.map((chip) => {
            const active = record.reason === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => updateEliminationReason(record.id, chip.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition cursor-pointer ${
                  active
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-semibold'
                    : 'bg-white/[0.06] border-white/12 text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
