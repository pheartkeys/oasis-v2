// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerSpeechIpcHandlers } from '../../apps/desktop-electron/src/speech/speechIpcHandlers';
import { useListening } from '../../apps/web-pwa/src/components/layer5/useListening';
import { speak, speechTurn, useSpeechStore } from '../../apps/web-pwa/src/flight/speech';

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
      { type: 'error', code: 'unavailable' }, // it hears phrase after phrase, so ending by itself is a fault
    ]);
  });

  it('tells the program when to ignore the room and when to start on a new phrase', async () => {
    const m = setupMain();
    await m.call('hear', true); // nothing is running yet
    await m.call('start', 'en-US');
    await m.call('hear', false);
    await m.call('hear', true);
    expect(String(m.children[0].stdin.read())).toBe('pause\nnext\n');
    expect(m.children[0].kill).not.toHaveBeenCalled();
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

  it('reports a program that dies, once', async () => {
    const m = setupMain();
    await m.call('start', 'en-US');
    m.children[0].emit('error', new Error('spawn failed'));
    m.children[0].emit('close');
    await tick();
    expect(m.sent).toEqual([{ type: 'error', code: 'unavailable' }]);
    await m.call('start', 'en-US');
    m.children[1].stdout.write('{"type":"error","code":"not-allowed"}\n');
    m.children[1].emit('close');
    await tick();
    expect(m.sent.slice(1)).toEqual([{ type: 'error', code: 'not-allowed' }]);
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
let setHold: (hold: boolean) => void;

function mountHook(onPhrase: (p: string) => void, options?: Options) {
  let current!: ReturnType<typeof useListening>;
  const Probe = ({ hold }: { hold: boolean }) => {
    current = useListening(onPhrase, { ...options, hold });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  setHold = (hold) => act(() => root.render(createElement(Probe, { hold })));
  setHold(false);
  unmount = () => act(() => root.unmount());
  return () => current;
}

function fakeMac(over: Record<string, unknown> = {}) {
  const listeners = new Set<(e: object) => void>();
  const speech = {
    available: vi.fn(async () => true),
    start: vi.fn(async () => ({ ok: true }) as { ok: boolean; code?: string }),
    stop: vi.fn(async () => {}),
    hear: vi.fn(async (_on: boolean) => {}),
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

  it('delivers phrase after phrase and stays live', async () => {
    const mac = fakeMac();
    const onPhrase = vi.fn();
    const onPartial = vi.fn();
    const hook = mountHook(onPhrase, { onPartial });
    await press(hook);
    expect(hook().listening).toBe(true);
    mac.emit({ type: 'final', text: 'left over from before' }, ready, { type: 'partial', text: 'show the' });
    expect(hook().heard).toBe('show the');
    expect(onPartial.mock.calls).toEqual([['show the']]);
    expect(hook().onDevice).toBe(true);
    mac.emit({ type: 'final', text: 'show the map' }, { type: 'partial', text: 'open' }, { type: 'final', text: 'open two' });
    expect(onPhrase.mock.calls).toEqual([['show the map'], ['open two']]);
    expect(hook().listening).toBe(true);
    expect(mac.speech.start).toHaveBeenCalledTimes(1);
    expect(mac.speech.stop).not.toHaveBeenCalled();
  });

  it('moves on to the next phrase and drops the rest of a handled one', async () => {
    const mac = fakeMac();
    const onPhrase = vi.fn();
    const hook = mountHook(onPhrase);
    await press(hook);
    mac.emit(ready, { type: 'partial', text: 'next' });
    act(() => hook().next());
    expect(mac.speech.hear.mock.calls).toEqual([[true]]);
    mac.emit({ type: 'final', text: 'next' });
    expect(onPhrase).not.toHaveBeenCalled();
    mac.emit(ready, { type: 'final', text: 'open two' });
    expect(onPhrase.mock.calls).toEqual([['open two']]);
    expect(hook().listening).toBe(true);
  });

  it('hears nothing while on hold, then goes on by itself', async () => {
    const mac = fakeMac();
    const onPhrase = vi.fn();
    const hook = mountHook(onPhrase);
    setHold(true); // before anyone listens there is nothing to hold
    setHold(false);
    expect(mac.speech.hear).not.toHaveBeenCalled();
    await press(hook);
    mac.emit(ready, { type: 'final', text: 'which is quietest' });
    setHold(true);
    expect(mac.speech.hear.mock.calls).toEqual([[false]]);
    mac.emit({ type: 'final', text: 'the first one' });
    expect(onPhrase).toHaveBeenCalledTimes(1);
    expect(hook().listening).toBe(true);
    setHold(false);
    expect(mac.speech.hear.mock.calls).toEqual([[false], [true]]);
    expect(hook().heard).toBe('');
    mac.emit(ready, { type: 'final', text: 'and the nearest' });
    expect(onPhrase.mock.calls).toEqual([['which is quietest'], ['and the nearest']]);
  });

  it('says what went wrong in plain words', async () => {
    const mac = fakeMac();
    const hook = mountHook(vi.fn());
    const cases = { 'not-allowed': /System Settings/, 'audio-capture': /No microphone/, unavailable: /isn't available/ };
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

  describe('in a browser', () => {
    class FakeRecognition {
      static all: FakeRecognition[] = [];
      onresult: ((e: object) => void) | null = null;
      onerror: ((e: object) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      abort = vi.fn();
      constructor() { FakeRecognition.all.push(this); }
      say(transcript: string, isFinal = true) { act(() => this.onresult?.({ results: [Object.assign([{ transcript }], { isFinal })] })); }
      fail(error: string) { act(() => { this.onerror?.({ error }); this.onend?.(); }); }
    }
    const all = FakeRecognition.all;
    const open = async (onPhrase = vi.fn()) => {
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const hook = mountHook(onPhrase);
      act(() => hook().start());
      return { hook, onPhrase };
    };
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    afterEach(() => {
      vi.useRealTimers();
      all.length = 0;
    });

    it('is used when the Mac cannot listen', async () => {
      fakeMac({ available: vi.fn(async () => false) });
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
      const onPhrase = vi.fn();
      const hook = mountHook(onPhrase);
      await press(hook);
      expect(hook().onDevice).toBe(false);
      all[0].say('open two');
      expect(onPhrase.mock.calls).toEqual([['open two']]);
      expect(hook().listening).toBe(true);
    });

    it('starts again when the browser ends it after a silence', async () => {
      const { hook, onPhrase } = await open();
      all[0].fail('no-speech');
      expect(hook()).toMatchObject({ listening: true, problem: null });
      await wait(300);
      expect(all).toHaveLength(2);
      all[1].say('open two');
      expect(onPhrase.mock.calls).toEqual([['open two']]);
    });

    it('does not start again after a real problem, or after the person stops it', async () => {
      const { hook } = await open();
      all[0].fail('not-allowed');
      expect(hook().problem).toMatch(/blocked/);
      expect(hook().listening).toBe(false);
      await wait(300);
      expect(all).toHaveLength(1);
      act(() => hook().start());
      act(() => { hook().stop(); all[1].onend?.(); });
      await wait(300);
      expect(all).toHaveLength(2);
      expect(hook()).toMatchObject({ listening: false, problem: null });
    });

    it('is off while on hold', async () => {
      const { hook, onPhrase } = await open();
      setHold(true);
      expect(all[0].abort).toHaveBeenCalled();
      all[0].say('the first one');
      act(() => all[0].onend?.());
      await wait(300);
      expect(onPhrase).not.toHaveBeenCalled();
      expect(all).toHaveLength(1);
      setHold(false);
      all[1].say('open two');
      expect(onPhrase.mock.calls).toEqual([['open two']]);
      expect(hook().listening).toBe(true);
    });
  });
});

it('counts an answer as spoken even when the browser never says it finished', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  Object.assign(window, { speechSynthesis: { speak: vi.fn(), cancel: vi.fn() }, SpeechSynthesisUtterance: class {} });
  speak('The first one.', speechTurn());
  expect(useSpeechStore.getState().speaking).toBe(true);
  vi.advanceTimersByTime(10_000);
  expect(useSpeechStore.getState().speaking).toBe(false);
  vi.useRealTimers();
});
