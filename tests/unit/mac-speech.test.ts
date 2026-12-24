// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerSpeechIpcHandlers } from '../../apps/desktop-electron/src/speech/speechIpcHandlers';
import { useListening } from '../../apps/web-pwa/src/components/layer5/useListening';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fakeChild() {
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough(), kill: vi.fn() });
  return child;
}

function setupMain(helperPath = process.execPath) {
  const handlers: Record<string, (ev: unknown, arg?: unknown) => any> = {};
  const app = new EventEmitter();
  const children: ReturnType<typeof fakeChild>[] = [];
  const spawn = vi.fn(() => {
    const c = fakeChild();
    children.push(c);
    return c;
  });
  const sent: unknown[] = [];
  const sender = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    send: (_channel: string, payload: unknown) => sent.push(payload),
  });
  registerSpeechIpcHandlers({
    ipcMain: { handle: (name, fn) => void (handlers[name] = fn as (ev: unknown, arg?: unknown) => any) },
    app: app as never,
    helperPath,
    spawn: spawn as never,
  });
  const call = (name: string, arg?: unknown) => handlers[`oasis:speech:${name}`]({ sender }, arg);
  return { call, spawn, children, sent, sender, app };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('speech handlers in the Mac app', () => {
  it('joins split lines and forwards only well-formed messages', async () => {
    const m = setupMain();
    expect(await m.call('start', 'en-US')).toEqual({ ok: true });
    expect(m.spawn).toHaveBeenCalledWith(process.execPath, ['--locale', 'en-US'], expect.anything());
    const out = m.children[0].stdout;
    out.write('{"type":"ready","onDevice":true}\n{"type":"par');
    out.write('tial","text":"show"}\nnoise\n{"type":"other"}\n{"type":"final","text":"show the map"}\n');
    m.children[0].emit('close');
    await tick();
    expect(m.sent).toEqual([
      { type: 'ready', onDevice: true },
      { type: 'partial', text: 'show' },
      { type: 'final', text: 'show the map' },
    ]);
  });

  it('refuses a bad locale and a missing helper without starting anything', async () => {
    const m = setupMain();
    for (const bad of ['--file', 'en US', '', 7, undefined]) {
      expect(await m.call('start', bad)).toEqual({ ok: false, code: 'unavailable' });
    }
    expect(m.spawn).not.toHaveBeenCalled();
    const none = setupMain('/nowhere/oasis-listen');
    expect(await none.call('available')).toBe(false);
    expect(await none.call('start', 'en-US')).toEqual({ ok: false, code: 'unavailable' });
  });

  it('runs one program at a time and drops what a replaced one says', async () => {
    const m = setupMain();
    await m.call('start', 'en-US');
    await m.call('start', 'fr-FR');
    const [first, second] = m.children;
    expect(first.kill).toHaveBeenCalled();
    expect(first.stdin.writableEnded).toBe(true);
    first.stdout.write('{"type":"final","text":"old"}\n');
    first.emit('close');
    await tick();
    expect(m.sent).toEqual([]);
    expect(second.kill).not.toHaveBeenCalled();
  });

  it('reports a program that dies without an answer', async () => {
    const m = setupMain();
    await m.call('start', 'en-US');
    m.children[0].emit('error', new Error('spawn failed'));
    m.children[0].emit('close');
    await tick();
    expect(m.sent).toEqual([{ type: 'error', code: 'unavailable' }]);
  });

  it('stops on request, window close, page crash, page reload and quit', async () => {
    const m = setupMain();
    const ends = [
      () => m.call('stop'),
      () => m.sender.emit('destroyed'),
      () => m.sender.emit('render-process-gone', {}, { reason: 'crashed' }),
      () => m.sender.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false }),
      () => m.app.emit('before-quit'),
    ];
    for (const [i, end] of ends.entries()) {
      await m.call('start', 'en-US');
      await end();
      expect(m.children[i].kill).toHaveBeenCalled();
    }
    await m.call('start', 'en-US');
    m.sender.emit('did-start-navigation', { isMainFrame: false, isSameDocument: false });
    expect(m.children[ends.length].kill).not.toHaveBeenCalled();
    for (const event of ['destroyed', 'render-process-gone']) expect(m.sender.listenerCount(event)).toBe(1);
  });
});

type Options = Parameters<typeof useListening>[1];
let unmount: (() => void) | null = null;

function mountHook(onPhrase: (p: string) => void, options?: Options) {
  let current!: ReturnType<typeof useListening>;
  const Probe = () => {
    current = useListening(onPhrase, options);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => root.render(createElement(Probe)));
  unmount = () => act(() => root.unmount());
  return () => current;
}

