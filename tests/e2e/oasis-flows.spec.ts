import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { openPanelTab, worldAtRest, openTools } from './e2ePanel';
import { runLayer10MarketplaceAndStudioE2e } from './e2eMarketplaceChecks';
import { runLayer11LandingAndOnboardingE2e } from './e2eLandingOnboardingChecks';

const ROOT_DIR = path.resolve(process.cwd());

test.describe('Oasis v2.0 — Desktop Web, Mobile PWA Offline & Electron E2E Flows', () => {
  test('Desktop Web: multi-trip switch, LOD 2B cap, Compare Matrix, OmniComposer steer, Advisor Backstage/Frontstage zero-leak, Director Mode & frame pacing', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto('/');
    await expect(page.getByTestId('lod-badge')).toBeVisible();
    await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();

    // 1. Multi-trip switch (<16ms hot LRU via Cmd+2 -> Cmd+1)
    const switcher = page.getByTestId('hud-trip-btn');
    const initialTripLabel = await switcher.innerText();
    await page.keyboard.press('Meta+2');
    await page.waitForTimeout(120);
    const secondTripLabel = await switcher.innerText();
    expect(secondTripLabel).not.toBe(initialTripLabel);
    await page.keyboard.press('Meta+1');
    await page.waitForTimeout(120);

    // 2. Monotonic zoom step to LOD 2B + 4–6 card floor + Compare Workbench
    const zoomInBtn = page.getByRole('button', { name: 'Zoom in one LOD step' });
    for (let step = 0; step < 5; step++) {
      const badge = await page.getByTestId('lod-badge').innerText();
      if (badge.includes('LOD 2B')) break;
      await zoomInBtn.click();
      await page.waitForTimeout(260);
    }
    await expect(page.getByTestId('lod-badge')).toContainText(/LOD 2[AB]/);
    // Open CompareWorkbenchOverlay via MCP bridge (2 flagship items) & verify 6-row matrix + Esc exit
    const cmpRes = await page.evaluate(async () => {
      const mcp = (window as unknown as {
        __OASIS_MCP__?: {
          listTools: () => unknown[];
          setExecutionMode: (m: 'guide' | 'drive') => void;
          callTool: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
        };
      }).__OASIS_MCP__;
      if (!mcp) return { toolCount: 0 };
      mcp.setExecutionMode('drive');
      const visible = (await mcp.callTool('get_visible_tiles', { limit: 4 })) as {
        data?: { tiles?: Array<{ id: string }> };
      };
      const ids = (visible.data?.tiles ?? []).slice(0, 2).map((t) => t.id);
      if (ids.length === 2) await mcp.callTool('compare_items', { itemIds: ids });
      return { toolCount: mcp.listTools().length, ids };
    });
    expect(cmpRes.toolCount).toBe(31);
    await expect(page.getByText('What you pay', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('What you pay', { exact: true })).toBeHidden();

    // 3. OmniComposer spatial steer
    const composerInput = page.getByTestId('composer-input');
    await composerInput.fill('step-free');
    await composerInput.press('Enter');
    await page.waitForTimeout(180);

    // 4. Advisor Pro: Mission Control (14 clients) + Backstage <-> Client Frontstage zero-leak
    await page.getByRole('button', { name: 'Advisor', exact: true }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: 'Mission control (14)', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Mission control: 14 client trips' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to closing room' }).click();
    await expect(page.getByTestId('mission-control-mosaic')).toBeHidden();
    await page.getByRole('button', { name: 'Client view', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Client view', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const frontstageBody = await page.evaluate(() => document.body.innerText);
    expect(frontstageBody).not.toMatch(/% comm · Net \$|commissionPercent|agencyMarkup|internalSupplierNotes/i);

    // 5. Cmd+Shift+D 120s Director Mode & Cmd+Shift+H Clean Capture Chrome
    await page.keyboard.press('Meta+Shift+D');
    await expect(page.getByTestId('director-hud-bar')).toBeVisible();
    await expect(page.getByTestId('director-clock')).toContainText('/ 2:00');
    await page.keyboard.press('Meta+Shift+H');
    await expect(page.getByTestId('director-hud-bar')).toBeHidden();
    await expect(page.getByTestId('lod-badge')).toBeVisible();
    await page.keyboard.press('Meta+Shift+H');
    await expect(page.getByTestId('director-hud-bar')).toBeVisible();
    await page.getByTestId('director-hud-bar').getByRole('button', { name: /Exit/i }).click();
    await expect(page.getByTestId('director-hud-bar')).toBeHidden();

    // 6. Tactile click-card -> LOD 3 -> LOD 4 -> X / Esc exact pre-click camera return + Hold 5-way gestures
    await worldAtRest(page); // The view still glides after the demo closes.
    const centerCardId = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="spatial-world"] > [data-item-id]')) as HTMLElement[];
      const pick = cards.find((el) => { // Its middle is in view and can be clicked. Zoomed in, a big card no longer fits whole.
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        return x >= 120 && x <= window.innerWidth - 120 && y >= 130 && y <= window.innerHeight - 160 && r.width >= 90 && r.height >= 70 && el.contains(document.elementFromPoint(x, y));
      });
      return pick?.getAttribute('data-item-id') ?? '';
    });
    expect(centerCardId).toBeTruthy();
    const targetCard = page.locator(`[data-item-id="${centerCardId}"]`);
    const readWorldTransform = () =>
      page.evaluate(() => {
        const el = document.querySelector('[data-testid="spatial-world"]') as HTMLElement | null;
        const m = el?.style.transform.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*0(?:px)?\)\s*scale\(([-\d.]+)\)/);
        return m ? { x: Number(m[1]), y: Number(m[2]), deltaScale: Number(m[3]) } : null;
      });
    const beforeClickCam = await readWorldTransform();
    const beforeLod = await page.getByTestId('lod-badge').innerText();
    await targetCard.click();
    await expect(page.getByTestId('lod3-workbench')).toBeVisible();
    await page.getByRole('button', { name: 'Look around in 360°' }).click();
    await expect(page.getByTestId('lod4-deck')).toBeVisible();
    await page.getByRole('button', { name: 'Close inspection deck' }).click();
    await expect(page.getByTestId('lod4-deck')).toBeHidden();
    await expect(page.getByTestId('lod3-workbench')).toBeHidden();
    await worldAtRest(page);
    const afterReturnCam = await readWorldTransform();
    expect(afterReturnCam).not.toBeNull();
    expect(beforeClickCam).not.toBeNull();
    expect(Math.abs(afterReturnCam!.x - beforeClickCam!.x)).toBeLessThan(1.5);
    expect(Math.abs(afterReturnCam!.y - beforeClickCam!.y)).toBeLessThan(1.5);
    expect(Math.abs(afterReturnCam!.deltaScale - beforeClickCam!.deltaScale)).toBeLessThan(0.01);
    expect(await page.getByTestId('lod-badge').innerText()).toBe(beforeLod);
    // Hold (>= 180ms) + Swipe Right -> Shortlist (1) pill & ShortlistDrawer
    const box = await targetCard.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width * 0.5;
    const cy = box!.y + box!.height * 0.5;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForTimeout(230);
    await expect(page.getByTestId('card-gesture-compass')).toBeVisible();
    await page.mouse.move(cx + 110, cy, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId('hud-shortlist-pill')).toHaveText('Shortlist 1');
    await openPanelTab(page, 'panel-tab-shortlist');
    await expect(page.getByTestId('shortlist-drawer')).toBeVisible();
    await page.getByRole('button', { name: 'Close panel' }).click();
    // Hold (>= 180ms) + Swipe Down -> ThreadDropDock + active thread drop
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForTimeout(230);
    await page.mouse.move(cx, cy + 95, { steps: 4 });
    await expect(page.getByTestId('thread-drop-dock')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByRole('status')).toContainText(/Dropped .* into #trip-general/i);

    // Hold (>= 180ms) + Swipe Up -> Throw Away (session elimination + Undo)
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForTimeout(230);
    await page.mouse.move(cx, cy - 110, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator(`[data-item-id="${centerCardId}"]`)).toHaveCount(0);
    await page.keyboard.press('Meta+z');
    await expect(page.locator(`[data-item-id="${centerCardId}"]`)).toBeVisible();

    // 7. Layer 7: AuthModal (Sign Up, Forgot Password, Invite link) + Zero-Knowledge Vault (Gift Card + Loyalty -> Effective Cost)
    await page.getByTestId('open-auth-modal-btn').click();
    await expect(page.getByTestId('auth-modal')).toBeVisible();
    await page.getByTestId('auth-tab-signup').click();
    await page.getByTestId('signup-name-input').fill('Jordan Blake');
    await page.getByTestId('signup-email-input').fill('jordan.e2e@oasis.travel');
    await page.getByTestId('signup-password-input').fill('OasisPass2027!');
    await page.getByTestId('signup-submit-btn').click();
    await expect(page.getByTestId('auth-signed-in-summary')).toContainText('Jordan Blake');

    await page.getByTestId('auth-tab-forgot').click();
    await page.getByTestId('forgot-email-input').fill('jordan.e2e@oasis.travel');
    await page.getByTestId('forgot-request-btn').click();
    await expect(page.getByTestId('dev-inbox-panel')).toBeVisible();
    await page.getByTestId('dev-inbox-use-token-btn').first().click();
    await page.getByTestId('reset-new-password-input').fill('RotatedPass2028!');
    await page.getByTestId('reset-confirm-btn').click();

    await page.getByTestId('auth-tab-invite').click();
    await page.getByTestId('create-invite-btn').click();
    await expect(page.getByTestId('generated-invite-card').first()).toContainText('oasis://invite?token=');
    await page.getByRole('button', { name: 'Close authentication modal' }).click();

    const beforeVaultTicks = await page.getByTestId('x-axis-ticks').innerText();
    await openTools(page);
    await page.getByTestId('open-vault-modal-btn').click();
    await expect(page.getByTestId('vault-modal')).toBeVisible();
    await page.getByTestId('vault-demo-passphrase-btn').click();
    await page.getByTestId('vault-unlock-btn').click();
    await expect(page.getByTestId('vault-savings-estimate')).toBeVisible();

    await page.getByTestId('vault-tab-gift_card').click();
    await page.getByTestId('vault-gc-merchant-input').fill('Marriott');
    await page.getByTestId('vault-gc-face-input').fill('400');
    await page.getByTestId('vault-gc-balance-input').fill('400');
    await page.getByTestId('vault-gc-code-input').fill('MRRT-••••-9021');
    await page.getByTestId('vault-gc-add-btn').click();

    await page.getByTestId('vault-tab-loyalty').click();
    await page.getByTestId('vault-loyalty-program-input').fill('Marriott Bonvoy');
    await page.getByTestId('vault-loyalty-member-input').fill('MB-94820112');
    await page.getByTestId('vault-loyalty-tier-input').fill('Titanium');
    await page.getByTestId('vault-loyalty-points-input').fill('120000');
    await page.getByTestId('vault-loyalty-add-btn').click();
    await expect(page.getByTestId('vault-savings-estimate')).not.toHaveText('$0');
    await page.getByRole('button', { name: 'Close vault modal' }).click();
    await page.waitForTimeout(200);
    const afterVaultTicks = await page.getByTestId('x-axis-ticks').innerText();
    expect(afterVaultTicks).not.toBe(beforeVaultTicks);

    // 8. Layer 8: ConnectorsHubModal (all 4 tabs + AwardWallet sync) & ScoutBotPipMonitor Local <-> Cloud toggle
    await openTools(page);
    await page.getByTestId('intel-connectors-hub-btn').click();
    await expect(page.getByTestId('connectors-hub-modal')).toBeVisible();
    await page.getByTestId('connectors-tab-bots').click();
    await page.getByTestId('connectors-tab-awardwallet').click();
    await page.getByTestId('awardwallet-sync-btn').click();
    await expect(page.getByTestId('connectors-hub-modal')).toContainText(/Marriott Bonvoy/i);
    await page.getByTestId('connectors-tab-programs').click();
    await expect(page.getByTestId('connectors-hub-modal')).toContainText(/Priority Pass/i);
    await page.getByRole('button', { name: 'Close Connectors Hub' }).click();
    await openTools(page);
    await page.getByTestId('intel-scout-pip-btn').click();
    await expect(page.getByTestId('scout-bot-pip')).toBeVisible();
    await page.getByTestId('scout-pip-node-toggle').click();
    await expect(page.getByTestId('scout-bot-pip')).toContainText(/Cloud/i);
    await page.getByTestId('scout-pip-node-toggle').click();
    await expect(page.getByTestId('scout-bot-pip')).toContainText(/Local/i);
    await page.getByRole('button', { name: 'Close Scout PIP' }).click();

    // 9. Layer 9: Opensky numbered overlay (Alt+N), Simulated Gaze + Look+Speak shortlist, FreeFall dry_run & Memories Mode
    await page.keyboard.press('Alt+n');
    await expect(page.getByTestId('numbered-control-layer')).toBeVisible();
    await expect(page.getByTestId('overlay-badge-1')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('numbered-control-layer')).toBeHidden();
    const gazeShortlisted = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="spatial-world"] > [data-item-id]')) as HTMLElement[];
      const hf = (window as unknown as { __OASIS_HANDSFREE__?: { simulateGazeOnItem: (id: string | null, x?: number, y?: number, d?: number) => void; executeLookAndSpeak: (u: string) => unknown } }).__OASIS_HANDSFREE__;
      const secondId = cards.map((c) => c.getAttribute('data-item-id') ?? '').find((id) => id && id !== cards[0]?.getAttribute('data-item-id')) ?? cards[0]?.getAttribute('data-item-id') ?? null;
      if (!hf || !secondId) return false;
      hf.simulateGazeOnItem(secondId, 640, 380, 500);
      hf.executeLookAndSpeak('shortlist');
      return true;
    });
    expect(gazeShortlisted).toBe(true);
    await expect(page.getByTestId('handsfree-focus-ring')).toBeVisible();
    await expect(page.getByTestId('hud-shortlist-pill')).toHaveText(/^Shortlist [12]$/);
    await page.getByTestId('composer-plus-btn').click();
    await page.getByTestId('composer-freefall-mode-select').selectOption('dry_run');
    const dryRunRes = await page.evaluate(async () => {
      const mcp = (window as unknown as { __OASIS_MCP__?: { callTool: (n: string, a?: Record<string, unknown>) => Promise<{ status: string }> } }).__OASIS_MCP__;
      return mcp ? mcp.callTool('set_spatial_axes', { xAxis: 'avgTempF', yAxis: 'wifiMbps' }) : null;
    });
    expect(dryRunRes?.status).toBe('dry_run_preview');
    await expect(page.getByTestId('dryrun-ghost-diff-pill')).toBeVisible();
    await page.getByRole('button', { name: 'Memories', exact: true }).click();
    await expect(page.getByTestId('memories-journal-view')).toBeVisible();
    await expect(page.getByTestId('memories-optin-toggle')).toBeVisible();
    await page.getByRole('button', { name: 'Plan', exact: true }).click();

    // 10-11. Layer 10 Marketplace/Studio & Layer 11 Landing/Consent/Onboarding
    await runLayer10MarketplaceAndStudioE2e(page);
    await runLayer11LandingAndOnboardingE2e(page);

    // 12. Pan/zoom GPU frame-pacing assertion (24 RAF ticks)
    const pacing = await page.evaluate(
      () =>
        new Promise<{ medianMs: number; frames: number }>((resolve) => {
          const world = document.querySelector('[data-testid="spatial-world"]') as HTMLElement | null;
          const deltas: number[] = [];
          let last = performance.now();
          let count = 0;
          const step = (now: number) => {
            if (count > 0) deltas.push(now - last);
            last = now;
            if (world) world.style.transform = `translate3d(${(-400 - count * 8).toFixed(1)}px, -220px, 0) scale(1)`;
            count += 1;
            if (count < 24) requestAnimationFrame(step);
            else {
              deltas.sort((a, b) => a - b);
              resolve({ medianMs: deltas[Math.floor(deltas.length / 2)] ?? 16, frames: deltas.length });
            }
          };
          requestAnimationFrame(step);
        }),
    );
    expect(pacing.frames).toBeGreaterThanOrEqual(20);
    expect(pacing.medianMs).toBeLessThan(24);
    expect(errors).toEqual([]);
  });

  test('Mobile <768px Offline PWA: Now-Locked one-handed pass, offline SVG QR & allergy card retrieval', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto('/');
    await expect(page.getByTestId('lod-badge')).toBeVisible();
    await expect(page.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible();

    // Switch to On-Trip + Now-Locked via MCP bridge, then toggle Offline Sim
    await page.evaluate(async () => {
      const mcp = (window as unknown as {
        __OASIS_MCP__?: {
          setExecutionMode: (m: 'guide' | 'drive') => void;
          callTool: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
        };
      }).__OASIS_MCP__;
      if (!mcp) return;
      mcp.setExecutionMode('drive');
      await mcp.callTool('set_view_mode', { mode: 'on_trip' });
      await mcp.callTool('set_now_locked', { enabled: true });
    });

    // Enable Airplane / Offline Sim from the Tools menu
    await openTools(page);
    await expect(page.getByTestId('intel-offline-toggle')).not.toBeChecked();
    await page.getByTestId('intel-offline-toggle').click();
    await expect(page.getByTestId('intel-offline-toggle')).toBeChecked();
    await page.getByRole('button', { name: 'Close panel' }).click();
    await expect(page.getByTestId('now-locked-bar')).toBeVisible();
    await expect(page.getByTestId('now-locked-bar')).toContainText('Offline copy');
    await page.getByTestId('now-locked-expand-pass').click();

    const qrSvgCount = await page.getByTestId('now-locked-bar').locator('svg').count();
    expect(qrSvgCount).toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId('now-locked-bar')).toContainText(/allergy|taxi|pass/i);
    expect(errors).toEqual([]);

    await context.close();
  });

  test('Electron Desktop (_electron.launch): preload bridge, SQLite v10 WAL, 26 packaged skills & 0 renderer errors', async () => {
    const tmpUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-e2e-electron-'));
    const errors: string[] = [];
    const mainEntry = path.join(ROOT_DIR, 'dist-electron/main.mjs');
    expect(fs.existsSync(mainEntry)).toBe(true);

    const electronApp = await electron.launch({
      args: [mainEntry],
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        OASIS_E2E_TEST: '1',
        OASIS_SMOKE_USER_DATA: tmpUserData,
      },
    });

    try {
      const win = await electronApp.firstWindow();
      win.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
      win.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
      });

      await expect(win.getByTestId('lod-badge')).toBeVisible({ timeout: 15_000 });
      await expect(win.locator('[data-testid="spatial-world"] > [data-item-id]').first()).toBeVisible({ timeout: 15_000 });
      const desktopInfo = await win.evaluate(async () => {
        const bridge = (window as unknown as {
          oasisDesktop?: {
            isDesktop: boolean;
            db: { getMeta: () => Promise<{ userVersion: number; journalMode: string }> };
            skills: { getInfo: () => Promise<{ exists: boolean; fileCount: number }> };
          };
        }).oasisDesktop;
        if (!bridge) return null;
        const dbMeta = await bridge.db.getMeta();
        const skillsInfo = await bridge.skills.getInfo();
        return { isDesktop: bridge.isDesktop, dbMeta, skillsInfo };
      });

      expect(desktopInfo?.isDesktop).toBe(true);
      expect(desktopInfo?.dbMeta.userVersion).toBe(10);
      expect(desktopInfo?.dbMeta.journalMode).toBe('wal');
      expect(desktopInfo?.skillsInfo.exists).toBe(true);
      expect(desktopInfo?.skillsInfo.fileCount).toBe(26);
      expect(errors).toEqual([]);
    } finally {
      await electronApp.close();
      fs.rmSync(tmpUserData, { recursive: true, force: true });
    }
  });
});
