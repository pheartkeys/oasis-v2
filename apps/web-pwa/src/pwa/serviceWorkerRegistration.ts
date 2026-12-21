export interface ServiceWorkerGuardContext {
  protocol: string;
  hostname: string;
  hasOasisDesktop: boolean;
  hasServiceWorkerApi: boolean;
}

/**
 * Strict Service Worker Protocol Guard:
 * Registers `./sw.js` ONLY when:
 *  - NOT running inside Electron (`!window.oasisDesktop`)
 *  - AND protocol is `https:` OR (`http:` on `localhost` / `127.0.0.1`)
 * so Electron's `file://` renderer never throws a Service Worker `SecurityError`.
 */
export function shouldRegisterServiceWorker(ctx: ServiceWorkerGuardContext): boolean {
  if (!ctx.hasServiceWorkerApi || ctx.hasOasisDesktop) {
    return false;
  }
  if (ctx.protocol === 'https:') {
    return true;
  }
  if (ctx.protocol === 'http:' && (ctx.hostname === 'localhost' || ctx.hostname === '127.0.0.1')) {
    return true;
  }
  return false;
}

export async function registerOasisServiceWorker(): Promise<{ registered: boolean; reason?: string }> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { registered: false, reason: 'non-browser' };
  }

  const hasOasisDesktop = Boolean(
    (window as unknown as { oasisDesktop?: { isDesktop?: boolean } }).oasisDesktop,
  );
  const allowed = shouldRegisterServiceWorker({
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    hasOasisDesktop,
    hasServiceWorkerApi: 'serviceWorker' in navigator,
  });

  if (!allowed) {
    return {
      registered: false,
      reason: hasOasisDesktop ? 'electron-desktop' : `unsupported-protocol:${window.location.protocol}`,
    };
  }

  try {
    const swUrl = new URL('./sw.js', window.location.href);
    await navigator.serviceWorker.register(swUrl.href);
    return { registered: true };
  } catch {
    return { registered: false, reason: 'registration-failed' };
  }
}
