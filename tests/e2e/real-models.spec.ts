import { expect, test } from '@playwright/test';
import { fakeInfo, installFakeSubscriptions } from './e2eFakeSubscriptions';
import { openTools } from './e2ePanel';

const calls = () => (window as unknown as { __fakeSubscriptionCalls: string[] }).__fakeSubscriptionCalls;

test('a typed question streams, sorts the cards and names the model, and Esc twice stops the next one', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await installFakeSubscriptions(page, [fakeInfo('gemini', 'ready', ['gemini-3.8-flash'])], {
    stream: {
      everyMs: 400,
      chunks: ['axis x rat', 'ing\naxis y price\n', 'I should say what moved. {"shortReply":"Best rated ', 'is on the ', 'right, ', 'and cheaper ', 'is lower ', 'down."}'],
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
  await expect(pill).not.toContainText(/axis|I should|shortReply/);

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
      stream: { everyMs: 2500, chunks: ['say "The first one is close to the beach."\n', ...Array<string>(20).fill('say "It is quiet too."\n')] },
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

test('right after a launch a question waits for ChatGPT to start, says so, and Stop ends the wait', async ({ page }) => {
  await installFakeSubscriptions(page, [fakeInfo('chatgpt', 'ready', ['gpt-6.3-astra'])], { starting: true, held: true });
  await page.goto('/');
  await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();
  const box = page.getByTestId('composer-input');
  const pill = page.getByTestId('reply-pill');
  await box.fill('which of these is quietest?');
  await box.press('Enter');
  await expect(pill).toHaveText('Starting ChatGPT …');
  await pill.getByRole('button', { name: 'Stop' }).click();
  await expect(pill).toHaveText('Stopped');
  await box.fill('and which one is cheapest?');
  await box.press('Enter');
  await expect(pill).toHaveText('Starting ChatGPT …');
  await page.evaluate(() => (window as unknown as { __fakeSubscriptionRelease: () => void }).__fakeSubscriptionRelease());
  await expect(pill).toContainText('Hello from gpt-6.3-astra.');
  await expect(page.getByTestId('reply-source')).toHaveText('gpt-6.3-astra');
  await expect(pill.getByRole('button', { name: /Connect your own AI/ })).toHaveCount(0);
  // Only the second question was asked.
  expect((await page.evaluate(calls)).filter((c) => c.startsWith('prompt:'))).toHaveLength(1);
});

/** What the answer covers, how much of its text and of each one-tap button shows, and the order it is read in. */
function answerInView() {
  const pill = document.querySelector<HTMLElement>('[data-testid="reply-pill"]')!, p = pill.getBoundingClientRect();
  const text = pill.querySelector<HTMLElement>('[data-testid="reply-scroll"]')!, lines = text.querySelector('p')!;
  const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="spatial-world"] > [data-item-id]')].map((el) => ({ el, b: el.getBoundingClientRect() }));
  const off = ({ b }: { b: DOMRect }) => Math.hypot(b.x + b.width / 2 - innerWidth / 2, b.y + b.height / 2 - innerHeight / 2);
  const lead = cards.sort((a, b) => off(a) - off(b))[0].el;
  const price = [...lead.querySelectorAll('span')].find((el) => /^\$[\d,]+/.test(el.textContent!))!;
  const keepFree = [price, ...lead.querySelectorAll('[data-testid="card-action-row"] button'), ...document.querySelectorAll('header button, [role="searchbox"], input[type="search"]')];
  const buttons = [...pill.querySelectorAll('button')].map((el) => {
    const b = el.getBoundingClientRect();
    // How much of it shows, and whether a tap on its middle would reach it.
    const box = [...(function* up(e = el.parentElement) { for (; e && e !== pill.parentElement; e = e.parentElement) if (getComputedStyle(e).overflowY !== 'visible') yield e.getBoundingClientRect(); })()];
    const shown = Math.min(b.bottom, p.bottom, ...box.map((r) => r.bottom)) - Math.max(b.top, p.top, ...box.map((r) => r.top));
    return { name: el.getAttribute('aria-label') ?? el.textContent!, shown: Math.max(0, shown), whole: shown > b.height - 1, taps: el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) };
  });
  return {
    covers: keepFree.filter((el) => { const b = el.getBoundingClientRect(); return b.width && b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top; }).map((el) => el.getAttribute('aria-label') ?? el.textContent),
    lines: text.clientHeight / parseFloat(getComputedStyle(lines).lineHeight),
    cut: text.scrollHeight - text.clientHeight > 1,
    fade: parseFloat(getComputedStyle(text).getPropertyValue('--more')),
    buttons,
  };
}

for (const [width, height, touch] of [[390, 844, true], [844, 390, true], [390, 844, false], [844, 390, false], [1440, 900, false]] as const) {
  for (const where of ['its own place', 'the voice bar'] as const) {
    test(`a long answer in ${where} keeps its one-tap buttons in view and covers nothing that matters (${width}x${height}${touch ? ', touch' : ''})`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      await installFakeSubscriptions(page, [fakeInfo('gemini', 'ready', ['gemini-3.8-flash'])], {
        stream: {
          everyMs: 20,
          chunks: ['dismiss #1\n', 'pin #2\n', 'ask_group #3\n', 'ask_group #4\n', 'shortlist #4\n', `{"shortReply":"${'Here is a long answer about your trip. '.repeat(12)}",`, '"mosaicPriorities":[{"ref":"#2","urgency":1,"reason":"Quiet"}]}'],
        },
      });
      await page.goto('/');
      await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();
      if (where === 'the voice bar') {
        await openTools(page);
        await page.getByTestId('intel-voice-huddle-btn').click();
      }
      const box = page.locator(where === 'the voice bar' ? '#voice-text' : '#message-text');
      await box.fill('which of these is quietest?');
      await box.press('Enter');
      const pill = page.getByTestId('reply-pill');
      await expect(pill).toHaveAttribute('data-status', 'done');
      await page.waitForTimeout(1500);

      const seen = await page.evaluate(answerInView);
      expect(seen.lines).toBeGreaterThanOrEqual(2);
      expect(seen.cut).toBe(true);
      expect(seen.fade).toBeGreaterThan(8);
      // Read and reached in this order: what it offers, Undo, close.
      const names = seen.buttons.map((b) => b.name);
      expect(names).toHaveLength(7);
      expect(names.slice(-2)).toEqual(['Undo changes', 'Close answer']);
      // The first buttons are whole and can be tapped, the next one is cut to show there are more, and the way out is always there.
      const offers = seen.buttons.slice(0, 5);
      const whole = offers.findIndex((b) => !b.whole);
      expect(whole).toBeGreaterThanOrEqual(width === 1440 ? 2 : 1);
      expect(offers[whole].shown).toBeGreaterThan(8);
      for (const b of [...offers.slice(0, whole), ...seen.buttons.slice(-2)]) expect(b, b.name).toMatchObject({ whole: true, taps: true });
      if (where === 'its own place') {
        expect(seen.covers).toEqual([]);
        await page.getByRole('searchbox').click({ trial: true });
      }

      // The last button is a scroll away, the end of the text too, and nothing else moves.
      const close = await pill.getByRole('button', { name: 'Close answer' }).boundingBox();
      await pill.getByRole('button', { name: /^Shortlist / }).click({ trial: true });
      await page.getByTestId('reply-scroll').evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await expect.poll(async () => (await page.evaluate(answerInView)).fade).toBe(0);
      expect(await pill.getByRole('button', { name: 'Close answer' }).boundingBox()).toEqual(close);
      // Close stays in the top corner once Undo has gone.
      await pill.getByRole('button', { name: 'Undo changes' }).click();
      await expect(pill.getByRole('button', { name: 'Undo changes' })).toHaveCount(0);
      expect((await pill.getByRole('button', { name: 'Close answer' }).boundingBox())!.y - (await pill.boundingBox())!.y).toBeLessThan(10);
      await context.close();
    });
  }
}
