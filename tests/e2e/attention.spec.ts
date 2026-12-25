import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPanelTab, openTools } from './e2ePanel';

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

/** Buttons on top of a card's words, buttons past an edge or cut off by one, and labels and prices cut part of the way through. */
function cardProblems(): string[] {
  type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
  const hit = (a: Box, b: Box) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const whole = (a: Box, b: Box) => a.left > b.left - 1 && a.right < b.right + 1 && a.top > b.top - 1 && a.bottom < b.bottom + 1;
  const empty = (a: Box) => a.right - a.left <= 1 || a.bottom - a.top <= 1;
  const problems: string[] = [];
  for (const card of document.querySelectorAll<HTMLElement>('[data-testid="spatial-world"] > [data-item-id]')) {
    const c = card.getBoundingClientRect();
    if (c.right < 0 || c.left > innerWidth || c.bottom < 0 || c.top > innerHeight) continue;
    const parents = (el: Element | null) => { const up: Element[] = []; for (let e = el; e && e !== card; e = e.parentElement) up.push(e); return up; };
    const seen = (el: Element | null) => parents(el).every((e) => getComputedStyle(e).opacity !== '0');
    /** What is left of a box once everything around it that cuts has cut it. */
    const left = (r: Box, from: Element | null) => parents(from).filter((e) => getComputedStyle(e).overflow !== 'visible').map((e) => e.getBoundingClientRect() as Box).concat(c)
      .reduce((a, b) => ({ left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) }), r);
    const say = (what: string) => problems.push(`${Math.round(c.width)}x${Math.round(c.height)}: ${what}`);
    const words: { node: Node; box: Box }[] = [];
    const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode, on = node.parentElement!;
      if (!node.nodeValue!.trim() || on.closest('.sr-only, [popover]') || !seen(on)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = left(range.getBoundingClientRect(), on);
      if (!empty(box)) words.push({ node, box });
    }
    // "$19,020" cut to "$19,0" reads as another price, so one is drawn whole or not at all.
    for (const on of card.querySelectorAll('span, s')) {
      const own = [...on.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE);
      if (!/^\$[\d,]+/.test(own.map((n) => n.nodeValue).join('')) || on.closest('.sr-only, button') || !seen(on)) continue;
      const range = document.createRange();
      range.setStartBefore(own[0]);
      range.setEndAfter(own.at(-1)!);
      const box = range.getBoundingClientRect(), shown = left(box, on);
      if (!empty(shown) && !whole(box, shown)) say(`the price "${range}" is cut to ${Math.round(shown.right - shown.left)}x${Math.round(shown.bottom - shown.top)} of ${Math.round(box.width)}x${Math.round(box.height)}`);
      if (parseFloat(getComputedStyle(on).fontSize) < 10) say(`the price "${range}" is too small`);
    }
    if (!/\$[\d,]+/.test(card.textContent!)) say('no price, not even for a screen reader');
    for (const button of card.querySelectorAll('button')) {
      if (!button.offsetWidth || !seen(button)) continue;
      const box = button.getBoundingClientRect(), name = button.getAttribute('aria-label') ?? button.textContent;
      const shown = left(box, button.parentElement);
      // A Boost or Lower sign leaves together with its label when the label has no room.
      if (empty(shown) && /^(Boost|Lower) /.test(name!)) continue;
      if (!whole(box, shown)) say(`"${name}" is cut off`);
      for (const w of words) if (!button.contains(w.node) && hit(w.box, box)) say(`"${name}" covers "${w.node.nodeValue}"`);
    }
    for (const label of card.querySelectorAll('.rounded-full.whitespace-nowrap:not(button), [data-testid="sponsored-card-badge"] > .rounded-full')) {
      const box = label.getBoundingClientRect(), shown = left(box, label.parentElement);
      // A label with no room is left out whole. A paid one never is.
      const leftOut = empty(shown) && !label.closest('[data-testid="sponsored-card-badge"]');
      if (seen(label) && !leftOut && !whole(box, shown)) say(`the label "${label.textContent}" is cut`);
      for (const w of words) if (seen(label) && !empty(shown) && !label.contains(w.node) && hit(w.box, shown)) say(`the label "${label.textContent}" covers "${w.node.nodeValue}"`);
    }
  }
  return problems;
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

