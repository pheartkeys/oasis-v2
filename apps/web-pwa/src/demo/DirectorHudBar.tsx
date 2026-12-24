import React, { useEffect } from 'react';
import { EyeOff, Film, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useLayer6Store } from '../state/useLayer6Store';
import { DIRECTOR_ACTS, DIRECTOR_DURATION_MS, directorChoreographer } from './directorChoreographer';

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export const DirectorHudBar = React.memo(function DirectorHudBar() {
  const active = useLayer6Store((s) => s.director.active);
  const playing = useLayer6Store((s) => s.director.playing);
  const elapsedMs = useLayer6Store((s) => s.director.elapsedMs);
  const currentAct = useLayer6Store((s) => s.director.currentAct);
  const actTitle = useLayer6Store((s) => s.director.actTitle);
  const caption = useLayer6Store((s) => s.director.caption);
  const cleanCaptureChrome = useLayer6Store((s) => s.director.cleanCaptureChrome);
  const pausedByHuman = useLayer6Store((s) => s.director.pausedByHuman);

  useEffect(() => {
    if (!active || !playing || typeof window === 'undefined') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest('[data-director-hud="true"]')) {
        return;
      }
      directorChoreographer.notifyHumanInteraction('human_canvas_pointerdown');
    };
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [active, playing]);

  if (!active || cleanCaptureChrome) return null;

  return (
    <section
      aria-label="120-Second Narrative Showcase Director Teleprompter"
      data-testid="director-hud-bar"
      data-director-hud="true"
      data-scroll-isolated="true"
      className="fixed bottom-28 left-1/2 -translate-x-1/2 z-45 w-[min(95vw,790px)] rounded-2xl bg-surface backdrop-blur-2xl border border-line-strong px-3.5 py-2.5 shadow-panel text-[13px] text-ink space-y-2"
    >
      {/* Top Row: Act Title, Teleprompter Caption, and Playback Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-ink/[0.07] border border-line-strong px-2 py-0.5 text-[11px] font-bold text-ink shrink-0">
              <Film className="h-3 w-3 text-ink-soft" /> DIRECTOR 120s
            </span>
            <span className="font-semibold text-[14px] text-ink truncate">{actTitle}</span>
            {pausedByHuman && (
              <span
                data-testid="director-human-paused-badge"
                className="rounded-full bg-sky-100 border border-sky-300 px-2 py-0.5 text-[11px] font-semibold text-sky-800 shrink-0"
              >
                Human Override Paused
              </span>
            )}
          </div>
          <p className="text-[12px] text-ink-soft truncate mt-0.5">{caption}</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="director-clock"
            className="rounded-lg bg-surface border border-line px-2 py-1 font-mono-tabular text-[12px] font-semibold text-ink"
          >
            {formatClock(elapsedMs)} / 2:00
          </span>

          <button
            type="button"
            data-testid="director-play-pause-btn"
            aria-label={playing ? 'Pause Showcase' : 'Play Showcase'}
            onClick={() => (playing ? directorChoreographer.pause(false) : directorChoreographer.resume())}
            className="btn-primary inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[12px] cursor-pointer"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            data-testid="director-reset-btn"
            aria-label="Restart Showcase"
            onClick={() => directorChoreographer.start()}
            className="rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line p-1.5 text-ink hover:text-ink cursor-pointer"
            title="Restart 120s Showcase"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            data-testid="director-clean-chrome-btn"
            onClick={() => directorChoreographer.toggleCleanCaptureChrome()}
            className="inline-flex items-center gap-1 rounded-xl bg-ink/[0.06] hover:bg-ink/10 border border-line px-2 py-1 text-[12px] font-medium text-ink hover:text-ink cursor-pointer"
            title="Hide capture chrome (Cmd+Shift+H)"
          >
            <EyeOff className="h-3 w-3 text-ink" />
            <span className="hidden sm:inline">Clean Chrome (⌘⇧H)</span>
          </button>

          <button
            type="button"
            data-testid="director-exit-btn"
            aria-label="Exit Director Mode"
            onClick={() => directorChoreographer.stop()}
            className="rounded-xl bg-ink/[0.06] hover:bg-rose-100 border border-line p-1.5 text-ink-soft hover:text-rose-800 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Row: 6 Act Jump Pills (A1-A6) + Range Scrubber (0..120000) */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1 shrink-0">
          {DIRECTOR_ACTS.map((actSpec) => {
            const isCurrent = currentAct === actSpec.act;
            return (
              <button
                key={actSpec.act}
                type="button"
                data-testid={`director-act-pill-${actSpec.act}`}
                title={actSpec.title}
                onClick={() => directorChoreographer.jumpToAct(actSpec.act)}
                className={`rounded-full px-2 py-0.5 font-mono-tabular text-[11px] font-bold border transition cursor-pointer ${
                  isCurrent
                    ? 'bg-on text-on-ink border-transparent shadow-glow'
                    : 'bg-surface text-ink-soft border-line hover:border-line-strong hover:text-ink'
                }`}
              >
                A{actSpec.act}
              </button>
            );
          })}
        </div>

        <input
          type="range"
          aria-label="Director timeline scrubber milliseconds"
          data-testid="director-scrubber"
          min={0}
          max={DIRECTOR_DURATION_MS}
          step={250}
          value={elapsedMs}
          onChange={(e) => directorChoreographer.seekToMs(Number(e.target.value))}
          className="flex-1 accent-coral cursor-pointer"
        />
      </div>
    </section>
  );
});
