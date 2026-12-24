import type { Page } from '@playwright/test';

/** Opens a tab of the side panel, whether or not the panel is already open. */
export async function openPanelTab(page: Page, tabTestId: string): Promise<void> {
  if (!(await page.getByTestId('side-panel').isVisible())) await page.getByTestId('hud-trip-btn').click();
  await page.getByTestId(tabTestId).click();
}

export const openTools = (page: Page): Promise<void> => openPanelTab(page, 'open-tools-btn');
