import type { IpcMain, WebContents } from 'electron';
import { assertOwnPage, isOwnPage } from './subscriptions/subscriptionsIpcHandlers';

/**
 * From here on, every channel registered on `ipcMain` answers only Oasis's own page. Call it before the first one is
 * registered. `handleOnce` and `once` go through these two.
 */
export function guardIpc(ipcMain: Pick<IpcMain, 'handle' | 'on'>, page: string): void {
  const handle = ipcMain.handle.bind(ipcMain);
  const on = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (channel, listener) =>
    handle(channel, (event, ...args) => {
      assertOwnPage(event, page);
      return listener(event, ...args);
    });
  ipcMain.on = (channel, listener) =>
    on(channel, (event, ...args) => {
      try {
        assertOwnPage(event, page);
      } catch {
        return; // Nobody waits for an answer, and an error here would stop the app.
      }
      listener(event, ...args);
    });
}

/** Keeps the window on Oasis's own page. Web links open in the person's browser, and a trip preview in a plain window. */
export function guardWindow(contents: Pick<WebContents, 'on' | 'setWindowOpenHandler'>, page: string, openExternal: (url: string) => void): void {
  contents.on('will-navigate', (event) => {
    if (!isOwnPage(event.url, page)) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('blob:')) return { action: 'allow', overrideBrowserWindowOptions: { webPreferences: { preload: undefined } } };
    if (url.startsWith('https://')) openExternal(url);
    return { action: 'deny' };
  });
}
