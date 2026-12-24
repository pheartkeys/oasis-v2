import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

const KILL_AFTER_MS = 2_000;
/** Every group Oasis started that may still have something running in it. */
const live = new Set<number>();

function signal(pid: number, name: NodeJS.Signals): void {
  try {
    process.kill(-pid, name);
  } catch {
    // Already gone.
  }
}

function end(pid: number): void {
  signal(pid, 'SIGKILL');
  live.delete(pid);
}

function stop(pid: number): void {
  signal(pid, 'SIGTERM');
  setTimeout(() => end(pid), KILL_AFTER_MS).unref();
}

process.once('exit', () => live.forEach(end));

/** Starts a program in a process group of its own, so the helpers it starts can be stopped with it. */
export function spawnGroup(
  command: string,
  args: string[],
  options: { env: Record<string, string>; cwd?: string },
): ChildProcessWithoutNullStreams {
  const child = spawn(command, args, { ...options, stdio: 'pipe', detached: true, windowsHide: true });
  child.stdin.on('error', () => undefined); // The exit event reports it.
  if (child.pid) live.add(child.pid);
  return child;
}

/** Ends whatever is left of a group, at once. */
export function endGroup(child: ChildProcessWithoutNullStreams): void {
  if (child.pid && live.has(child.pid)) end(child.pid);
}

/** Asks a group to stop, and ends it after two seconds or when Oasis exits. */
export function stopGroup(child: ChildProcessWithoutNullStreams): void {
  if (child.pid && live.has(child.pid)) stop(child.pid);
}

export function stopAllGroups(): void {
  live.forEach(stop);
}
