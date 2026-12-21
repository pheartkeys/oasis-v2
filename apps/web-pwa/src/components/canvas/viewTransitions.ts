import { prefersReducedMotion } from './flipAnimator';

/**
 * AbortError-safe wrapper around `document.startViewTransition` with clean
 * synchronous fallback under reduced-motion or unsupported environments.
 */
export function runViewTransition(updateFn: () => void): { usedNativeViewTransition: boolean } {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    updateFn();
    return { usedNativeViewTransition: false };
  }

  const startFn = (
    document as unknown as {
      startViewTransition?: (cb: () => void | Promise<void>) => {
        ready?: Promise<unknown>;
        finished?: Promise<unknown>;
        updateCallbackDone?: Promise<unknown>;
      };
    }
  ).startViewTransition;

  if (typeof startFn === 'function') {
    try {
      const vt = startFn.call(document, () => {
        updateFn();
      });
      vt?.ready?.catch(() => {});
      vt?.finished?.catch(() => {});
      vt?.updateCallbackDone?.catch(() => {});
      return { usedNativeViewTransition: true };
    } catch {
      updateFn();
      return { usedNativeViewTransition: false };
    }
  }

  updateFn();
  return { usedNativeViewTransition: false };
}
