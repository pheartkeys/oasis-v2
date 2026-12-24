import { expect, test, type Locator, type Page } from '@playwright/test';

/** The card in the middle of the screen, and how far its centre is from the screen's. */
async function middleCard(page: Page): Promise<{ card: Locator; off: number }> {
  const { id, off } = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="spatial-world"] > [data-item-id]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.itemId!, off: Math.hypot(r.x + r.width / 2 - innerWidth / 2, r.y + r.height / 2 - innerHeight / 2) };
    });
    return cards.sort((a, b) => a.off - b.off)[0];
  });
  return { card: page.locator(`[data-testid="spatial-world"] > [data-item-id="${id}"]`), off };
}

test('the mosaic opens on the card that matters most, and "Reset camera" goes back to it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  const { card, off } = await middleCard(page);
  expect(off).toBeLessThan(3);
  await expect(card.getByRole('button', { name: 'Add to trip' })).toBeVisible();
  await expect(card.getByRole('button', { name: /^Ask group about/ })).toBeVisible();

  const id = await card.getAttribute('data-item-id');
  await page.mouse.move(700, 450);
  for (let i = 0; i < 5; i += 1) await page.mouse.wheel(90, 60);
  await expect.poll(async () => (await card.boundingBox())!.x).toBeLessThan(400);
  await page.getByRole('button', { name: 'Reset camera' }).click();
  await expect.poll(async () => (await middleCard(page)).off).toBeLessThan(3);
  expect(await (await middleCard(page)).card.getAttribute('data-item-id')).toBe(id);
});

test('one tap shows the cheaper day, and one tap hands the card to the group without sending it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  const { card } = await middleCard(page);
  const day = card.getByRole('button', { name: /less, show this price for/ });
  await expect(day).toHaveAttribute('aria-pressed', 'false');
  await day.click();
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByText(/^on [A-Z][a-z]{2} \d+$/)).toBeVisible();
  await day.click();
  await expect(card.getByText(/^on [A-Z][a-z]{2} \d+$/)).toBeHidden();

  await card.getByRole('button', { name: /^Ask group about/ }).click();
  await expect(page.getByTestId('composer-input')).toBeFocused();
  await expect(page.getByText('To #trip-general', { exact: true })).toBeVisible();
});

test('a view the person has moved stays theirs, even when the mosaic changed under their pointer first', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  // Change the mosaic with the pointer on a card, so following the lead has to wait. Then move away.
  await page.getByPlaceholder('Search a place, hotel or activity').click();
  await page.mouse.move(720, 400);
  await page.keyboard.type('cabin');
  await expect.poll(async () => (await middleCard(page)).off).toBeGreaterThan(20);
  for (let i = 0; i < 5; i += 1) await page.mouse.wheel(90, 60);
  await page.waitForTimeout(800);
  const world = page.getByTestId('spatial-world');
  const theirs = await world.getAttribute('style');
  await page.mouse.move(700, 20);
  await page.waitForTimeout(2200);
  expect(await world.getAttribute('style')).toBe(theirs);
});

/** Opens the + menu, reads how many messages the group has, and closes it again. */
async function groupMessages(page: Page): Promise<string> {
  await page.getByTestId('composer-plus-btn').click();
  const row = page.getByRole('button', { name: /^(Hide messages|Messages) \(/ });
  const text = await row.innerText();
  await page.keyboard.press('Escape');
  await expect(row).toBeHidden();
  return text;
}

test('Enter on "Ask group" never sends: not twice, not held down, and M goes to the message box', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  expect(await groupMessages(page)).toContain('(0)');
  const { card } = await middleCard(page);
  const ask = card.getByRole('button', { name: /^Ask group about/ });
  const box = page.getByTestId('composer-input');
  await ask.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await page.waitForTimeout(500);
  expect(await groupMessages(page)).toContain('(0)');
  await expect(page.locator('[data-testid^="chat-card-token-"]')).toHaveCount(1);
  await expect(page.getByText('To #trip-general', { exact: true })).toBeVisible();

  await ask.focus();
  await page.keyboard.press('Enter');
  await expect(ask).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Press M' })).toBeVisible();
  await page.keyboard.press('m');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('');
});

test('M does not leave an open dialog', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  await page.getByRole('button', { name: 'Sign in' }).first().click();
  await expect(page.locator('[aria-modal="true"]')).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('m');
  await expect(page.getByTestId('composer-input')).not.toBeFocused();
});

test('a private message being written keeps its words and its person when a card is asked about', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  await page.getByTestId('composer-plus-btn').click();
  await page.getByTestId('composer-target-select').selectOption({ label: 'Elena (Advisor)' });
  await page.keyboard.press('Escape');
  const box = page.getByTestId('composer-input');
  await box.fill('my limit is 420, do not tell the others');
  const { card } = await middleCard(page);
  await card.getByRole('button', { name: /^Ask group about/ }).click();
  await expect(page.getByText('To Elena (Advisor)', { exact: true })).toBeVisible();
  await expect(page.getByText('To #trip-general', { exact: true })).toHaveCount(0);
  await expect(box).toHaveValue('my limit is 420, do not tell the others');
  await expect(box).not.toBeFocused();
  await expect(page.locator('[data-testid^="chat-card-token-"]')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Elena' })).toBeVisible();
});

test('the view holds still under a hand that is down, and goes to the new top card once it lets go', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  const lead = await (await middleCard(page)).card.getAttribute('data-item-id');
  const world = page.getByTestId('spatial-world');
  await page.mouse.move(700, 20);
  await page.mouse.down();
  await page.waitForTimeout(400);
  const held = await world.getAttribute('style');
  await page.evaluate(() => (window as unknown as { __OASIS_MCP__: { callTool: (name: string, args: object) => Promise<unknown> } })
    .__OASIS_MCP__.callTool('mediate_group_split', { campA: 'Hikers', campB: 'Spa' }));
  await page.waitForTimeout(2200);
  expect(await world.getAttribute('style')).toBe(held);
  await page.mouse.up();
  await expect.poll(async () => (await middleCard(page)).card.getAttribute('data-item-id')).not.toBe(lead);
  await expect.poll(async () => (await middleCard(page)).off).toBeLessThan(3);
});

test('after a look at only the shortlist, the view is back on the top card', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  const { card } = await middleCard(page);
  const id = await card.getAttribute('data-item-id');
  await card.getByRole('button', { name: /to shortlist$/ }).click();
  const hearts = page.getByTestId('spatial-world').getByRole('button', { name: /to shortlist$/ });
  for (let i = 0; i < 3; i += 1) await hearts.nth(i * 4).evaluate((el: HTMLElement) => el.click());
  await page.getByTestId('hud-trip-btn').click();
  await page.getByTestId('panel-tab-shortlist').click();
  const only = page.getByTestId('shortlist-filter-toggle');
  await only.click();
  const cards = page.locator('[data-testid="spatial-world"] > [data-item-id]');
  await expect(cards).toHaveCount(4);
  await page.waitForTimeout(2000);
  await only.click();
  await expect.poll(() => cards.count()).toBeGreaterThan(10);
  await expect.poll(async () => (await middleCard(page)).off).toBeLessThan(3);
  expect(await (await middleCard(page)).card.getAttribute('data-item-id')).toBe(id);
});
