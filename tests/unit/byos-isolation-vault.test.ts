import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AccountHomeManager,
  buildIsolatedChildEnv,
  createEphemeralAntigravityUsageHome,
  MAX_ACCOUNTS_PER_PROVIDER,
} from '../../apps/desktop-electron/src/ai/accountHomeManager';
import { registerAiIpcHandlers } from '../../apps/desktop-electron/src/ai/aiIpcHandlers';
import { PROVIDER_DRIVERS, type CliCommandRunner } from '../../apps/desktop-electron/src/ai/providerDrivers';
import {
  decodeObk1AesGcm,
  encodeObk1AesGcm,
  redactSecretsFromText,
  SecretStorageVault,
  type SafeStorageLike,
} from '../../apps/desktop-electron/src/ai/secretStorage';
import { LoopbackSignInRelay } from '../../apps/desktop-electron/src/ai/signInRelay';

/** Both sides of the app joined: what the page calls arrives at the handlers in the main process. */
const app = vi.hoisted(() => {
  const mainFrame = { url: 'file:///Applications/Oasis.app/dist/index.html#trip' };
  const ownPage = { sender: { mainFrame }, senderFrame: mainFrame as unknown };
  return { page: null as unknown, handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(), ownPage, event: ownPage };
});
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (_name: string, bridge: unknown) => (app.page = bridge) },
  ipcMain: { handle: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => app.handlers.set(channel, fn) },
  ipcRenderer: { invoke: async (channel: string, ...args: unknown[]) => app.handlers.get(channel)!(app.event, ...args), on: vi.fn(), removeListener: vi.fn() },
}));

