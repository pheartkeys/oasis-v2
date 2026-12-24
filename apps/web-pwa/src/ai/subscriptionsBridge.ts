import type { SubscriptionsBridge } from '@oasis/shared';

/** The Mac app's door to the person's own AI subscriptions. `null` in a browser, which can't start programs. */
export function getSubscriptionsBridge(): SubscriptionsBridge | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { oasisDesktop?: { subscriptions?: SubscriptionsBridge } }).oasisDesktop?.subscriptions ?? null;
}
