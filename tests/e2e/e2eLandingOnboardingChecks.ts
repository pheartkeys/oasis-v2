import { expect, type Page } from '@playwright/test';
import { openTools } from './e2ePanel';

/**
 * Layer 11 Playwright E2E checks called from `oasis-flows.spec.ts`:
 *  1. Landing page (`/?view=landing`) with 4 primary CTAs
 *  2. Download panel reveal & Partner inquiry modal submission receipt
 *  3. Privacy Policy, Terms of Service & Opt-In Consent Center routes
 *  4. Revoke All Optional updates audit log & suppresses commercial cards on canvas
 *  5. Onboarding Wizard Steps 1–4 -> interactive in-canvas gesture tour completion
 */
export async function runLayer11LandingAndOnboardingE2e(page: Page): Promise<void> {
  // 1. Public Landing Page & 4 primary CTAs
  await page.goto('/?view=landing');
  await expect(page.getByTestId('landing-page')).toBeVisible();
  for (const ctaId of ['landing-cta-signup', 'landing-cta-signin', 'landing-cta-download', 'landing-cta-partner']) {
    await expect(page.getByTestId(ctaId)).toBeVisible();
  }

  // 2. Download panel & Partner inquiry modal receipt
  await page.getByTestId('landing-cta-download').click();
  await expect(page.getByTestId('landing-download-panel')).toBeVisible();
  await page.getByTestId('landing-cta-partner').click();
  const partnerModal = page.getByTestId('partner-inquiry-modal');
  await expect(partnerModal).toBeVisible();
  const emailInput = partnerModal.locator('input[type="email"]').first();
  if ((await emailInput.count()) > 0) await emailInput.fill('partners@oasis-club.example');
  const textInputs = partnerModal.locator('input[type="text"], input:not([type])');
  for (let i = 0; i < (await textInputs.count()); i += 1) {
    const field = textInputs.nth(i);
    if ((await field.isVisible()) && !(await field.inputValue())) {
      await field.fill(i === 0 ? 'Pacific Club Partner' : 'Jordan Lee');
    }
  }
  const notes = partnerModal.locator('textarea').first();
  if ((await notes.count()) > 0) await notes.fill('Exploring Oasis v2 cartridge onboarding.');
  await partnerModal.locator('button[type="submit"]').or(partnerModal.getByRole('button', { name: /submit|send/i })).first().click();
  await expect(page.getByTestId('partner-inquiry-receipt')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(partnerModal).toBeHidden();

  // 3. Privacy Policy, Terms of Service & Opt-In Consent Center
  await page.getByTestId('landing-link-privacy').click();
  await expect(page.getByTestId('privacy-page')).toBeVisible();
  await page
    .getByTestId('landing-link-terms')
    .or(page.getByRole('link', { name: /^Terms/i }))
    .or(page.getByRole('button', { name: /^Terms/i }))
    .first()
    .click();
  await expect(page.getByTestId('terms-page')).toBeVisible();
  await page
    .getByTestId('landing-link-consent')
    .or(page.getByRole('link', { name: /Opt-In Consent Center|Consent Center/i }))
    .or(page.getByRole('button', { name: /Opt-In Consent Center|Consent Center/i }))
    .first()
    .click();
  await expect(page.getByTestId('consent-center-page')).toBeVisible();

  // 4. Revoke All Optional -> timestamped audit entry + 0 commercial cards on canvas
  await page.getByTestId('consent-revoke-all-btn').click();
  await expect(page.getByTestId('consent-audit-log')).toContainText(/\d{4}-\d{2}-\d{2}T/);
  const backToCanvas = page
    .getByRole('button', { name: /Enter Canvas|Back to Canvas|Return to Canvas/i })
    .or(page.getByRole('link', { name: /Enter Canvas|Back to Canvas|Return to Canvas/i }))
    .first();
  if ((await backToCanvas.count()) > 0 && (await backToCanvas.isVisible())) await backToCanvas.click();
  else await page.goto('/');
  await expect(page.getByTestId('lod-badge')).toBeVisible();
  await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();
  await expect(page.getByTestId('sponsored-card-badge')).toHaveCount(0);

  // 5. Onboarding Wizard Steps 1–4 -> Interactive Gesture Tour -> finish cleanly
  await openTools(page);
  await page.getByTestId('intel-onboarding-tour-btn').click();
  const nextBtn = page.getByRole('button', { name: /Next|Continue/i }).first();
  for (let step = 1; step < 4 && !(await page.getByTestId('wizard-launch-tour-btn').isVisible()); step += 1) {
    await nextBtn.click();
  }
  await page.getByTestId('wizard-launch-tour-btn').click();
  const tour = page.getByTestId('interactive-gesture-tour');
  await expect(tour).toBeVisible();
  const skipTourStep = tour.getByRole('button', { name: /Skip|Finish|Done|Complete/i }).first();
  for (let i = 0; i < 8 && (await tour.isVisible()); i += 1) await skipTourStep.click();
  await expect(tour).toBeHidden();
  await page.waitForTimeout(180);
}
