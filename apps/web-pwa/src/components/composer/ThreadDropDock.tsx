import React from 'react';
import { Hash, Lock, MessageSquare } from 'lucide-react';
import type { ComposerTargetId } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { useGestureStore } from '../../state/useGestureStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { formatThreadDisplayLabel } from '../canvas/useCardHoldGesture';

interface ThreadDropPill {
  targetId: ComposerTargetId;
  label: string;
  isDm: boolean;
  isCurrent?: boolean;
}

/**
 * Fans open along the bottom edge above `OmniComposer` when a user performs
 * Hold + Drag Down (`dy >= 48px`, `vy < 0.55 px/ms`) on any mosaic card,
 * allowing targeted drops into public room channels (`publicRoomDoc`) or
 * isolated 1:1 DMs (`pairwiseDmDocs`).
 */
export const ThreadDropDock = React.memo(function ThreadDropDock() {
  const threadDock = useGestureStore((s) => s.threadDock);
  const activeComposerTarget = useGovernanceUiStore((s) => s.activeComposerTarget);
  const activeTripTitle = useTripRegistryStore((s) => s.getActiveRuntime().title);

  if (!threadDock.open && !threadDock.pulsedTarget) return null;

  const currentTarget: ComposerTargetId =
    activeComposerTarget === 'grid:@oasis' ? '#trip-general' : activeComposerTarget;

  const baseTargets: Array<{ targetId: ComposerTargetId; label: string; isDm: boolean }> = [
    { targetId: '#trip-general', label: '#trip-general', isDm: false },
    { targetId: '#flights-and-stays', label: '#flights-and-stays', isDm: false },
    { targetId: '#dawn-hike-crew', label: '#dawn-hike-crew', isDm: false },
    { targetId: '#spa-brunch-crew', label: '#spa-brunch-crew', isDm: false },
    { targetId: 'dm:@oasis', label: '1:1 DM @oasis', isDm: true },
    { targetId: 'dm:user-maya', label: '1:1 DM Maya', isDm: true },
    { targetId: 'dm:user-alex', label: '1:1 DM Alex', isDm: true },
    { targetId: 'dm:user-elena', label: '1:1 DM Elena', isDm: true },
  ];

  const pills: ThreadDropPill[] = baseTargets.map((entry) => ({
    ...entry,
    isCurrent: entry.targetId === currentTarget,
    label: entry.targetId === currentTarget ? `Current: ${entry.label}` : entry.label,
  }));

  if (!pills.some((p) => p.targetId === currentTarget)) {
    pills.unshift({
      targetId: currentTarget,
      label: `Current: ${formatThreadDisplayLabel(currentTarget)}`,
      isDm: currentTarget.startsWith('dm:'),
      isCurrent: true,
    });
  }

  return (
    <aside
      aria-label="Thread Drop Dock"
      data-testid="thread-drop-dock"
      data-scroll-isolated="true"
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-45 w-[min(96vw,900px)] rounded-2xl bg-[#12141C]/92 backdrop-blur-2xl border border-amber-400/35 px-3.5 py-2.5 shadow-[0_24px_64px_rgba(0,0,0,0.82)] transition-all duration-150"
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-[10.5px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
          <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
          {threadDock.draggingItem
            ? `Drop "${threadDock.draggingItem.title}" into a ${activeTripTitle} thread`
            : `Dropped into ${formatThreadDisplayLabel(threadDock.pulsedTarget ?? '#trip-general')}`}
        </span>
        <span className="text-[10px] text-zinc-400">
          Public channels -&gt; publicRoomDoc · 1:1 DMs -&gt; pairwiseDmDocs
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {pills.map((pill) => {
          const isHovered = threadDock.hoveredTarget === pill.targetId;
          const isPulsed = threadDock.pulsedTarget === pill.targetId;
          return (
            <div
              key={pill.targetId}
              data-thread-drop-target={pill.targetId}
              data-hovered={isHovered ? 'true' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-all duration-150 select-none ${
                isHovered
                  ? 'bg-amber-400/25 border-amber-400 text-amber-100 ring-2 ring-amber-400/55 scale-105 shadow-[0_0_24px_rgba(245,158,11,0.4)]'
                  : isPulsed
                    ? 'bg-emerald-400/25 border-emerald-400 text-emerald-100 ring-2 ring-emerald-400/45'
                    : pill.isCurrent
                      ? 'bg-white/12 border-amber-400/40 text-white'
                      : 'bg-black/45 border-white/15 text-zinc-300'
              }`}
            >
              {pill.isDm ? (
                <Lock className="h-3 w-3 text-amber-300 shrink-0" />
              ) : (
                <Hash className="h-3 w-3 text-sky-300 shrink-0" />
              )}
              <span>{pill.label}</span>
            </div>
          );
        })}
      </div>
    </aside>
  );
});
