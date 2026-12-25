import { expect, test, type Page } from '@playwright/test';

const cardIds = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="spatial-world"] > [data-item-id]')]
    .slice(0, 40).map((el) => el.dataset.itemId).join());

async function openMosaic(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/');
  await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();
  return errors;
}

test('prices: the Filters menu and the ruler stay in step', async ({ page }) => {
  const errors = await openMosaic(page);
  const ruler = page.getByTestId('x-axis-effective-cost-toggle');
  const filter = page.getByTestId('hud-effective-cost-toggle');
  await expect(ruler).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('open-filters-btn').click();
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'List price' }).click();
  await expect(filter).toHaveAttribute('aria-pressed', 'false');
  await expect(ruler).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(filter).toBeHidden();
  await ruler.click();
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('sorting still works after panning far, and extra cards stay in their own trip', async ({ page }) => {
  const errors = await openMosaic(page);
  await page.mouse.move(700, 450);
  await expect(async () => {
    for (let i = 0; i < 6; i += 1) await page.mouse.wheel(160, 0);
    expect(await cardIds(page)).toContain('horizon-');
  }).toPass({ timeout: 10_000 });
  const before = await cardIds(page);
  await page.getByTestId('x-axis-ruler-select').selectOption('avgTempF');
  await expect.poll(() => cardIds(page)).not.toBe(before);
  await page.keyboard.press('Meta+2');
  await expect.poll(() => cardIds(page)).not.toContain('horizon-east-0');
  expect(errors).toEqual([]);
});