const APP_FILE = '/Applications/Oasis.app/dist/index.html';
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  app.event = app.ownPage;
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('obk1 AES-256-GCM SecretStorageVault & Redaction', () => {
  it('encodes exact obk1 magic + 12B IV + 16B tag + ciphertext and rejects tampering', () => {
    const key = crypto.randomBytes(32);
    const aad = 'oasis:secret:ANTHROPIC_API_KEY';
    const plaintext = 'sk-ant-api03-super-secret-value-12345';
    const blob = encodeObk1AesGcm(plaintext, key, aad);

    expect(blob.subarray(0, 4).toString('ascii')).toBe('obk1');
    expect(blob.length).toBe(4 + 12 + 16 + Buffer.byteLength(plaintext, 'utf8'));
    expect(decodeObk1AesGcm(blob, key, aad)).toBe(plaintext);

    const badMagic = Buffer.from(blob);
    badMagic[0] = 0x58;
    expect(() => decodeObk1AesGcm(badMagic, key, aad)).toThrow(/magic/i);

    const badTag = Buffer.from(blob);
    badTag[20] ^= 0xff;
    expect(() => decodeObk1AesGcm(badTag, key, aad)).toThrow();

    const badCipher = Buffer.from(blob);
    badCipher[badCipher.length - 1] ^= 0x01;
    expect(() => decodeObk1AesGcm(badCipher, key, aad)).toThrow();
    expect(() => decodeObk1AesGcm(blob, key, 'oasis:secret:OTHER')).toThrow();
  });

  it('persists key/vault with 0600 permissions and supports safeStorage adapter', () => {
    const dir = makeTempDir('oasis-vault-');
    const vault = new SecretStorageVault(dir);
    expect(vault.getBackendMode()).toBe('obk1_aes_256_gcm');

    vault.setSecret('OPENAI_API_KEY', 'sk-proj-testSecretValue987654');
    expect(vault.hasSecret('OPENAI_API_KEY')).toBe(true);
    expect(vault.getSecret('OPENAI_API_KEY')).toBe('sk-proj-testSecretValue987654');
    expect(vault.listSecretIds()).toEqual(['OPENAI_API_KEY']);
    expect(fs.statSync(vault.keyFilePath).mode & 0o777).toBe(0o600);
    expect(fs.statSync(vault.vaultFilePath).mode & 0o777).toBe(0o600);

    const reloaded = new SecretStorageVault(dir);
    expect(reloaded.getSecret('OPENAI_API_KEY')).toBe('sk-proj-testSecretValue987654');
    expect(reloaded.deleteSecret('OPENAI_API_KEY')).toBe(true);
    expect(reloaded.getSecret('OPENAI_API_KEY')).toBeNull();

    const mockAdapter: SafeStorageLike = {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(`SAFE:${s}`, 'utf8'),
      decryptString: (b) => b.toString('utf8').replace(/^SAFE:/, ''),
    };
    const safeVault = new SecretStorageVault(makeTempDir('oasis-safe-'), mockAdapter);
    expect(safeVault.getBackendMode()).toBe('safeStorage');
    safeVault.setSecret('GEMINI_API_KEY', 'AIzaSyFakeKeyForUnitTest123456');
    expect(safeVault.getSecret('GEMINI_API_KEY')).toBe('AIzaSyFakeKeyForUnitTest123456');
  });

  it('saves and removes a secret from the page', async () => {
    const vault = new SecretStorageVault(makeTempDir('oasis-page-'));
    const db = { listProviderAccounts: () => [] } as never;
    const { dispose } = registerAiIpcHandlers({ db, vault, homeManager: {} as never, skillsRoot: makeTempDir('oasis-skills-'), page: APP_FILE });
    await import('../../apps/desktop-electron/src/preload');
    const { ai } = app.page as { ai: { setSecret: (id: string, value: string) => Promise<unknown> } };
    expect(await ai.setSecret('CUSTOM_KEY', 'made-up')).toMatchObject({ ok: true, id: 'CUSTOM_KEY', configured: true });
    expect(vault.getSecret('CUSTOM_KEY')).toBe('made-up');
    expect(await ai.setSecret('CUSTOM_KEY', '')).toMatchObject({ ok: true, configured: false });
    await dispose();
  });

  it('lets no other page or inner frame change a secret or an account', async () => {
    const vault = new SecretStorageVault(makeTempDir('oasis-hostile-'));
    vault.setSecret('KEPT', 'made-up');
    const { dispose } = registerAiIpcHandlers({ db: { listProviderAccounts: () => [] } as never, vault, homeManager: {} as never, skillsRoot: makeTempDir('oasis-skills-'), page: APP_FILE });
    await import('../../apps/desktop-electron/src/preload');
    const { ai } = app.page as { ai: Record<string, (...args: unknown[]) => Promise<unknown>> };
    const { mainFrame } = app.ownPage.sender;
    const elsewhere = { url: 'https://evil.example/Applications/Oasis.app/dist/index.html' };
    for (const event of [
      { sender: { mainFrame: elsewhere }, senderFrame: elsewhere },
      { sender: { mainFrame }, senderFrame: { ...mainFrame } },
      { sender: { mainFrame }, senderFrame: null },
    ]) {
      app.event = event;
      for (const change of [
        () => ai.setSecret('KEPT', 'stolen'),
        () => ai.setSecret('KEPT', ''),
        () => ai.setSecret('PLANTED', 'stolen'),
        () => ai.createAccount({ provider: 'anthropic', label: 'x' }),
        () => ai.removeAccount('x'),
        () => ai.startSignInRelay(),
        () => ai.invokeGovernance({}),
      ]) {
        await expect(change(), String(change)).rejects.toThrow('Not allowed from this page');
      }
    }
    expect(vault.listSecretIds()).toEqual(['KEPT']);
    expect(vault.getSecret('KEPT')).toBe('made-up');
    await dispose();
  });

  it('scrubs API keys, Bearer tokens, env vars, and stored secrets from text', () => {
    const vault = new SecretStorageVault(makeTempDir('oasis-redact-'));
    vault.setSecret('CUSTOM_SUPPLIER_SECRET', 'duffel_live_ultraSecret999');

    const rawLog = [
      'ANTHROPIC_API_KEY=sk-ant-abcdef1234567890',
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      'google=AIzaSyA1B2C3D4E5F6G7H8I9J0',
      'xai=xai-secretToken12345678',
      'DUFFEL_ACCESS_TOKEN=duf_tok_987654321',
      'leak=duffel_live_ultraSecret999',
    ].join(' | ');

    const scrubbed = vault.redactText(rawLog);
    for (const leaked of [
      'sk-ant-abcdef1234567890',
      'eyJhbGciOiJIUzI1NiJ9',
      'AIzaSyA1B2C3D4E5F6G7H8I9J0',
      'xai-secretToken12345678',
      'duf_tok_987654321',
      'duffel_live_ultraSecret999',
    ]) {
      expect(scrubbed).not.toContain(leaked);
    }
    expect(redactSecretsFromText('key=sk-test1234567890', ['custom_tok_abc123'])).toBe('key=[REDACTED_SECRET]');
  });
});

