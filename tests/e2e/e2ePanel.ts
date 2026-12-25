import type { Page } from '@playwright/test';

/** Opens a tab of the side panel, whether or not the panel is already open. */
export async function openPanelTab(page: Page, tabTestId: string): Promise<void> {
  if (!(await page.getByTestId('side-panel').isVisible())) await page.getByTestId('hud-trip-btn').click();
  await page.getByTestId(tabTestId).click();
}

export const openTools = (page: Page): Promise<void> => openPanelTab(page, 'open-tools-btn');

/** Returns once the board's view has stood still for 300 ms. */
export async function worldAtRest(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as { __rest?: { at: string; since: number } };
    const at = document.querySelector<HTMLElement>('[data-testid="spatial-world"]')!.style.transform;
    if (w.__rest?.at !== at) w.__rest = { at, since: performance.now() };
    return performance.now() - w.__rest.since > 300;
  });
}
