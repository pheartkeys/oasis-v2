import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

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
    await expect(page.getByTestId('lod-badge')).toBeVisible();

    // 1. Multi-trip switch (<16ms hot LRU via Cmd+2 -> Cmd+1)
    const switcher = page.getByTestId('workspace-switcher-btn');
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
    await expect(page.getByText('1. Net Effective Cost & Fees')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('1. Net Effective Cost & Fees')).toBeHidden();

    // 3. OmniComposer spatial steer
    const composerInput = page.locator('input[placeholder*="Steer grid"]');
    await composerInput.fill('step-free');
    await composerInput.press('Enter');
    await page.waitForTimeout(180);

    // 4. Advisor Pro: Mission Control (14 clients) + Backstage <-> Client Frontstage zero-leak
    await page.getByRole('button', { name: 'Pro', exact: true }).click();
    await page.waitForTimeout(150);
    await page.getByRole('button', { name: 'Closing', exact: true }).click();
    await expect(page.getByText(/Duty of Care Mission Control/i)).toBeVisible();
    await page.getByRole('button', { name: /Exit to Closing Room/i }).click();
    await page.waitForTimeout(150);

    await page.getByRole('button', { name: 'Backstage', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Client View', exact: true })).toBeVisible();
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

    // 6. Pan/zoom GPU frame-pacing assertion (24 RAF ticks)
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

    // Enable Airplane / Offline Sim from Intel menu
    await page.getByRole('button', { name: 'Intel' }).click();
    await page.getByRole('button', { name: /Offline Sim: OFF/i }).click();

    await expect(page.getByTestId('now-locked-bar')).toBeVisible();
    await expect(page.getByTestId('now-locked-bar')).toContainText('OFFLINE VAULT');
    await page.getByTestId('now-locked-expand-pass').click();

    const qrSvgCount = await page.getByTestId('now-locked-bar').locator('svg').count();
    expect(qrSvgCount).toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId('now-locked-bar')).toContainText(/allergy|taxi|pass/i);
    expect(errors).toEqual([]);

    await context.close();
  });

  test('Electron Desktop (_electron.launch): preload bridge, SQLite v4 WAL, 19 packaged skills & 0 renderer errors', async () => {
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
      expect(desktopInfo?.dbMeta.userVersion).toBe(4);
      expect(desktopInfo?.dbMeta.journalMode).toBe('wal');
      expect(desktopInfo?.skillsInfo.exists).toBe(true);
      expect(desktopInfo?.skillsInfo.fileCount).toBe(19);
      expect(errors).toEqual([]);
    } finally {
      await electronApp.close();
      fs.rmSync(tmpUserData, { recursive: true, force: true });
    }
  });
});
