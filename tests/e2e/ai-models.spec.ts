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
    await dialog.getByRole('button', { name: 'Diagnostics', exact: true }).click();
    await dialog.getByRole('button', { name: 'Routing steps', exact: true }).click();
    await dialog.getByRole('button', { name: 'Priorities', exact: true }).click();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // The message box's + menu opens the same screen.
    await page.getByTestId('composer-plus-btn').click();
    await page.getByRole('button', { name: 'AI models and keys' }).click();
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
      { catalog: { chatgpt: CHATGPT.map((id) => ({ id, name: id })) }, failing: ['gemini'] },
    );
    const dialog = await openAiModels(page);
    const row = (id: string) => dialog.getByTestId(`subscription-row-${id}`);

    await expect(row('cursor')).toContainText('Ready · 60 models');
    await expect(row('grok')).toContainText("Grok isn't on this Mac");
    await expect(row('claude')).toContainText('downloads @agentclientprotocol/claude-agent-acp 0.119.2 from npm (registry.npmjs.org)');
    await expect(row('claude').getByRole('button', { name: 'Add connector Claude' })).toBeVisible();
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
    await expect(dialog.getByTestId('command-model-utility-result')).toContainText('Hello! Ready when you are.');
    await expect(dialog.getByTestId('command-model-utility-result')).toContainText('First word in 0.4 s');
    expect(await page.evaluate(() => (window as unknown as { __fakeSubscriptionCalls: string[] }).__fakeSubscriptionCalls)).toEqual([
      'prompt:claude-opus-5-5[context=300k,effort=medium,fast=false]:high',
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
});
