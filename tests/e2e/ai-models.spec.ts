import { expect, test, type Page } from '@playwright/test';
import { openTools } from './e2ePanel';
import { fakeInfo, installFakeSubscriptions } from './e2eFakeSubscriptions';

const CHATGPT = ['gpt-6.3-astra', 'gpt-6-astra', 'gpt-5.6-luna'];
/** Cursor really offers 60 models, with settings in brackets after each id. */
const CURSOR = [
  'gemini-3.8-flash[reasoning_effort=high]',
  'gemini-4-neon[context=300k,reasoning_effort=high]',
  'claude-opus-5-6[context=300k,reasoning_effort=high]',
  'claude-opus-5-5[context=300k,effort=medium,fast=false]',
  ...Array.from({ length: 56 }, (_, i) => `filler-model-${i + 1}[fast=true]`),
];

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

async function openAiModels(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('lod-badge')).toBeVisible();
  await openTools(page);
  await page.getByTestId('intel-provider-hub-btn').click();
  const dialog = page.getByRole('dialog', { name: 'AI models' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('AI models screen', () => {
  test('in a browser it says connecting needs the Mac app, and the rest works', async ({ page }) => {
    const errors = watchErrors(page);
    const dialog = await openAiModels(page);

    await expect(dialog.getByTestId('ai-models-needs-mac-app')).toContainText('needs the Oasis Mac app');
    for (const name of ['Claude', 'ChatGPT', 'Gemini', 'Grok', 'Cursor']) {
      await expect(dialog.getByTestId('ai-models-subscriptions').getByText(name, { exact: true })).toBeVisible();
    }
    await expect(dialog.getByText('Uses Claude Code with your own sign-in.')).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^(Connect|Sign in|Add connector|Disconnect)/ })).toHaveCount(0);
    await expect(dialog.getByText('Built-in answers', { exact: true })).toHaveCount(3);

    // The four older tabs are still there, behind Advanced, and the sample accounts say they are samples.
    await dialog.getByTestId('ai-models-advanced').locator('summary').click();
    for (const tab of ['Example accounts', 'Priorities', 'Routing steps', 'Diagnostics']) {
      await expect(dialog.getByRole('button', { name: tab, exact: true })).toBeVisible();
    }
    await expect(dialog.getByTestId('pool-example-chip')).toHaveCount(6);
    await expect(dialog.getByText('Made-up usage, not real numbers')).toHaveCount(6);

    // An account added here is marked too. There is no key field: nothing would ever read a key saved here.
    await expect(dialog.getByPlaceholder(/API key/)).toHaveCount(0);
    await expect(dialog.getByRole('combobox', { name: 'Auth mode' }).getByRole('option', { name: 'API key' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Add Account' }).click();
    await expect(dialog.getByText('Added. Its usage numbers are made up.')).toBeVisible();
    await expect(dialog.getByTestId('pool-example-chip').filter({ hasText: 'Added here' })).toHaveCount(1);
    await expect(dialog.getByText('Made-up usage, not real numbers')).toHaveCount(7);

    // Plain words in every tab: none of the shorthand the app uses inside.
    // (The tier chips on a routed request are another task's to rename, so they are left out here.)
    const shorthand = /DAG|_dag|LOD|ACP|BYOS|0700|obk1|fillFirst|—/;
    for (const tab of ['Example accounts', 'Priorities', 'Routing steps', 'Diagnostics']) {
      await dialog.getByRole('button', { name: tab, exact: true }).click();
      if (tab === 'Routing steps') {
        await dialog.getByRole('button', { name: 'Run a sample request' }).click();
        await expect(dialog.getByText('Recent requests, step by step (1)')).toBeVisible();
      }
      const text = await dialog.getByTestId('ai-models-advanced').innerText();
      expect(text, tab).not.toMatch(shorthand);
      // The coral button belongs to Connect, above. And there is nowhere in Oasis to enter a Duffel key.
      await expect(dialog.getByTestId('ai-models-advanced').locator('.btn-primary')).toHaveCount(0);
      expect(text, tab).not.toMatch(/Duffel key/i);
      if (tab !== 'Routing steps') expect(text, tab).not.toMatch(/Tier [0-9XYZ]/);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // The message box's + menu opens the same screen.
    await page.getByTestId('composer-plus-btn').click();
    await page.getByRole('button', { name: 'AI models' }).click();
    await expect(dialog).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('connect, pick from a long list, set effort, try it, and keep the choice', async ({ page }) => {
    const errors = watchErrors(page);
    await installFakeSubscriptions(
      page,
      [
        fakeInfo('claude', 'needs_connector', [], { connector: { name: '@agentclientprotocol/claude-agent-acp', version: '0.119.2' } }),
        fakeInfo('chatgpt', 'available'),
        fakeInfo('gemini', 'signed_out'),
        fakeInfo('grok', 'not_installed'),
        fakeInfo('cursor', 'ready', CURSOR),
      ],
      { catalog: { chatgpt: CHATGPT.map((id) => ({ id, name: id })) }, failing: ['gemini', 'claude'] },
    );
    const dialog = await openAiModels(page);
    const row = (id: string) => dialog.getByTestId(`subscription-row-${id}`);

    await expect(row('cursor')).toContainText('Ready · 60 models');
    await expect(row('grok')).toContainText("Grok isn't on this Mac");
    await expect(row('claude')).toContainText('downloads @agentclientprotocol/claude-agent-acp 0.119.2 from npm (registry.npmjs.org)');
    await expect(row('claude')).not.toContainText('Nothing else');
    // The download notice stays when the Mac app has its own detail, and after a download that failed.
    await expect(row('claude')).toContainText('It needs a small connector before Oasis can use it.');
    await row('claude').getByRole('button', { name: 'Add connector Claude' }).click();
    await expect(row('claude').getByRole('alert')).toContainText("Couldn't add the connector");
    await expect(dialog.getByTestId('subscription-note-claude')).toContainText('from npm (registry.npmjs.org)');
    expect(await dialog.locator('.btn-primary').count()).toBeLessThanOrEqual(1);

    // A failure is said in plain words, without the provider's own error text.
    await row('gemini').getByRole('button', { name: 'Sign in Gemini' }).click();
    await expect(row('gemini').getByRole('alert')).toContainText("Couldn't connect");
    await expect(row('gemini')).not.toContainText('secret-path');

    await row('chatgpt').getByRole('button', { name: 'Connect ChatGPT' }).click();
    await expect(row('chatgpt')).toContainText('Ready · 3 models');
    await expect(row('chatgpt').getByRole('button', { name: 'Disconnect ChatGPT' })).toBeVisible();

    // Suggestions: fast for voice, workhorse for everyday, frontier for deep thinking.
    const kind = (k: string) => dialog.getByTestId(`command-model-${k}`);
    await expect(kind('voice')).toContainText('Quick spoken answers');
    await expect(kind('voice')).toContainText('Suggested');
    await expect(dialog.getByTestId('command-model-voice-picker')).toContainText('gemini-3.8-flash');
    await expect(dialog.getByTestId('command-model-utility-picker')).toContainText('gemini-4-neon');
    await expect(dialog.getByTestId('command-model-reasoning-picker')).toContainText('gpt-6.3-astra');
    // So is how hard it thinks, and the screen shows the level that is really used.
    await expect(dialog.getByTestId('command-model-utility-effort').locator('option:checked')).toHaveText('Low (suggested)');
    await expect(dialog.getByTestId('command-model-reasoning-effort').locator('option:checked')).toHaveText('Medium (suggested)');
    // On a wide screen a row stays one line high.
    expect(await dialog.getByTestId('command-model-reasoning-try').evaluate((el) => (el as HTMLElement).offsetTop - (el.previousElementSibling as HTMLElement).offsetTop)).toBeLessThan(10);

    // The picker holds every model of every connected subscription, grouped, and can be searched with the keyboard.
    await dialog.getByTestId('command-model-utility-picker').click();
    const list = dialog.getByRole('listbox', { name: 'Everyday model' });
    await expect(list.getByRole('option')).toHaveCount(63);
    await expect(list.getByRole('group', { name: /ChatGPT/ })).toBeVisible();
    await expect(list.getByRole('group', { name: /Cursor/ })).toBeVisible();
    await dialog.getByRole('combobox', { name: 'Search everyday models' }).fill('opus');
    await expect(list.getByRole('option')).toHaveCount(2);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(list).toBeHidden();
    await expect(dialog.getByTestId('command-model-utility-picker')).toContainText('claude-opus-5-5');
    await expect(kind('utility')).not.toContainText('Suggested');

    await dialog.getByTestId('command-model-utility-effort').selectOption('high');
    await dialog.getByTestId('command-model-utility-try').click();
    await expect(dialog.getByTestId('command-model-utility-result')).toContainText('Hello from claude-opus-5-5.');
    await expect(dialog.getByTestId('command-model-utility-result')).toContainText('First word in 0.4 s');
    expect(await page.evaluate(() => (window as unknown as { __fakeSubscriptionCalls: string[] }).__fakeSubscriptionCalls)).toEqual([
      'prompt:claude-opus-5-5:high',
    ]);

    // Escape closes the list first, then the screen.
    await dialog.getByTestId('command-model-voice-picker').click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('command-model-voice-picker')).toBeFocused();

    // The choice is still there after a reload.
    const reopened = await openAiModels(page);
    await expect(reopened.getByTestId('command-model-utility-picker')).toContainText('claude-opus-5-5');
    await expect(reopened.getByTestId('command-model-utility-effort')).toHaveValue('high');
    expect(errors).toEqual([]);
  });

  test('a reply to "Try it" never shows under a different model', async ({ page }) => {
    await installFakeSubscriptions(page, [fakeInfo('cursor', 'ready', CURSOR)], { promptMs: 700 });
    const dialog = await openAiModels(page);
    const result = dialog.getByTestId('command-model-utility-result');

    await dialog.getByTestId('command-model-utility-try').click(); // asks gemini-4-neon
    await dialog.getByTestId('command-model-utility-picker').click();
    await dialog.getByRole('combobox', { name: 'Search everyday models' }).fill('opus-5-6');
    await page.keyboard.press('Enter');
    await expect(dialog.getByTestId('command-model-utility-picker')).toContainText('claude-opus-5-6');
    await page.waitForTimeout(1000); // the first reply has come back by now
    await expect(result).not.toContainText('Hello');
    const calls = () => page.evaluate(() => (window as unknown as { __fakeSubscriptionCalls: string[] }).__fakeSubscriptionCalls);
    expect(await calls()).toEqual(['prompt:gemini-4-neon:', 'cancel:one']);

    await dialog.getByTestId('command-model-utility-try').click();
    await expect(result).toContainText('Hello from claude-opus-5-6.');

    // Closing the screen stops a test that is still running.
    await dialog.getByTestId('command-model-voice-try').click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect.poll(async () => (await calls()).filter((c) => c.startsWith('cancel')).length).toBe(2);
  });

  test('the keyboard never gets lost: Tab stays inside, Escape always works, focus goes back', async ({ page }) => {
    await installFakeSubscriptions(
      page,
      [fakeInfo('claude', 'available'), fakeInfo('cursor', 'ready', CURSOR)],
      { slow: { claude: 1500 }, catalog: { claude: [{ id: 'claude-sonnet-5-6', name: 'claude-sonnet-5-6' }] } },
    );
    const dialog = await openAiModels(page);
    const focusInside = () => page.evaluate(() => !!document.activeElement?.closest('[data-testid="ai-models-dialog"]'));

    for (let i = 0; i < 30; i += 1) await page.keyboard.press('Tab');
    expect(await focusInside()).toBe(true);

    // With the list open, Escape from anywhere in the picker closes the list only.
    await dialog.getByTestId('command-model-voice-picker').click();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByTestId('command-model-voice-picker')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog.getByRole('listbox')).toBeHidden();
    await expect(dialog).toBeVisible();

    // A button that turns busy keeps focus, so Escape still closes the screen.
    const connect = dialog.getByRole('button', { name: 'Connect Claude' });
    await connect.click();
    await expect(dialog.getByTestId('subscription-row-claude')).toContainText('Working…');
    await expect(connect).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    // The tools menu closed when it opened this screen, so focus lands on the header button that leads back to it.
    await expect(page.getByTestId('hud-trip-btn')).toBeFocused();
  });

  test('a model without a name is left out and nothing breaks', async ({ page }) => {
    const errors = watchErrors(page);
    const odd = fakeInfo('chatgpt', 'ready', CHATGPT);
    odd.models.push({ id: 'nameless' } as never, null as never);
    await installFakeSubscriptions(page, [odd]);
    await page.addInitScript(() => localStorage.setItem('oasis-command-models', JSON.stringify({ voice: { subscription: 'claude', modelId: 'claude-haiku-5-5' } })));
    const dialog = await openAiModels(page);
    await expect(dialog.getByTestId('subscription-row-chatgpt')).toContainText('Ready · 3 models');
    await dialog.getByTestId('command-model-reasoning-picker').click();
    await expect(dialog.getByRole('listbox').getByRole('option')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(dialog.getByTestId('command-model-voice')).toContainText("isn't available right now");

    // With nothing connected, a saved pick says why it isn't used.
    await dialog.getByRole('button', { name: 'Disconnect ChatGPT' }).click();
    await expect(dialog.getByTestId('command-model-voice-note')).toContainText("isn't connected right now");
    expect(errors).toEqual([]);
  });

  test('a connected subscription that is still loading says so, and Connect follows Add connector', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('oasis-command-models', JSON.stringify({ voice: { subscription: 'chatgpt', modelId: 'gpt-5.6-luna' } })));
    await installFakeSubscriptions(
      page,
      [fakeInfo('claude', 'needs_connector'), fakeInfo('chatgpt', 'available', [], { connected: true })],
      { slow: { chatgpt: 2500 }, catalog: { chatgpt: CHATGPT.map((id) => ({ id, name: id })) } },
    );
    const dialog = await openAiModels(page);
    const row = dialog.getByTestId('subscription-row-chatgpt');

    // The first seconds of every launch: connected, models not in yet.
    await expect(row).toContainText('Checking…');
    await expect(row.getByRole('button')).toHaveCount(0);
    await expect(dialog.getByTestId('command-model-voice-note')).toContainText('Checking your subscription');
    await expect(dialog.getByTestId('command-model-voice')).not.toContainText("isn't connected");

    await expect(row).toContainText('Ready · 3 models');
    await expect(dialog.getByTestId('command-model-voice-picker')).toContainText('gpt-5.6-luna');

    // Adding a connector and connecting are two clicks: the row offers Connect as soon as the download is done.
    await dialog.getByRole('button', { name: 'Add connector Claude' }).click();
    await expect(dialog.getByRole('button', { name: 'Connect Claude' })).toBeVisible();
    await expect(dialog.getByTestId('subscription-row-claude')).toContainText('Found on this Mac');
  });

  test('it steps aside for an approval, export and the group mediator, and leaves focus to them', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('lod-badge')).toBeVisible();
    const open = async () => {
      await openTools(page);
      await page.getByTestId('intel-provider-hub-btn').click();
      await expect(page.getByTestId('ai-models-dialog')).toBeVisible();
    };
    const dialog = page.getByTestId('ai-models-dialog');
    const tripButtonFocused = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'hud-trip-btn');

    // Voice commands still arrive while this screen is up. The voice bar's own box stands in for the microphone.
    await openTools(page);
    await page.getByTestId('intel-voice-huddle-btn').click();
    const say = async (words: string) => {
      await page.evaluate((text) => {
        const input = document.querySelector<HTMLTextAreaElement>('[aria-label="Type a command or question"]')!;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }, words);
      // A second step, so React has the words before the form is sent.
      await page.evaluate(() => document.querySelector<HTMLTextAreaElement>('[aria-label="Type a command or question"]')!.form!.requestSubmit());
    };

    await open();
    await say('open export');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Close export modal' })).toBeVisible();
    expect(await tripButtonFocused()).toBe(false);
    await page.getByRole('button', { name: 'Close export modal' }).click();

    await open();
    await say('open mediator');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Close group mediator' })).toBeVisible();
    await page.getByRole('button', { name: 'Close group mediator' }).click();

    // An approval: a card's closest view stays behind this screen, and its booking button is pressed from there.
    await page.reload();
    await expect(page.getByTestId('lod-badge')).toBeVisible();
    const cardId = await page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="spatial-world"] > [data-item-id]')];
      const inView = cards.find((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= 120 && r.right <= window.innerWidth - 120 && r.top >= 130 && r.bottom <= window.innerHeight - 160 && r.width >= 90 && r.height >= 70;
      });
      return (inView ?? cards[0]).getAttribute('data-item-id');
    });
    await page.locator(`[data-item-id="${cardId}"]`).click();
    await expect(page.getByTestId('lod3-workbench')).toBeVisible();
    // The closest view covers the header, so the way to this screen is pressed without the mouse.
    for (const id of ['hud-trip-btn', 'open-tools-btn', 'intel-provider-hub-btn']) await page.getByTestId(id).dispatchEvent('click');
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      const book = [...document.querySelectorAll<HTMLElement>('[data-testid="lod3-workbench"] button')].find((b) => b.textContent?.includes('Review and book'));
      book!.click();
    });
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('tier3-approval-modal')).toBeVisible();
    expect(await tripButtonFocused()).toBe(false);
    await page.getByRole('button', { name: 'Close Tier 3 checkout modal' }).click(); // reachable, so nothing covers it
    await expect(page.getByTestId('tier3-approval-modal')).toBeHidden();
  });

  test('right after launch every row is checked on its own before it offers anything', async ({ page }) => {
    await installFakeSubscriptions(
      page,
      [fakeInfo('claude', 'needs_connector'), fakeInfo('chatgpt', 'ready', CHATGPT), fakeInfo('grok', 'not_installed')],
      { starting: true, slow: { claude: 2500, chatgpt: 2500, grok: 2500 } },
    );
    const dialog = await openAiModels(page);

    // The Mac app is still looking: no "Found on this Mac", no button, and no advice to connect something.
    for (const id of ['claude', 'chatgpt', 'grok']) {
      const row = dialog.getByTestId(`subscription-row-${id}`);
      await expect(row).toContainText('Checking…');
      await expect(row).not.toContainText('Found on this Mac');
      await expect(row.getByRole('button')).toHaveCount(0);
    }
    await expect(dialog.getByTestId('ai-models-kinds')).toContainText('Oasis is checking your subscriptions');
    await expect(dialog.getByTestId('ai-models-kinds')).not.toContainText('Connect a subscription');

    // Each row then shows what was really found, connected or not.
    await expect(dialog.getByRole('button', { name: 'Add connector Claude' })).toBeVisible();
    await expect(dialog.getByTestId('subscription-row-chatgpt')).toContainText('Ready · 3 models');
    await expect(dialog.getByTestId('subscription-row-grok')).toContainText("isn't on this Mac");
    await expect(dialog.getByTestId('ai-models-kinds')).not.toContainText('Oasis is checking');
  });
});
