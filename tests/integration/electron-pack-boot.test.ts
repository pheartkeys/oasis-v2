import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LATEST_SQLITE_SCHEMA_VERSION } from '../../apps/desktop-electron/src';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP_BINARY = path.join(ROOT_DIR, 'release/mac-arm64/Oasis.app/Contents/MacOS/Oasis');

describe('Day-1 macOS Oasis.app Packaging & 5s Smoke Boot (cwd: /tmp)', () => {
  it(
    'packs Oasis.app and boots cleanly from /tmp with node:sqlite migrations, 26 extraResources skills, and 0 renderer errors',
    async () => {
      if (process.platform !== 'darwin') {
        return;
      }

      if (!fs.existsSync(APP_BINARY)) {
        execFileSync('npm', ['run', 'pack:mac'], {
          cwd: ROOT_DIR,
          stdio: 'pipe',
          timeout: 120_000,
        });
      }
      expect(fs.existsSync(APP_BINARY)).toBe(true);

      const smokeUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-v2-app-smoke-'));
      let stdout = '';
      let stderr = '';

      try {
        const exitCode = await new Promise<number | null>((resolve, reject) => {
          const child = spawn(APP_BINARY, [], {
            cwd: '/tmp',
            env: {
              ...process.env,
              OASIS_SMOKE_TEST: '1',
              OASIS_SMOKE_USER_DATA: smokeUserData,
            },
            stdio: ['ignore', 'pipe', 'pipe'],
          });

          const timer = setTimeout(() => {
            child.kill('SIGKILL');
            reject(new Error(`Oasis.app smoke boot timed out (>15s)\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`));
          }, 15_000);

          child.stdout.on('data', (chunk) => {
            stdout += String(chunk);
          });
          child.stderr.on('data', (chunk) => {
            stderr += String(chunk);
          });
          child.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
          child.on('exit', (code) => {
            clearTimeout(timer);
            resolve(code);
          });
        });

        expect(exitCode, `Non-zero exit.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`).toBe(0);
        expect(stdout).toContain('[OASIS_SMOKE] sqlite_ready=');
        expect(stdout).toContain(`user_version=${LATEST_SQLITE_SCHEMA_VERSION}`);
        expect(stdout).toContain('journal_mode=wal');
        expect(stdout).toContain('[OASIS_SMOKE] skills_root=');
        expect(stdout).toContain('exists=true files=26');
        expect(stdout).toContain('[OASIS_SMOKE] did-finish-load');

        expect(stderr).not.toContain('Dynamic require');
        expect(stderr).not.toContain('SecurityError');
        expect(stderr).not.toContain('[OASIS_RENDERER_ERROR]');
      } finally {
        fs.rmSync(smokeUserData, { recursive: true, force: true });
      }
    },
    120_000,
  );
});
