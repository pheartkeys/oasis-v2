import { expect, test } from '@playwright/test';
import { fakeInfo, installFakeSubscriptions } from './e2eFakeSubscriptions';

const calls = () => (window as unknown as { __fakeSubscriptionCalls: string[] }).__fakeSubscriptionCalls;

test('a typed question streams, sorts the cards and names the model, and Esc twice stops the next one', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await installFakeSubscriptions(page, [fakeInfo('gemini', 'ready', ['gemini-3.8-flash'])], {
    stream: {
      everyMs: 400,
      chunks: ['axis x rat', 'ing\naxis y price\n', 'Best rated is on the right, ', 'and cheaper is lower down.\n', 'done\n', '{"shortReply":"Sorted."}'],
    },
  });
  await page.goto('/');
  await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();
  const xAxis = page.getByTestId('x-axis-ruler-select');
  const yAxis = page.getByTestId('y-axis-ruler-select');
  await xAxis.selectOption('price');
  await yAxis.selectOption('rating');
  await page.getByTestId('composer-plus-btn').click();
  await page.getByTestId('composer-freefall-mode-select').selectOption('drive');
  await page.keyboard.press('Escape');

  const box = page.getByTestId('composer-input');
  const pill = page.getByTestId('reply-pill');
  await box.fill('which of these is the best deal for its rating?');
  await box.press('Enter');
  await expect(pill).toContainText('Asking gemini-3.8-flash');
  await expect(xAxis).toHaveValue('rating');
  await expect(pill).toHaveAttribute('data-status', 'answering');
  await expect(yAxis).toHaveValue('price');
  await expect(pill).toContainText('Best rated is on the right, and cheaper is lower down.');
  await expect(page.getByTestId('reply-source')).toHaveText('gemini-3.8-flash');
  await expect(pill).not.toContainText(/axis|done|shortReply/);

  await pill.getByRole('button', { name: 'Undo changes' }).click();
  await expect(xAxis).toHaveValue('price');
  await expect(yAxis).toHaveValue('rating');

  await box.fill('and which one is quietest?');
  await box.press('Enter');
  await expect(pill).toHaveAttribute('data-status', 'thinking');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(pill).toHaveText('Stopped');
  expect((await page.evaluate(calls)).at(-1)).toBe('cancel:one');
  // The model hasn't heard yet and goes on for two seconds. None of it may show or move anything.
  await expect(pill).toBeHidden();
  await page.waitForTimeout(500);
  await expect(pill).toBeHidden();
  await expect(xAxis).toHaveValue('price');
  expect(errors).toEqual([]);
});

for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
  test(`an answer keeps Stop in reach over an open card, whose own buttons stay free (${width}x${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await installFakeSubscriptions(page, [fakeInfo('gemini', 'ready', ['gemini-3.8-flash'])], {
      stream: { everyMs: 2500, chunks: ['The first one is close to the beach.\n', ...Array<string>(20).fill('It is quiet too.\n')] },
    });
    await page.goto('/');
    await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();
    await page.getByTestId('composer-input').fill('which of these is quietest?');
    await page.getByTestId('composer-input').press('Enter');
    const pill = page.getByTestId('reply-pill');
    await expect(pill).toHaveAttribute('data-status', 'answering');
    // The first point near the middle that is on a card, and not on one of its buttons or in the gap beside it.
    const [x, y] = await page.evaluate(() => {
      for (let d = 0; d < 150; d += 10) {
        const at = document.elementFromPoint(innerWidth / 2 + d, innerHeight / 2 - d / 4);
        if (at?.closest('[data-item-id]') && !at.closest('button')) return [innerWidth / 2 + d, innerHeight / 2 - d / 4];
      }
      return [0, 0];
    });
    await page.mouse.click(x, y);
    const card = page.getByTestId('lod3-workbench');
    await expect(card).toBeVisible();
    // A trial click fails when anything else is on top.
    await card.getByRole('button', { name: 'Add to trip' }).click({ trial: true });
    await card.getByRole('button', { name: 'Close workbench' }).click({ trial: true });
    await pill.getByRole('button', { name: 'Stop' }).click();
    await expect(pill).toHaveText('Stopped');
    await expect(card).toBeVisible();
  });
}