describe('AccountHomeManager isolation & ephemeral Antigravity usage home', () => {
  it('allocates a<16-hex> 0700 homes, enforces <=100/provider, and maps provider env vars', () => {
    const mgr = new AccountHomeManager(makeTempDir('oasis-homes-'));
    const claude = mgr.allocateAccountHome('claude', 0);
    const codex = mgr.allocateAccountHome('codex', 0);
    const ag = mgr.allocateAccountHome('antigravity', 0);
    const grok = mgr.allocateAccountHome('grok', 0);
    const local = mgr.allocateAccountHome('local_http', 0);

    expect(claude.accountId).toMatch(/^a[0-9a-f]{16}$/);
    expect(claude.envVarName).toBe('CLAUDE_CONFIG_DIR');
    expect(codex.envVarName).toBe('CODEX_HOME');
    expect(ag.envVarName).toBe('GEMINI_HOME');
    expect(grok.envVarName).toBe('GROK_HOME');
    expect(local.envVarName).toBe('OASIS_LOCAL_HTTP_HOME');
    expect(fs.statSync(claude.homeDir).mode & 0o777).toBe(0o700);
    expect(() => mgr.allocateAccountHome('claude', MAX_ACCOUNTS_PER_PROVIDER)).toThrow(/100/);
  });

  it('scrubs CLAUDECODE / CLAUDE_CODE_SESSION_* / CLAUDE_CODE_HOST_* / CLAUDE_BG_* from child env', () => {
    const clean = buildIsolatedChildEnv('claude', '/tmp/a0123456789abcdef', {
      PATH: '/usr/bin',
      CLAUDECODE: '1',
      CLAUDE_CODE_SESSION_ID: 'sess-123',
      CLAUDE_CODE_HOST_PORT: '9999',
      CLAUDE_BG_WORKER: 'true',
      SAFE_KEEP: 'yes',
    });
    expect(clean.CLAUDECODE).toBeUndefined();
    expect(clean.CLAUDE_CODE_SESSION_ID).toBeUndefined();
    expect(clean.CLAUDE_CODE_HOST_PORT).toBeUndefined();
    expect(clean.CLAUDE_BG_WORKER).toBeUndefined();
    expect(clean.CLAUDE_CONFIG_DIR).toBe('/tmp/a0123456789abcdef');
    expect(clean.SAFE_KEEP).toBe('yes');
  });

  it('creates 0700 symlinked ephemeral Antigravity usage home skipping lockfiles and cleans up', () => {
    const src = makeTempDir('oasis-ag-src-');
    fs.writeFileSync(path.join(src, 'credentials.json'), '{"token":"ok"}');
    fs.writeFileSync(path.join(src, 'session.lock'), 'locked');

    const eph = createEphemeralAntigravityUsageHome(src);
    expect(fs.statSync(eph.tempHomeDir).mode & 0o777).toBe(0o700);
    expect(fs.lstatSync(path.join(eph.tempHomeDir, 'credentials.json')).isSymbolicLink()).toBe(true);
    expect(fs.existsSync(path.join(eph.tempHomeDir, 'session.lock'))).toBe(false);

    eph.cleanup();
    expect(fs.existsSync(eph.tempHomeDir)).toBe(false);
    expect(fs.existsSync(path.join(src, 'credentials.json'))).toBe(true);
  });
});

