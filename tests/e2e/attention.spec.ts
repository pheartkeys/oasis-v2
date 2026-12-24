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
  await expect(page.getByText('To #trip-general')).toBeVisible();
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
