export interface FlipRectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

const activeAnimations = new Set<Animation>();

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Cancels all in-flight GPU FLIP & entrance animations immediately on pointer/wheel gesture.
 */
export function cancelActiveFlipAnimations(): number {
  let cancelled = 0;
  for (const anim of activeAnimations) {
    try {
      anim.cancel();
      cancelled += 1;
    } catch {
      // Already finished
    }
  }
  activeAnimations.clear();
  return cancelled;
}

export function getActiveFlipAnimationCount(): number {
  return activeAnimations.size;
}

export function captureCardRects(containerEl: HTMLElement | null): Map<string, FlipRectSnapshot> {
  const map = new Map<string, FlipRectSnapshot>();
  if (!containerEl) return map;
  const nodes = containerEl.querySelectorAll<HTMLElement>('[data-item-id]');
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const id = el.dataset.itemId;
    if (!id) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    map.set(id, { left: r.left, top: r.top, width: r.width, height: r.height });
  }
  return map;
}

/**
 * GPU-composited FLIP reflow animator (`280ms`, `cubic-bezier(0.22, 1, 0.36, 1)`)
 * honoring `prefers-reduced-motion` and mid-flight gesture cancellation.
 */
export function animateFlipReflow(
  containerEl: HTMLElement | null,
  previousRects: Map<string, FlipRectSnapshot>,
  options?: { durationMs?: number; maxAnimatedCards?: number },
): number {
  if (!containerEl || previousRects.size === 0 || prefersReducedMotion()) return 0;

  const duration = options?.durationMs ?? 280;
  const cap = options?.maxAnimatedCards ?? 48;
  const nodes = containerEl.querySelectorAll<HTMLElement>('[data-item-id]');
  let animated = 0;

  for (let i = 0; i < nodes.length && animated < cap; i++) {
    const el = nodes[i];
    const id = el.dataset.itemId;
    if (!id || typeof el.animate !== 'function') continue;
    const prev = previousRects.get(id);
    if (!prev) continue;

    const next = el.getBoundingClientRect();
    if (next.width <= 0 || next.height <= 0) continue;

    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    const sx = prev.width / next.width;
    const sy = prev.height / next.height;

    if (
      Math.abs(dx) < 1.5 &&
      Math.abs(dy) < 1.5 &&
      Math.abs(1 - sx) < 0.015 &&
      Math.abs(1 - sy) < 0.015
    ) {
      continue;
    }

    const anim = el.animate(
      [
        {
          transformOrigin: 'top left',
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
        },
        {
          transformOrigin: 'top left',
          transform: 'translate3d(0px, 0px, 0) scale(1, 1)',
        },
      ],
      { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' },
    );

    activeAnimations.add(anim);
    anim.onfinish = () => activeAnimations.delete(anim);
    anim.oncancel = () => activeAnimations.delete(anim);
    animated += 1;
  }

  return animated;
}

/**
 * 12ms staggered GPU wave-in entrance capped at <= 180ms total stagger wave.
 */
export function animateStaggeredEntrance(containerEl: HTMLElement | null): number {
  if (!containerEl || prefersReducedMotion()) return 0;
  const nodes = containerEl.querySelectorAll<HTMLElement>('[data-item-id]');
  let animated = 0;

  for (let i = 0; i < nodes.length && animated < 32; i++) {
    const el = nodes[i];
    if (typeof el.animate !== 'function') continue;
    const delay = Math.min(animated * 12, 180);
    const anim = el.animate(
      [
        { opacity: 0.01, transform: 'translate3d(0, 10px, 0) scale(0.97)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      {
        duration: 240,
        delay,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      },
    );
    activeAnimations.add(anim);
    anim.onfinish = () => activeAnimations.delete(anim);
    anim.oncancel = () => activeAnimations.delete(anim);
    animated += 1;
  }

  return animated;
}
