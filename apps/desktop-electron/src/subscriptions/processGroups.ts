import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

const KILL_AFTER_MS = 2_000;

/**
 * The groups that are ours, with the timer that ends the ones asked to stop. A group is known by its main program's
 * number, and macOS may give that to someone else's program once ours has gone. So a group leaves this list the moment
 * its main program exits, and nothing outside the list is ever signalled.
 */
const ours = new Map<ChildProcessWithoutNullStreams, NodeJS.Timeout | undefined>();

function signal(child: ChildProcessWithoutNullStreams, name: NodeJS.Signals): void {
  try {
    if (child.pid) process.kill(-child.pid, name);
  } catch {
    // Nothing left in it.
  }
}

/** Starts a program in a process group of its own, so the helpers it starts can be stopped with it. */
export function spawnGroup(
  command: string,
  args: string[],
  options: { env: Record<string, string>; cwd?: string },
): ChildProcessWithoutNullStreams {
  const child = spawn(command, args, { ...options, stdio: 'pipe', detached: true, windowsHide: true });
  child.stdin.on('error', () => undefined); // The exit event reports it.
  if (child.pid) {
    ours.set(child, undefined);
    child.once('exit', () => endGroup(child)); // Helpers left behind go now: later the number may not be ours.
  }
  return child;
}

/** Ends whatever is left of a group, at once. */
export function endGroup(child: ChildProcessWithoutNullStreams): void {
  if (!ours.has(child)) return;
  clearTimeout(ours.get(child));
  ours.delete(child);
  signal(child, 'SIGKILL');
}

/** Asks a group to stop, and ends it after two seconds or when Oasis exits. */
export function stopGroup(child: ChildProcessWithoutNullStreams): void {
  if (!ours.has(child) || ours.get(child)) return;
  signal(child, 'SIGTERM');
  ours.set(child, setTimeout(() => endGroup(child), KILL_AFTER_MS).unref());
}

export function stopAllGroups(): void {
  for (const child of [...ours.keys()]) stopGroup(child);
}

process.once('exit', () => [...ours.keys()].forEach(endGroup));
