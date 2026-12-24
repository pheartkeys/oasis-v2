import { spawn as nodeSpawn, type ChildProcessByStdio } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import type { App, IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';

export type SpeechEvent =
  | { type: 'ready'; onDevice: boolean }
  | { type: 'partial' | 'final'; text: string }
  | { type: 'error'; code: 'not-allowed' | 'audio-capture' | 'no-speech' | 'unavailable' };

export interface RegisterSpeechIpcHandlersParams {
  ipcMain: Pick<IpcMain, 'handle'>;
  app: Pick<App, 'on'>;
  helperPath?: string;
  spawn?: typeof nodeSpawn;
}

const LOCALE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const TYPES = ['ready', 'partial', 'final', 'error'];

/** Packaged, the helper sits in Resources; unpacked, next to main.mjs. */
function findHelper(): string {
  const packed = path.join(process.resourcesPath ?? '', 'oasis-listen');
  return fs.existsSync(packed) ? packed : path.join(path.dirname(fileURLToPath(import.meta.url)), 'oasis-listen');
}

/**
 * Runs the `oasis-listen` helper, one at a time, for `window.oasisDesktop.speech`:
 *  - `oasis:speech:available` / `start` / `stop`, and `oasis:speech:event` back to the page.
 * What people say is passed straight through and never logged.
 */
export function registerSpeechIpcHandlers({
  ipcMain,
  app,
  helperPath,
  spawn = nodeSpawn,
}: RegisterSpeechIpcHandlersParams): void {
  const helper = helperPath ?? findHelper();
  let stopCurrent: (() => void) | null = null;
  const stop = () => stopCurrent?.();

  const start = (sender: WebContents, locale: string) => {
    stop();
    const child = spawn(helper, ['--locale', locale], { stdio: ['pipe', 'pipe', 'ignore'] }) as ChildProcessByStdio<
      Writable,
      Readable,
      null
    >;
    let answered = false;
    let buffer = '';
    const forward = (event: SpeechEvent) => {
      if (stopCurrent !== end || sender.isDestroyed()) return;
      if (event.type === 'final' || event.type === 'error') answered = true;
      sender.send('oasis:speech:event', event);
    };
    // A crash, a reload or a new page drops the listener, so the microphone must not stay on.
    const onNavigate = (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
      if (details.isMainFrame && !details.isSameDocument) end();
    };
    const detach = () => {
      sender.removeListener('destroyed', end);
      sender.removeListener('render-process-gone', end);
      sender.removeListener('did-start-navigation', onNavigate);
    };
    const end = () => {
      if (stopCurrent === end) stopCurrent = null;
      detach();
      child.stdin.end();
      child.kill();
    };
    stopCurrent = end;
    sender.once('destroyed', end);
    sender.once('render-process-gone', end);
    sender.on('did-start-navigation', onNavigate);

    child.stdin.on('error', () => {});
    child.on('error', () => {}); // 'close' follows and reports it
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        try {
          const event = JSON.parse(line);
          if (TYPES.includes(event?.type)) forward(event);
        } catch {
          // not one of ours
        }
      }
    });
    child.on('close', () => {
      if (!answered) forward({ type: 'error', code: 'unavailable' });
      if (stopCurrent === end) stopCurrent = null;
      detach();
    });
  };

  ipcMain.handle('oasis:speech:available', () => fs.existsSync(helper));
  ipcMain.handle('oasis:speech:start', (event: IpcMainInvokeEvent, locale: unknown) => {
    if (typeof locale !== 'string' || !LOCALE.test(locale) || !fs.existsSync(helper)) {
      return { ok: false, code: 'unavailable' };
    }
    try {
      start(event.sender, locale);
      return { ok: true };
    } catch {
      return { ok: false, code: 'unavailable' };
    }
  });
  ipcMain.handle('oasis:speech:stop', () => stop());
  app.on('before-quit', stop);
}
