/**
 * Typed Service Worker cache strategy specification mirroring `public/sw.js`
 * for offline-first PWA app shell, vector map assets, and offline pass data.
 */
export const OASIS_SW_CACHES = {
  shell: 'oasis-v2-shell-v1',
  passes: 'oasis-v2-passes-v1',
} as const;

export const OASIS_CORE_PRECACHE_ASSETS: readonly string[] = [
  './',
  './index.html',
  './manifest.webmanifest',
];

export function resolveSwCacheBucket(pathname: string): string {
  const lower = pathname.toLowerCase();
  if (lower.includes('pass') || lower.includes('map') || lower.includes('tile')) {
    return OASIS_SW_CACHES.passes;
  }
  return OASIS_SW_CACHES.shell;
}

export function resolveVadWorkletUrl(baseHref?: string): URL {
  const base =
    baseHref ??
    (typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : 'http://localhost:5173/');
  return new URL('./vadWorklet.js', base);
}