describe('BYOS Provider Drivers (5 drivers) & LoopbackSignInRelay', () => {
  it('verifies capability handshakes and protocol launch specs for all 5 drivers', async () => {
    const mockRunner: CliCommandRunner = async (cmd, args) => {
      if (args[0] === '--version') return { ok: true, exitCode: 0, stdout: `${cmd} 2.1.0`, stderr: '' };
      if (args[0] === '--help') {
        return {
          ok: true,
          exitCode: 0,
          stdout: '-p --output-format --model app-server acp --no-auto-update --permission-mode agent stdio serve list run',
          stderr: '',
        };
      }
      return { ok: true, exitCode: 0, stdout: '', stderr: '' };
    };

    for (const id of ['claude', 'codex', 'antigravity', 'grok', 'local_http'] as const) {
      const cap = await PROVIDER_DRIVERS[id].detectCapabilities(mockRunner);
      expect(cap.available).toBe(true);
      expect(cap.supportedFlags.length).toBeGreaterThan(0);
      const usage = PROVIDER_DRIVERS[id].readRateLimits();
      expect(usage.shortWindowRemainingPct).toBe(id === 'local_http' ? 100 : null);
      expect(usage.longWindowRemainingPct).toBe(id === 'local_http' ? 100 : null);
    }

    const claudeSpec = PROVIDER_DRIVERS.claude.buildLaunchSpec({
      homeDir: '/tmp/h-claude',
      modelId: 'claude-opus-4-6',
      prompt: 'Plan Kyoto',
      baseEnv: { CLAUDECODE: '1', CLAUDE_BG_TEST: 'x' },
    });
    expect(claudeSpec.args).toContain('-p');
    expect(claudeSpec.env.CLAUDE_CONFIG_DIR).toBe('/tmp/h-claude');
    expect(claudeSpec.env.CLAUDECODE).toBeUndefined();

    const codexSpec = PROVIDER_DRIVERS.codex.buildLaunchSpec({ homeDir: '/tmp/h-codex', modelId: 'gpt-5-codex' });
    expect([codexSpec.command, ...codexSpec.args]).toEqual(['codex-acp']);
    expect(codexSpec.env.CODEX_HOME).toBe('/tmp/h-codex');

    const agSpec = PROVIDER_DRIVERS.antigravity.buildLaunchSpec({ homeDir: '/tmp/h-ag', modelId: 'gemini-2.5-pro', prompt: 'Audit flights' });
    expect([agSpec.command, ...agSpec.args]).toEqual(['agy', 'acp']);
    expect(agSpec.env.GEMINI_HOME).toBe('/tmp/h-ag');

    const grokSpec = PROVIDER_DRIVERS.grok.buildLaunchSpec({ homeDir: '/tmp/h-grok', modelId: 'grok-4', prompt: 'Compare villas' });
    expect(grokSpec.args).toEqual(['--no-auto-update', '--permission-mode', 'default', 'agent', 'stdio']);
    expect(grokSpec.env.GROK_HOME).toBe('/tmp/h-grok');

    const localSpec = PROVIDER_DRIVERS.local_http.buildLaunchSpec({ homeDir: '/tmp/h-local', modelId: 'qwen-2.5-7b-local' });
    expect(localSpec.endpointUrl).toBe('http://127.0.0.1:11434/v1');
  });

  it('LoopbackSignInRelay accepts matching state and rejects tampered/missing state with HTTP 400', async () => {
    const relay = new LoopbackSignInRelay();
    const { callbackUrl, state, waitForCallback, stop } = await relay.start();
    try {
      expect(callbackUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/oauth\/callback$/);
      expect(state).toMatch(/^[0-9a-f]{64}$/);
      expect((await fetch(`${callbackUrl}?state=tampered_state&code=abc`)).status).toBe(400);
      expect((await fetch(`${callbackUrl}?code=abc`)).status).toBe(400);

      const pending = waitForCallback(5000);
      expect((await fetch(`${callbackUrl}?state=${state}&code=oauth-code-777`)).status).toBe(200);
      const payload = await pending;
      expect(payload.code).toBe('oauth-code-777');
      expect(payload.state).toBe(state);
    } finally {
      await stop();
    }
  });
});
