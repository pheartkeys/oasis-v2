import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ByosProviderId } from '@oasis/shared';

export const MAX_ACCOUNTS_PER_PROVIDER = 100;

export const PROVIDER_HOME_ENV_VAR: Record<ByosProviderId, string> = {
  claude: 'CLAUDE_CONFIG_DIR',
  codex: 'CODEX_HOME',
  antigravity: 'GEMINI_HOME',
  grok: 'GROK_HOME',
  local_http: 'OASIS_LOCAL_HTTP_HOME',
};

const SCRUBBED_ENV_PATTERNS: readonly RegExp[] = [
  /^CLAUDECODE$/,
  /^CLAUDE_CODE_SESSION_/,
  /^CLAUDE_CODE_HOST_/,
  /^CLAUDE_BG_/,
];

const ACCOUNT_ID_RE = /^a[0-9a-f]{16}$/;
const LOCKFILE_SKIP_RE = /\.(lock|lck|pid|sock)$/i;

export interface AllocatedAccountHome {
  accountId: string;
  homeDir: string;
  envVarName: string;
}

export interface EphemeralUsageHome {
  tempHomeDir: string;
  cleanup: () => void;
}

function shouldScrubEnvKey(key: string): boolean {
  return SCRUBBED_ENV_PATTERNS.some((re) => re.test(key));
}

/**
 * Builds an isolated child-process environment for a BYOS provider CLI:
 *  - Scrubs `CLAUDECODE`, `CLAUDE_CODE_SESSION_*`, `CLAUDE_CODE_HOST_*`, `CLAUDE_BG_*`
 *  - Injects the provider's isolated home directory env var
 *  - Merges optional decrypted API key overrides
 */
export function buildIsolatedChildEnv(
  provider: ByosProviderId,
  homeDir: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
  apiKeyMap?: Record<string, string>,
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(baseEnv)) {
    if (v === undefined || shouldScrubEnvKey(k)) continue;
    clean[k] = v;
  }

  clean[PROVIDER_HOME_ENV_VAR[provider]] = homeDir;

  if (apiKeyMap) {
    for (const [k, v] of Object.entries(apiKeyMap)) {
      if (typeof v === 'string' && v.length > 0 && !shouldScrubEnvKey(k)) {
        clean[k] = v;
      }
    }
  }
  return clean;
}

/**
 * Creates a `0700` ephemeral temp directory containing symlinks to credential/config files
 * inside `sourceHomeDir`, skipping live lockfiles so `antigravity usage --json` runs safely
 * without mutating active session state.
 */
export function createEphemeralAntigravityUsageHome(sourceHomeDir: string): EphemeralUsageHome {
  const tempHomeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oasis-ag-usage-'));
  fs.chmodSync(tempHomeDir, 0o700);

  if (fs.existsSync(sourceHomeDir)) {
    for (const entry of fs.readdirSync(sourceHomeDir, { withFileTypes: true })) {
      if (LOCKFILE_SKIP_RE.test(entry.name) || entry.name === 'lock' || entry.name === '.lock') {
        continue;
      }
      if (!entry.isFile() && !entry.isDirectory() && !entry.isSymbolicLink()) {
        continue;
      }
      const srcPath = path.join(sourceHomeDir, entry.name);
      const dstPath = path.join(tempHomeDir, entry.name);
      try {
        const linkType = entry.isDirectory() ? 'dir' : 'file';
        fs.symlinkSync(srcPath, dstPath, linkType);
      } catch {
        // Ignore unreadable or vanishing entries in sourceHomeDir
      }
    }
  }

  let cleaned = false;
  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    try {
      fs.rmSync(tempHomeDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  };

  return { tempHomeDir, cleanup };
}

/**
 * Manages strictly isolated `0700` per-account home directories under
 * `<userDataDir>/provider-accounts/a<16-hex>` (max 100 accounts per provider).
 */
export class AccountHomeManager {
  public readonly userDataDir: string;
  public readonly accountsRootDir: string;

  constructor(userDataDir: string) {
    this.userDataDir = path.resolve(userDataDir);
    this.accountsRootDir = path.join(this.userDataDir, 'provider-accounts');
    fs.mkdirSync(this.accountsRootDir, { recursive: true, mode: 0o700 });
    fs.chmodSync(this.accountsRootDir, 0o700);
  }

  public allocateAccountHome(
    provider: ByosProviderId,
    existingCountForProvider = 0,
  ): AllocatedAccountHome {
    if (existingCountForProvider >= MAX_ACCOUNTS_PER_PROVIDER) {
      throw new Error(
        `Provider "${provider}" reached max ${MAX_ACCOUNTS_PER_PROVIDER} isolated accounts`,
      );
    }

    let accountId = '';
    let homeDir = '';
    for (let attempt = 0; attempt < 8; attempt++) {
      accountId = `a${crypto.randomBytes(8).toString('hex')}`;
      homeDir = path.join(this.accountsRootDir, accountId);
      if (!fs.existsSync(homeDir)) break;
    }

    fs.mkdirSync(homeDir, { recursive: true, mode: 0o700 });
    fs.chmodSync(homeDir, 0o700);

    return {
      accountId,
      homeDir,
      envVarName: PROVIDER_HOME_ENV_VAR[provider],
    };
  }

  public ensureAccountHomePermissions(homeDir: string): string {
    const resolved = path.resolve(homeDir);
    fs.mkdirSync(resolved, { recursive: true, mode: 0o700 });
    fs.chmodSync(resolved, 0o700);
    return resolved;
  }

  public removeAccountHome(accountId: string): boolean {
    if (!ACCOUNT_ID_RE.test(accountId)) return false;
    const target = path.resolve(this.accountsRootDir, accountId);
    if (!target.startsWith(`${this.accountsRootDir}${path.sep}`)) return false;
    if (!fs.existsSync(target)) return false;
    fs.rmSync(target, { recursive: true, force: true });
    return true;
  }

  public listAllocatedAccountIds(): string[] {
    if (!fs.existsSync(this.accountsRootDir)) return [];
    return fs
      .readdirSync(this.accountsRootDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && ACCOUNT_ID_RE.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  }

  public buildIsolatedChildEnv(
    provider: ByosProviderId,
    homeDir: string,
    baseEnv: NodeJS.ProcessEnv = process.env,
    apiKeyMap?: Record<string, string>,
  ): Record<string, string> {
    return buildIsolatedChildEnv(provider, homeDir, baseEnv, apiKeyMap);
  }

  public createEphemeralAntigravityUsageHome(sourceHomeDir: string): EphemeralUsageHome {
    return createEphemeralAntigravityUsageHome(sourceHomeDir);
  }
}
