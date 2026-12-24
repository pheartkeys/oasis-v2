import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endGroup, spawnGroup, stopAllGroups, stopGroup } from '../../apps/desktop-electron/src/subscriptions/processGroups';
import { alive, until } from '../fixtures/subscriptionsHarness';

const sh = (script: string) => spawnGroup('/bin/sh', ['-c', script], { env: { PATH: '/usr/bin:/bin' } });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('process groups', () => {
  it('never signals a number again once its program has gone, because it may belong to someone else by then', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const kill = vi.spyOn(process, 'kill');
    const [asked, ended, done] = [sh('sleep 60'), sh('sleep 60'), sh('exit 0')];
    const gone = Promise.all([asked, ended, done].map((child) => once(child, 'exit')));
    stopGroup(asked);
    stopAllGroups(); // Quitting while it is already being stopped.
    endGroup(ended);
    await gone;
    kill.mockClear();
    vi.advanceTimersByTime(10_000);
    for (const child of [asked, ended, done]) {
      stopGroup(child);
      endGroup(child);
    }
    stopAllGroups();
    vi.advanceTimersByTime(10_000);
    expect(kill).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends helpers that stay behind as soon as their program has gone', async () => {
    const child = sh('(trap "" TERM; exec sleep 60) & echo $!; wait');
    const helper = Number((await once(child.stdout, 'data'))[0]);
    await new Promise((r) => setTimeout(r, 100)); // Time to set its trap.
    stopGroup(child);
    await once(child, 'exit');
    await until(() => !alive(helper), 500);
  });

  it('ends a program that ignores the polite request, after two seconds', async () => {
    const child = sh('trap "" TERM; echo ready; while :; do sleep 0.1; done');
    await once(child.stdout, 'data');
    const at = Date.now();
    stopGroup(child);
    await once(child, 'exit');
    expect(Date.now() - at).toBeGreaterThan(1900);
  });
});