test('zoom buttons stay clear of the message box with the trip panel open or closed', async ({ page }) => {
  const errors = await openMosaic(page);
  const composer = page.getByTestId('composer-input').locator('xpath=ancestor::form | ancestor::section | ancestor::div[contains(@class,"fixed")]').first();
  const zoom = page.getByRole('group', { name: 'Zoom' });
  const clear = async () => {
    const [a, b] = [await composer.boundingBox(), await zoom.boundingBox()];
    if (!a || !b) return false;
    return b.x >= a.x + a.width || b.x + b.width <= a.x || b.y + b.height <= a.y || b.y >= a.y + a.height;
  };
  for (const width of [1440, 1280, 1024, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(clear, `closed at ${width}`).toBe(true);
    await page.getByTestId('hud-trip-btn').click();
    await expect(page.getByTestId('side-panel')).toBeVisible();
    if (width > 640) await expect.poll(clear, `open at ${width}`).toBe(true);
    await page.getByRole('button', { name: 'Close panel' }).click();
  }
  expect(errors).toEqual([]);
});

test('photo cards: the heart shortlists without opening the card, and the tour follows a drag', async ({ page }) => {
  const errors = await openMosaic(page);
  const world = page.getByTestId('spatial-world');
  const card = world.locator('> [data-item-id]').filter({ has: page.getByRole('button', { name: /to shortlist$/ }) });
  const onScreen = async () => {
    for (const el of await card.all()) {
      const box = await el.boundingBox();
      if (box && box.x > 90 && box.y > 70 && box.x + box.width < 1200 && box.y + box.height < 620) return el.getAttribute('data-item-id');
    }
    return null;
  };
  await expect.poll(async () => (await onScreen()) !== null).toBe(true);
  const target = world.locator(`> [data-item-id="${await onScreen()}"]`);
  await target.hover();
  await target.getByRole('button', { name: /to shortlist$/ }).click();
  await expect(target.getByRole('button', { name: /from shortlist$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lod3-workbench')).toBeHidden();

  await target.click({ position: { x: 20, y: 60 } });
  await page.getByRole('button', { name: 'Look around in 360°' }).click();
  const deck = page.getByTestId('lod4-deck');
  const spot = deck.locator('button[aria-pressed]', { hasText: 'Primary Suite' });
  const camera = await world.evaluate((el) => el.style.transform);
  // The tour opens with a short cross-fade that ignores the mouse, so try again until it is over.
  await expect(async () => {
    const before = (await spot.boundingBox())!;
    const x = before.x + before.width / 2;
    const y = before.y - 60;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 120, y, { steps: 6 });
    await page.mouse.up();
    const moved = Math.round((await spot.boundingBox())!.x - before.x);
    expect(moved).toBeGreaterThan(-130);
    expect(moved).toBeLessThan(-110);
  }).toPass({ timeout: 5_000 });
  expect(await world.evaluate((el) => el.style.transform)).toBe(camera);
  expect(errors).toEqual([]);
});

test('one panel holds trips, this trip, the shortlist and tools, and keeps what you add', async ({ page }) => {
  const errors = await openMosaic(page);
  const panel = page.getByTestId('side-panel');
  await page.getByRole('button', { name: /to shortlist$/ }).first().evaluate((el: HTMLElement) => el.click());
  await expect(page.getByTestId('hud-shortlist-pill')).toHaveText('Shortlist 1');
  await page.getByTestId('hud-trip-btn').click();
  await panel.getByTestId('panel-tab-shortlist').click();
  await expect(panel.getByRole('listitem')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Add to trip' }).click();
  await expect(panel.getByTestId('panel-tab-trip')).toHaveText('This trip (2)');
  await expect(panel.getByRole('button', { name: 'Main Plan (2)' })).toHaveAttribute('aria-pressed', 'true');

  // Go to the other trip and back: the card is still there.
  await panel.getByTestId('panel-tab-trips').click();
  await panel.getByRole('button', { name: /^Tokyo Bleisure Sprint/ }).click();
  await expect(page.getByTestId('hud-trip-btn')).toContainText('Tokyo');
  if (!(await panel.isVisible())) await page.getByTestId('hud-trip-btn').click();
  await panel.getByTestId('panel-tab-trips').click();
  await panel.getByRole('button', { name: /^Maui Villa/ }).click();
  await expect(page.getByTestId('hud-trip-btn')).toContainText('2 in this trip');

  if (!(await panel.isVisible())) await page.getByTestId('hud-trip-btn').click();
  await panel.getByTestId('open-tools-btn').click();
  await panel.getByTestId('open-wallet-btn').click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId('loyalty-wallet-modal')).toBeVisible();
  expect(errors).toEqual([]);
});

test('message box: plus menu, text and one voice button that turns into Send', async ({ page }) => {
  // Stand in for the browser's own speech recognition, which needs a microphone and a network.
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        (window as unknown as { hearPhrase: (words: string) => void }).hearPhrase = (words) => {
          this.onresult?.({ results: [Object.assign([{ transcript: words }], { isFinal: true })] });
          this.onend?.();
        };
      }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
  });
  const errors = await openMosaic(page);
  const box = page.getByTestId('composer-input').locator('xpath=ancestor::form');
  const buttons = box.locator('button:visible');
  await expect(buttons).toHaveCount(2);
  await page.getByTestId('composer-plus-btn').click();
  await page.getByTestId('composer-target-select').selectOption('#flights-and-stays');
  await page.keyboard.press('Escape');
  await expect(box).toContainText('To #flights-and-stays');
  await page.getByTestId('composer-input').fill('Sunrise hike at 5?');
  await expect(page.getByTestId('composer-voice-btn')).toBeHidden();
  await box.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Sunrise hike at 5?')).toBeVisible();
  await box.getByRole('button', { name: 'Send to Oasis instead' }).click();

  // One press, and what you say runs as a command, one after the other.
  const hear = (words: string) => page.evaluate((w) => (window as unknown as { hearPhrase: (words: string) => void }).hearPhrase(w), words);
  await page.getByTestId('composer-voice-btn').click();
  await hear('switch to map');
  await expect(page.getByTestId('voice-huddle-bar')).toContainText('switch to map');
  await expect(page.getByRole('button', { name: 'Mosaic', exact: true })).toBeVisible();
  await page.waitForTimeout(400); // the browser ended its session; ours starts the next one
  await hear('switch to mosaic');
  await expect(page.getByRole('button', { name: 'Mosaic', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Stop listening' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('live.png') });
  await page.getByTestId('composer-voice-btn').click();
  await expect(page.getByTestId('voice-huddle-bar')).toBeHidden();
  expect(errors).toEqual([]);
});

test('axis numbers sit at their height on the screen and never cover the picker', async ({ page }) => {
  const errors = await openMosaic(page);
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const offBy = () => page.getByTestId('y-axis-ticks').evaluate((box) => {
      const picker = document.querySelector('[data-testid="y-axis-ruler-select"]')!.getBoundingClientRect();
      const far = [...box.children].map((el) => {
        const r = el.getBoundingClientRect();
        return Math.abs(r.top + r.height / 2 - parseFloat((el as HTMLElement).style.top.replace('calc(', '')));
      });
      return far.length > 0 && box.getBoundingClientRect().top >= picker.bottom ? Math.max(...far) : Infinity;
    });
    await expect.poll(offBy, `at ${width}`).toBeLessThan(1.5);
  }
  expect(errors).toEqual([]);
});

test('slim look: no strips behind the axes, a low header and message box, and numbers clear of the controls', async ({ page }) => {
  const errors = await openMosaic(page);
  const box = async (el: ReturnType<Page['locator']>) => (await el.boundingBox())!;
  for (const width of [1920, 1440, 1080, 768, 660, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // The rulers have no glass of their own: only the chips are painted.
    for (const id of ['y-axis-ruler', 'x-axis-ruler']) {
      expect(await page.getByTestId(id).evaluate((el) => getComputedStyle(el).backgroundColor + getComputedStyle(el).backdropFilter)).toBe('rgba(0, 0, 0, 0)none');
    }
    // On a phone the left numbers would sit on the top card's title, so only their marks stay.
    await expect(page.locator('[data-testid="y-axis-ticks"] > span > span').first()).toBeVisible({ visible: width >= 640 });
    const form = await box(page.getByTestId('composer-input').locator('xpath=ancestor::form'));
    expect(form.height, `message box at ${width}`).toBeLessThanOrEqual(44);
    if (width >= 1280) expect((await box(page.locator('header'))).height, `header at ${width}`).toBeLessThanOrEqual(40);
    expect((await box(page.getByRole('button', { name: 'Reset camera' }))).height).toBe(28);
    const busy = [form, await box(page.getByRole('group', { name: 'Zoom' })), await box(page.locator('header')),
      await box(page.getByTestId('x-axis-ruler-select')), await box(page.getByTestId('x-axis-effective-cost-toggle')),
      ...(await Promise.all((await page.locator('[data-testid="opportunity-pills"] > summary').all()).map(box)))];
    const chips = await page.locator('[data-testid="x-axis-ticks"] > span:visible, [data-testid="y-axis-ticks"] > span').all();
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      const c = await box(chip);
      expect(c.x >= -1 && c.x + c.width <= width + 1, `number on screen at ${width}`).toBe(true);
      for (const b of busy) {
        expect(c.x >= b.x + b.width || c.x + c.width <= b.x || c.y >= b.y + b.height || c.y + c.height <= b.y, `number clear of the controls at ${width}`).toBe(true);
      }
    }
  }
  expect(errors).toEqual([]);
});

/** Runs in the page: how big the place that really takes a tap is for each control, found by asking the page point by point. */
function tapAreas(scope: string): Array<{ name: string; width: number; height: number; whole: boolean }> {
  const CONTROL = 'button, select, summary, input, textarea, a[href]';
  const owner = (x: number, y: number): Element | null => {
    const el = document.elementFromPoint(x, y);
    return el?.closest(CONTROL) ?? (el?.closest('label') as HTMLLabelElement | null)?.control ?? null;
  };
  const out: Array<{ name: string; width: number; height: number; whole: boolean }> = [];
  for (const el of document.querySelectorAll(scope)) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const mine = (x: number, y: number) => { const o = owner(x, y); return o === el || (o !== null && el.contains(o)); };
    if (r.width < 2 || el.closest('.sr-only') || !mine(cx, cy)) continue;
    const reach = (dx: number, dy: number) => { let n = 0; while (n < 400 && mine(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
    out.push({
      name: (el.getAttribute('aria-label') ?? el.getAttribute('data-testid') ?? el.textContent ?? el.tagName).trim().slice(0, 40),
      width: reach(-1, 0) + reach(1, 0) + 1,
      height: reach(0, -1) + reach(0, 1) + 1,
      // No neighbour's tap place reaches onto this control's own face.
      whole: [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([dx, dy]) => mine(cx + (dx! * r.width) / 4, cy + (dy! * r.height) / 4)),
    });
  }
  return out;
}

test('touch: every small control has its own 40px place to tap, and the search box keeps its own controls', async ({ browser, baseURL }) => {
  const BUTTONS = ' :is(button, select, summary, input)';
  for (const viewport of [{ width: 390, height: 844 }, { width: 1180, height: 820 }]) {
    const context = await browser.newContext({ baseURL, viewport, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = await openMosaic(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const check = async (what: string, scope: string, atLeast: number) => {
      const areas = await page.evaluate(tapAreas, scope);
      expect(areas.length, `${what} at ${viewport.width}`).toBeGreaterThanOrEqual(atLeast);
      expect(areas.filter((a) => a.width < 39.5 || a.height < 39.5 || !a.whole), `${what} at ${viewport.width}`).toEqual([]);
    };
    const menu = '[popover]:popover-open';

    await check('zoom buttons', '[aria-label="Zoom"] button', 4);
    await check('header', 'header.hud-bar' + BUTTONS, viewport.width < 640 ? 5 : 10);
    await check('axis pickers', ':is([data-testid="x-axis-ruler"], [data-testid="y-axis-ruler"], [data-testid="opportunity-pills"])' + BUTTONS, 3);
    if (viewport.width > 1000) {
      // A card that nothing floats over: its heart and compare buttons.
      const clear = await page.locator('[data-testid="spatial-world"] > [data-item-id]').evaluateAll((cards) => cards.find((c) => {
        const r = c.getBoundingClientRect();
        return c.querySelector('button[aria-label$="to shortlist"]') && r.left > 110 && r.top > 110 && r.right < innerWidth - 20 && r.bottom < innerHeight - 150;
      })?.getAttribute('data-item-id'));
      expect(clear).toBeTruthy();
      await check('card icons', `[data-item-id="${clear}"] button[aria-label]`, 2);
    }

    // The search box: a tap near the start puts the cursor there, and the box's own × clears it.
    const search = page.getByRole('searchbox', { name: 'Search places, hotels and activities' });
    await search.fill('Kyoto temples and more');
    const s = (await search.boundingBox())!;
    expect(s.height).toBeGreaterThanOrEqual(40);
    expect(await search.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    await page.touchscreen.tap(s.x + 30, s.y + s.height / 2);
    expect(await search.evaluate((el: HTMLInputElement) => el.selectionStart)).toBeLessThan(8);
    await page.touchscreen.tap(s.x + s.width - 8, s.y + s.height / 2);
    await expect(search).toHaveValue('');

    await page.getByTestId('open-filters-btn').tap();
    await check('filters menu', menu + ' :is(button, select, input)', 8);
    await page.keyboard.press('Escape');
    await page.getByTestId('composer-plus-btn').tap();
    await check('plus menu rows', menu + BUTTONS, 5);
    await page.keyboard.press('Escape');

    await page.getByTestId('hud-trip-btn').tap();
    await page.getByTestId('panel-tab-trips').tap();
    await check('trip rows', '#side-panel li button', 8);
    await page.getByRole('button', { name: /^Rename / }).first().tap();
    await check('trip rename', '#side-panel li:has(input) :is(input, button)', 2);
    expect(await page.getByRole('textbox', { name: 'Trip name' }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);

    expect(errors).toEqual([]);
    await context.close();
  }
});

test('things that open above the message box leave the zoom buttons and the savings pill free', async ({ page }) => {
  const errors = await openMosaic(page);
  for (const width of [390, 768, 1080, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const clear = async (what: string, el: ReturnType<Page['locator']>) => {
      await expect(el).toBeVisible();
      const a = (await el.boundingBox())!;
      for (const other of [page.getByRole('group', { name: 'Zoom' }), page.locator('[data-testid="opportunity-pills"] > summary')]) {
        const b = (await other.boundingBox())!;
        expect(a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y, `${what} at ${width}`).toBe(true);
      }
    };
    await page.getByTestId('composer-plus-btn').click();
    await page.getByRole('button', { name: /^Messages \(/ }).click();
    await clear('messages sheet', page.getByRole('region', { name: /Thread$/ }));
    await page.getByRole('button', { name: 'Close Thread Drawer' }).click();

    await page.getByTestId('composer-voice-btn').click();
    await clear('voice bar', page.getByTestId('voice-huddle-bar'));
    await page.getByRole('button', { name: 'Close voice' }).click();
    await expect(page.getByTestId('voice-huddle-bar')).toBeHidden();

    // A remove button that nothing floats over.
    const remove = page.locator('[data-testid="spatial-world"] > [data-item-id] button[aria-label^="Dismiss "]');
    const free = await remove.evaluateAll((all) => all.findIndex((b) => {
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return y > 140 && y < 500 && x > 110 && x < innerWidth - 20 && b.contains(document.elementFromPoint(x, y));
    }));
    expect(free, `a card to remove at ${width}`).toBeGreaterThanOrEqual(0);
    await remove.nth(free).click();
    await clear('removed-card note', page.getByTestId('elimination-toast').locator('> div'));
    await page.getByTestId('elimination-toast').getByRole('button').first().click();
  }
  expect(errors).toEqual([]);
});
