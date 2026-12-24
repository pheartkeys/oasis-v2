import { expect, test, type Page } from '@playwright/test';
import { fakeInfo, installFakeSubscriptions } from './e2eFakeSubscriptions';

/** The id of the card nearest the middle of the screen. */
const middleCard = (page: Page) => page.evaluate(() => {
  const off = (el: Element) => {
    const r = el.getBoundingClientRect();
    return Math.hypot(r.x + r.width / 2 - innerWidth / 2, r.y + r.height / 2 - innerHeight / 2);
  };
  const [card] = [...document.querySelectorAll<HTMLElement>('[data-testid="spatial-world"] > [data-item-id]')].sort((a, b) => off(a) - off(b));
  return card && off(card) < 3 ? card.dataset.itemId! : null;
});

/** The name of the card that wears a number, as its badge says it. */
const numbered = async (page: Page, n: number) => ((await page.getByTestId(`overlay-badge-${n}`).getAttribute('title')) ?? '').replace(/^#\d+: /, '');

/** Opens Oasis with the numbers showing, in "Do it for me", and a pretend model that gives this answer. */
async function start(page: Page, answer?: { everyMs: number; chunks: string[] }): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await installFakeSubscriptions(page, [fakeInfo('gemini', 'ready', ['gemini-3.8-flash'])], { stream: answer });
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  await page.getByTestId('composer-plus-btn').click();
  await page.getByTestId('composer-freefall-mode-select').selectOption('drive');
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Alt+n');
  await expect(page.getByTestId('overlay-badge-3')).toBeVisible();
  return errors;
}

async function ask(page: Page, words: string): Promise<void> {
  await page.getByTestId('composer-input').fill(words);
  await page.getByTestId('composer-input').press('Enter');
}

test('typing "open three" opens the card that shows a 3', async ({ page }) => {
  const errors = await start(page);
  const third = await numbered(page, 3);
  await ask(page, 'open three');
  await expect(page.getByTestId('lod3-workbench')).toHaveAttribute('aria-label', `${third}: details and booking`);
  expect(errors).toEqual([]);
});

test('"open #2" from a model opens the card that was number 2 when the question was asked', async ({ page }) => {
  const errors = await start(page, { everyMs: 3000, chunks: ['open #2\n', 'It is the quiet one.\n', 'done\n', '{"shortReply":"It is the quiet one."}'] });
  const second = await numbered(page, 2);
  await ask(page, 'which of these is the quietest?');
  await expect(page.getByTestId('reply-pill')).toHaveAttribute('data-status', 'thinking');
  // The group splits while the model thinks, so other cards matter now and the numbers change hands.
  await page.evaluate(() => (window as unknown as { __OASIS_MCP__: { callTool: (name: string, args: object) => Promise<unknown> } })
    .__OASIS_MCP__.callTool('mediate_group_split', { campA: 'Hikers', campB: 'Spa' }));
  await expect.poll(() => numbered(page, 2)).not.toBe(second);
  await expect(page.getByTestId('lod3-workbench')).toHaveAttribute('aria-label', `${second}: details and booking`);
  expect(errors).toEqual([]);
});

test('what a model says matters most moves to the middle with its reason, and Undo brings the old one back', async ({ page }) => {
  const reason = 'Only two rooms left for your dates';
  const errors = await start(page, {
    everyMs: 300,
    chunks: ['The fifth one needs you first.\n', 'done\n', `{"shortReply":"The fifth one needs you first.","mosaicPriorities":[{"ref":"#5","urgency":0.95,"reason":"${reason}"}]}`],
  });
  const fifth = await numbered(page, 5);
  const before = await middleCard(page);
  expect(before).toBeTruthy();
  await ask(page, 'what should we settle first?');
  const pill = page.getByTestId('reply-pill');
  await expect(pill).toContainText('The fifth one needs you first.');

  const card = (id: string | null) => page.locator(`[data-testid="spatial-world"] > [data-item-id="${id}"]`);
  await expect.poll(async () => { const id = await middleCard(page); return id !== null && id !== before; }).toBe(true);
  await expect(card(await middleCard(page))).toContainText(fifth);
  await expect(card(await middleCard(page))).toContainText(reason);

  await pill.getByRole('button', { name: 'Undo changes' }).click();
  await expect.poll(() => middleCard(page)).toBe(before);
  await expect(page.getByTestId('spatial-world')).not.toContainText(reason);
  expect(errors).toEqual([]);
});
