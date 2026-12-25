import fs from 'node:fs';
import path from 'node:path';
import type { CliCommandRunner } from '../ai/providerDrivers';
import type { Connector } from './programs';

const INSTALL_MS = 5 * 60_000;

/** Whether npm left exactly this package, with its program inside it. */
function isExactly({ bin, name, version }: Connector, dir: string): boolean {
  const folder = path.join(dir, 'node_modules', name);
  const found = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')) as { name?: unknown; version?: unknown };
  const program = fs.realpathSync(path.join(dir, 'node_modules/.bin', bin));
  return found.name === name && found.version === version && program.startsWith(fs.realpathSync(folder) + path.sep);
}

/** Downloads a connector next to where it belongs, and moves it there only once it is complete and the right one. */
export async function downloadConnector(
  connector: Connector,
  where: { root: string; target: string; npm: string; env: Record<string, string>; runner: CliCommandRunner },
): Promise<boolean> {
  const { root, target, npm, env, runner } = where;
  const staging = path.join(root, 'staging');
  try {
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true, mode: 0o700 });
    const run = await runner(
      npm,
      [
        'install',
        ...['--prefix', staging],
        ...['--registry', 'https://registry.npmjs.org'],
        ...['--cache', path.join(root, 'npm-cache')],
        // Files that aren't there: npm's own settings on this computer could point a package somewhere else, even with
        // the registry above, or hold the person's npm token.
        ...['--userconfig', path.join(staging, 'npmrc')],
        ...['--globalconfig', path.join(staging, 'npmrc-global')],
        ...['--ignore-scripts', '--no-audit', '--no-fund'],
        `${connector.name}@${connector.version}`,
      ],
      { env, cwd: staging, timeoutMs: INSTALL_MS },
    );
    if (!run.ok || !isExactly(connector, staging)) return false;
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staging, target);
    return true;
  } catch {
    return false; // Something is missing, or the disk is full.
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}