function fakeMac(over: Record<string, unknown> = {}) {
  const listeners = new Set<(e: object) => void>();
  const speech = {
    available: vi.fn(async () => true),
    start: vi.fn(async () => ({ ok: true }) as { ok: boolean; code?: string }),
    stop: vi.fn(async () => {}),
    onEvent: (h: (e: object) => void) => {
      listeners.add(h);
      return () => void listeners.delete(h);
    },
    ...over,
  };
  (window as unknown as { oasisDesktop?: unknown }).oasisDesktop = { speech };
  const emit = (...events: object[]) => act(() => events.forEach((e) => listeners.forEach((l) => l(e))));
  return { speech, emit, listeners };
}

const press = (hook: () => ReturnType<typeof useListening>) =>
  act(async () => {
    hook().start();
    await tick();
  });
const ready = { type: 'ready', onDevice: true };

describe('useListening', () => {
  afterEach(() => {
    unmount?.();
    delete (window as unknown as { oasisDesktop?: unknown }).oasisDesktop;
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it('delivers the final phrase once', async () => {
    const mac = fakeMac();
    const onPhrase = vi.fn();
    const hook = mountHook(onPhrase);
    await press(hook);
    expect(hook().listening).toBe(true);
    mac.emit({ type: 'final', text: 'left over from before' }, ready, { type: 'partial', text: 'show the' });
    expect(hook().heard).toBe('show the');
    expect(hook().onDevice).toBe(true);
    const done = { type: 'final', text: 'show the map' };
    mac.emit(done, done);
    expect(onPhrase.mock.calls).toEqual([['show the map']]);
    expect(hook().listening).toBe(false);
    expect(mac.listeners.size).toBe(0);
  });

  it('stops when a partial phrase was already handled', async () => {
    const mac = fakeMac();
    const onPhrase = vi.fn();
    const onPartial = vi.fn((t: string) => t === 'stop');
    const hook = mountHook(onPhrase, { onPartial });
    await press(hook);
    mac.emit(ready, { type: 'partial', text: 'stop' }, { type: 'final', text: 'stop' });
    expect(onPartial).toHaveBeenCalledTimes(1);
    expect(onPhrase).not.toHaveBeenCalled();
    expect(mac.speech.stop).toHaveBeenCalledTimes(1);
    expect(hook().listening).toBe(false);
  });

  it('says what went wrong in plain words', async () => {
    const mac = fakeMac();
    const hook = mountHook(vi.fn());
    const cases = { 'not-allowed': /System Settings/, 'audio-capture': /No microphone/, 'no-speech': /Didn't catch/, unavailable: /isn't available/ };
    for (const [code, words] of Object.entries(cases)) {
      await press(hook);
      mac.emit({ type: 'error', code });
      expect(hook().problem).toMatch(words);
      expect(hook().listening).toBe(false);
    }
    mac.speech.start.mockResolvedValueOnce({ ok: false, code: 'unavailable' });
    await press(hook);
    expect(hook().problem).toMatch(/isn't available/);
    expect(hook().listening).toBe(false);
  });

  it('stops on request, on unmount, and before it has even started', async () => {
    const mac = fakeMac();
    const onPhrase = vi.fn();
    const hook = mountHook(onPhrase);
    await press(hook);
    act(() => hook().stop());
    expect(mac.speech.stop).toHaveBeenCalledTimes(1);
    mac.emit(ready, { type: 'final', text: 'too late' });
    expect(onPhrase).not.toHaveBeenCalled();

    await act(async () => {
      hook().start();
      hook().stop();
      await tick();
    });
    expect(mac.speech.start).toHaveBeenCalledTimes(1);
    expect(hook().listening).toBe(false);

    await press(hook);
    unmount?.();
    unmount = null;
    expect(mac.speech.stop).toHaveBeenCalledTimes(3);
    expect(mac.listeners.size).toBe(0);
  });

  it('uses the browser when the Mac cannot listen', async () => {
    fakeMac({ available: vi.fn(async () => false) });
    const started = vi.fn();
    let heard: ((e: object) => void) | null = null;
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = class {
      onresult: ((e: object) => void) | null = null;
      start = () => {
        heard = (e) => this.onresult?.(e);
        started();
      };
      abort = vi.fn();
    };
    const onPhrase = vi.fn();
    const hook = mountHook(onPhrase, { onPartial: (t) => t === 'stop' });
    await press(hook);
    expect(started).toHaveBeenCalled();
    expect(hook().onDevice).toBe(false);
    const result = (transcript: string, isFinal: boolean) => ({ results: [Object.assign([{ transcript }], { isFinal })] });
    act(() => {
      heard!(result('stop', false));
      heard!(result('stop', true));
    });
    expect(onPhrase).not.toHaveBeenCalled();
    expect(hook().listening).toBe(false);
  });
});
