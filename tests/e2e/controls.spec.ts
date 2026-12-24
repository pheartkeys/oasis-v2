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
        setTimeout(() => {
          this.onresult?.({ results: [Object.assign([{ transcript: 'switch to map' }], { isFinal: true })] });
          this.onend?.();
        }, 50);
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

  // What you say runs as a command.
  await page.getByTestId('composer-voice-btn').click();
  await expect(page.getByTestId('voice-huddle-bar')).toContainText('switch to map');
  await expect(page.getByRole('button', { name: 'Mosaic', exact: true })).toBeVisible();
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
  for (const width of [1920, 1440, 1080, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // The rulers have no glass of their own: only the chips are painted.
    for (const id of ['y-axis-ruler', 'x-axis-ruler']) {
      expect(await page.getByTestId(id).evaluate((el) => getComputedStyle(el).backgroundColor + getComputedStyle(el).backdropFilter)).toBe('rgba(0, 0, 0, 0)none');
    }
    const form = await box(page.getByTestId('composer-input').locator('xpath=ancestor::form'));
    expect(form.height, `message box at ${width}`).toBeLessThanOrEqual(44);
    if (width >= 1280) expect((await box(page.locator('header'))).height, `header at ${width}`).toBeLessThanOrEqual(40);
    expect((await box(page.getByRole('button', { name: 'Reset camera' }))).height).toBe(28);
    const busy = [form, await box(page.getByRole('group', { name: 'Zoom' })), await box(page.locator('header')),
      await box(page.getByTestId('x-axis-ruler-select')), await box(page.getByTestId('x-axis-effective-cost-toggle'))];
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
