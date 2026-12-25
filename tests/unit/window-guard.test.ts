import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { IpcMain, WebContents } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { guardIpc, guardWindow } from '../../apps/desktop-electron/src/windowGuard';

const FILE = '/Applications/Oasis.app/dist/index.html';
const DEV = 'http://localhost:5173/';

/** A call from the main frame of a window that shows `url`. */
function from(url: string) {
  const mainFrame = { url };
  return { sender: { mainFrame }, senderFrame: mainFrame as unknown };
}

function setupIpc(page: string) {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const ipcMain = Object.assign(new EventEmitter(), {
    handle: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => void handlers.set(channel, fn),
  });
  guardIpc(ipcMain as unknown as IpcMain, page);
  const handled = vi.fn((_event: unknown, x: number) => x + 1);
  const heard = vi.fn();
  ipcMain.handle('oasis:vault:add', handled as never);
  ipcMain.on('oasis:note', heard);
  return { ipcMain, handled, heard, call: (event: unknown) => handlers.get('oasis:vault:add')!(event, 1) };
}

describe('who may call the Mac app', () => {
  it.each([[FILE, `file://${FILE}?a=1#trip`], [DEV, `${DEV}#trip`]])('answers its own page (%s)', (page, url) => {
    const { ipcMain, heard, call } = setupIpc(page);
    expect(call(from(url))).toBe(2);
    ipcMain.emit('oasis:note', from(url), 'hello');
    expect(heard).toHaveBeenCalledWith(expect.anything(), 'hello');
  });

  it.each([
    ['another site', from('https://evil.example/dist/index.html')],
    ['another file', from('file:///Users/me/Downloads/index.html')],
    ['the trip preview', from('blob:file:///0b5c')],
    ['a frame inside its own page', { ...from(`file://${FILE}`), senderFrame: { url: `file://${FILE}` } }],
    ['a frame that is gone', { ...from(`file://${FILE}`), senderFrame: null }],
  ])('turns away %s, for every channel', (_who, event) => {
    const { ipcMain, handled, heard, call } = setupIpc(FILE);
    expect(() => call(event)).toThrow('Not allowed from this page');
    ipcMain.emit('oasis:note', event, 'hello');
    expect(handled).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
  });

  it('is in place before the app registers its first channel', () => {
    const main = fs.readFileSync(path.resolve('apps/desktop-electron/src/main.ts'), 'utf8');
    const first = main.search(/^\s*(const \w+ = |\w+ = )?register\w+\(/m);
    expect(first).toBeGreaterThan(0);
    expect(main.indexOf('guardIpc(ipcMain,')).toBeGreaterThan(0);
    expect(main.indexOf('guardIpc(ipcMain,')).toBeLessThan(first);
  });
});

describe('where the window may go', () => {
  function setupWindow(page = FILE) {
    let open!: Parameters<WebContents['setWindowOpenHandler']>[0];
    const contents = Object.assign(new EventEmitter(), { setWindowOpenHandler: (fn: typeof open) => (open = fn) });
    const openExternal = vi.fn();
    guardWindow(contents as unknown as WebContents, page, openExternal);
    const staysAfter = (url: string) => {
      const preventDefault = vi.fn();
      contents.emit('will-navigate', { url, preventDefault });
      return preventDefault.mock.calls.length > 0;
    };
    return { openExternal, staysAfter, open: (url: string) => open({ url } as never) };
  }

  it('stays on its own page', () => {
    const { staysAfter } = setupWindow();
    for (const url of ['https://evil.example/', 'http://localhost:5173/', 'file:///Users/me/Downloads/index.html', 'data:text/html,hi']) {
      expect(staysAfter(url), url).toBe(true);
    }
    expect(staysAfter(`file://${FILE}#trip`)).toBe(false);
    expect(setupWindow(DEV).staysAfter(DEV)).toBe(false);
  });

  it('opens web links in the normal browser', () => {
    const { open, openExternal } = setupWindow();
    expect(open('https://venmo.com/pay')).toEqual({ action: 'deny' });
    expect(openExternal.mock.calls).toEqual([['https://venmo.com/pay']]);
  });

  it('opens the trip preview in a window that can’t reach the Mac app', () => {
    const { open, openExternal } = setupWindow();
    const answer = open('blob:file:///0b5c');
    expect(answer.action).toBe('allow');
    // Said outright, so the preview can never take the main window's preload script over.
    expect(answer).toHaveProperty('overrideBrowserWindowOptions.webPreferences.preload', undefined);
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('opens nothing else', () => {
    const { open, openExternal } = setupWindow();
    for (const url of ['http://evil.example/', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi', 'zoommtg://x', `file://${FILE}`, 'about:blank', '']) {
      expect(open(url), url).toEqual({ action: 'deny' });
    }
    expect(openExternal).not.toHaveBeenCalled();
  });
});