test('cards staged for one person never move to another, even with no words yet', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  const { card } = await middleCard(page);
  await card.getByRole('button', { name: /^Ask Oasis about/ }).click();
  const staged = page.locator('[data-testid^="chat-card-token-"]');
  await expect(staged).toHaveCount(1);
  await card.getByRole('button', { name: /^Ask group about/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'message to Oasis first' })).toBeVisible();
  await expect(page.getByText('To #trip-general', { exact: true })).toHaveCount(0);
  await expect(staged).toHaveCount(1);
});

for (const phone of [false, true]) {
  test(`in a shortlist of any size, buttons cover no words and stay on their card, and labels are whole (${phone ? 390 : 1440})`, async ({ browser, baseURL }) => {
    // The wide screen first, so there are 20 hearts to tap.
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, hasTouch: phone, isMobile: phone });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByTestId('card-action-row').first()).toBeVisible();
    const hearts = page.getByTestId('spatial-world').getByRole('button', { name: /to shortlist$/ });
    await openPanelTab(page, 'panel-tab-shortlist');
    const only = page.getByTestId('shortlist-filter-toggle');
    const cards = page.locator('[data-testid="spatial-world"] > [data-item-id]');
    const found: Record<string, string[]> = {};
    let have = 0;
    for (const size of [2, 3, 5, 6, 9, 12, 16, 20]) {
      while (have < size) {
        await hearts.first().evaluate((el: HTMLElement) => el.click());
        have += 1;
        await expect(page.getByTestId('hud-shortlist-pill')).toHaveText(`Shortlist ${have}`);
      }
      await only.evaluate((el: HTMLElement) => el.click());
      if (phone) await page.setViewportSize({ width: 390, height: 844 });
      await expect.poll(() => cards.count()).toBeLessThanOrEqual(size);
      await page.waitForTimeout(700);
      const problems = await page.evaluate(cardProblems);
      if (problems.length) found[size] = problems;
      if (phone) await page.setViewportSize({ width: 1440, height: 900 });
      await only.evaluate((el: HTMLElement) => el.click());
      await expect.poll(() => hearts.count()).toBeGreaterThan(3);
      await page.waitForTimeout(500);
    }
    expect(found).toEqual({});
    await context.close();
  });
}

for (const width of [360, 390, 1440]) {
  test(`a price is drawn whole or not at all, in shortlists of 20 down to 2 cards, ${width} wide`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await expect(page.getByTestId('card-action-row').first()).toBeVisible();
    const hearts = page.getByTestId('spatial-world').getByRole('button', { name: /to shortlist$/ });
    const cards = page.locator('[data-testid="spatial-world"] > [data-item-id]');
    const pill = page.getByTestId('hud-shortlist-pill');
    // Long prices such as $19,020, and short ones in between.
    const search = page.getByPlaceholder('Search a place, hotel or activity');
    let have = 0;
    for (const words of ['jet', '', 'yacht', 'cruise', 'jet']) {
      await search.fill(words);
      await page.waitForTimeout(700);
      for (let i = 0; i < 4; i += 1) {
        await hearts.nth(i * 3).evaluate((el: HTMLElement) => el.click());
        await expect(pill).toHaveText(`Shortlist ${(have += 1)}`);
      }
    }
    await search.fill('');
    await openPanelTab(page, 'panel-tab-shortlist');
    await page.getByTestId('shortlist-filter-toggle').click();
    await page.setViewportSize({ width, height: 844 });
    const found: Record<number, string[]> = {};
    for (; have >= 2; have -= 1) {
      await expect(pill).toHaveText(`Shortlist ${have}`);
      await expect.poll(() => cards.count()).toBeLessThanOrEqual(have);
      await page.waitForTimeout(700);
      const problems = await page.evaluate(cardProblems);
      if (problems.length) found[have] = problems;
      await page.getByTestId('side-panel').getByRole('button', { name: /from shortlist$/ }).nth(have % 3 % have).evaluate((el: HTMLElement) => el.click());
    }
    expect(found).toEqual({});
  });
}

test('a paid card says so in full at every size', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  await openTools(page);
  await page.getByTestId('intel-submit-listing-btn').click();
  await page.getByTestId('listing-title-input').fill('Sunset Poke Tasting');
  await page.getByTestId('listing-price-input').fill('19020');
  await page.getByTestId('listing-submit-btn').click();
  await page.getByRole('button', { name: 'Close submit listing modal' }).click();

  const paid = page.locator('[data-testid="spatial-world"] > [data-item-id^="spon-sub-"]');
  const search = page.getByPlaceholder('Search a place, hotel or activity');
  await search.fill('Sunset Poke');
  await paid.getByRole('button', { name: /to shortlist$/ }).evaluate((el: HTMLElement) => el.click());
  await search.fill('');
  const hearts = page.getByTestId('spatial-world').getByRole('button', { name: /to shortlist$/ });
  await openPanelTab(page, 'panel-tab-shortlist');
  const only = page.getByTestId('shortlist-filter-toggle');
  const stages = new Set<string | null>();
  for (const more of [0, 1, 2, 4, 6, 6]) {
    await expect.poll(() => hearts.count()).toBeGreaterThan(5);
    await page.waitForTimeout(500);
    for (let i = 0; i < more; i += 1) await hearts.first().evaluate((el: HTMLElement) => el.click());
    await only.click();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 850 });
      await page.waitForTimeout(700);
      if (!(await paid.isVisible())) continue;
      stages.add(await paid.getAttribute('data-lod-stage'));
      // A card too narrow for the whole label says "Ad", never half a word.
      const wide = (await paid.boundingBox())!.width > 130;
      await expect(paid.getByTestId('sponsored-card-badge').getByText(wide ? 'Local Business' : /^(Local Business|Ad)$/, { exact: true })).toBeVisible();
      expect(await page.evaluate(cardProblems)).toEqual([]);
    }
    await page.setViewportSize({ width: 1440, height: 850 });
    await only.click();
  }
  expect(stages.size).toBeGreaterThan(1);
});

test('an opened card has every quick action, and asking about it goes back to the message box', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  const { card } = await middleCard(page);
  const id = await card.getAttribute('data-item-id');
  await card.click({ position: { x: 30, y: 60 } });
  const actions = page.getByTestId('lod3-workbench').getByRole('group', { name: 'Quick actions' });
  for (const name of [/to compare$/, /^Ask group about/, /to shortlist$/, /^Dismiss/]) await expect(actions.getByRole('button', { name })).toBeVisible();
  await actions.getByRole('button', { name: /to shortlist$/ }).click();
  await expect(actions.getByRole('button', { name: /from shortlist$/ })).toBeVisible();
  await actions.getByRole('button', { name: /^Ask Oasis about/ }).click();
  await expect(page.getByTestId('lod3-workbench')).toHaveCount(0);
  await expect(page.locator(`[data-testid="chat-card-token-${id}"]`)).toBeVisible();
});

test('an opened card stays open when it can\'t be asked about, and says why', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  await page.getByTestId('composer-plus-btn').click();
  await page.getByTestId('composer-target-select').selectOption({ label: 'Elena (Advisor)' });
  await page.keyboard.press('Escape');
  await page.getByTestId('composer-input').fill('my limit is 420, do not tell the others');
  const { card } = await middleCard(page);
  await card.click({ position: { x: 30, y: 60 } });
  const open = page.getByTestId('lod3-workbench');
  for (const name of [/^Ask group about/, /^Ask Oasis about/]) {
    await open.getByRole('group', { name: 'Quick actions' }).getByRole('button', { name }).click();
    await expect(page.getByRole('status').filter({ hasText: 'message to Elena' })).toBeVisible();
    await expect(open).toBeVisible();
  }
  await expect(page.locator('[data-testid^="chat-card-token-"]')).toHaveCount(0);
});

test('on touch, Boost and Lower have 28px to tap', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByTestId('card-action-row').first()).toBeVisible();
  // Once the view has come to rest: on its way there, cards are a touch smaller.
  await expect.poll(() => page.evaluate(() => {
    const signs = [...document.querySelectorAll<HTMLElement>('[data-testid="spatial-world"] :is(button[aria-label^="Boost "], button[aria-label^="Lower "])')];
    return signs.length ? Math.min(...signs.map((el) => el.getBoundingClientRect()).map((r) => Math.min(r.width, r.height))) : 0;
  })).toBeGreaterThanOrEqual(28);
  await context.close();
});
