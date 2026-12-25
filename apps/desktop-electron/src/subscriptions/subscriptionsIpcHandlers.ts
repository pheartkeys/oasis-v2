import { fileURLToPath } from 'node:url';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import {
  COMMAND_KINDS,
  SUBSCRIPTION_IDS,
  type CommandKind,
  type CommandModelChoice,
  type SubscriptionId,
  type SubscriptionPromptRequest,
} from '@oasis/shared';
import { defaultCliCommandRunner, type CliCommandRunner } from '../ai/providerDrivers';
import { isJson } from './acpClient';
import { programDirs } from './programs';
import { SubscriptionService } from './subscriptionService';

export interface RegisterSubscriptionsIpcHandlersParams {
  ipcMain: IpcMain;
  userDataDir: string;
  /** The file or web address the main window shows. */
  page: string;
  searchDirs?: () => Promise<string[]>;
  runner?: CliCommandRunner;
}

const MAX_TEXT = 200_000;
/** Pieces of an answer that arrive this close together go to the page as one. */
const JOIN_MS = 30;

function parseString(value: unknown, what: string, max: number, min = 1): string {
  if (typeof value !== 'string' || value.length < min || value.length > max) throw new Error(`Bad ${what}`);
  return value;
}

function parseId(value: unknown): SubscriptionId {
  const id = SUBSCRIPTION_IDS.find((known) => known === value);
  if (!id) throw new Error('Unknown subscription');
  return id;
}

function parseKind(value: unknown): CommandKind {
  const kind = COMMAND_KINDS.find((k) => k === value);
  if (!kind) throw new Error('Unknown kind of command');
  return kind;
}

function parseChoice(value: unknown): CommandModelChoice {
  if (!isJson(value)) throw new Error('Bad model choice');
  return {
    subscription: parseId(value.subscription),
    modelId: parseString(value.modelId, 'model', 300),
    ...(value.effort === undefined ? {} : { effort: parseString(value.effort, 'effort', 300) }),
    ...(value.kind === undefined ? {} : { kind: parseKind(value.kind) }),
  };
}

function parsePrompt(value: unknown): SubscriptionPromptRequest {
  if (!isJson(value)) throw new Error('Bad request');
  const { timeoutMs } = value;
  if (timeoutMs !== undefined && !(typeof timeoutMs === 'number' && timeoutMs > 0)) throw new Error('Bad time limit');
  return {
    requestId: parseString(value.requestId, 'request id', 200),
    choice: parseChoice(value.choice),
    system: parseString(value.system, 'instructions', MAX_TEXT, 0),
    text: parseString(value.text, 'text', MAX_TEXT),
    timeoutMs,
  };
}

export function isOwnPage(url: string, page: string): boolean {
  try {
    if (!page.startsWith('http')) return fileURLToPath(url) === page;
    const [a, b] = [new URL(url), new URL(page)];
    return a.origin === b.origin && a.pathname === b.pathname;
  } catch {
    return false;
  }
}

/**
 * Throws unless the call comes from Oasis's own page, in the window's main frame. Only that page may use the person's
 * subscriptions, secrets and accounts, even if the window is ever sent elsewhere.
 */
export function assertOwnPage({ sender, senderFrame }: IpcMainInvokeEvent, page: string): void {
  if (!senderFrame || senderFrame !== sender.mainFrame || !isOwnPage(senderFrame.url, page)) throw new Error('Not allowed from this page');
}

/** Registers the `oasis:subscriptions:*` channels behind `window.oasisDesktop.subscriptions`. */
export function registerSubscriptionsIpcHandlers(params: RegisterSubscriptionsIpcHandlersParams): {
  service: SubscriptionService;
  dispose: () => void;
} {
  const { ipcMain, userDataDir, page, searchDirs = programDirs, runner = defaultCliCommandRunner } = params;
  const service = new SubscriptionService({ userDataDir, searchDirs, runner });
  let disposed = false;
  const handle = (name: string, run: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void => {
    ipcMain.handle(`oasis:subscriptions:${name}`, async (event, ...args: unknown[]) => {
      assertOwnPage(event, page);
      if (disposed) throw new Error('Oasis is closing');
      return run(event, ...args);
    });
  };

  handle('list', () => service.list());
  handle('refresh', (_event, id) => service.refresh(parseId(id)));
  handle('connect', (_event, id) => service.connect(parseId(id)));
  handle('disconnect', (_event, id) => service.disconnect(parseId(id)));
  handle('installConnector', (_event, id) => service.installConnector(parseId(id)));
  handle('efforts', (_event, id, modelId) => service.efforts(parseId(id), parseString(modelId, 'model', 300)));
  handle('prewarm', (_event, choice) => service.prewarm(parseChoice(choice)));
  handle('cancel', (_event, requestId) =>
    service.cancel(requestId === undefined ? undefined : parseString(requestId, 'request id', 200)),
  );
  handle('prompt', async (event, input) => {
    let req: SubscriptionPromptRequest;
    try {
      req = parsePrompt(input);
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Bad request';
      return { ok: false, text: '', modelId: '', stopReason: null, firstTokenMs: null, totalMs: 0, error };
    }
    // The answer belongs to the page that asked. Once that page is left, nothing more is sent and the prompt ends.
    const { sender, senderFrame } = event;
    let gone = false;
    const leave = (): void => {
      gone = true;
      service.cancel(req.requestId);
    };
    const onNavigation = (details: { isMainFrame: boolean; isSameDocument: boolean }): void => {
      if (details.isMainFrame && !details.isSameDocument) leave();
    };
    let joined = '';
    let timer: NodeJS.Timeout | undefined;
    const flush = (): void => {
      clearTimeout(timer);
      timer = undefined;
      const text = joined;
      joined = '';
      if (text && !gone && senderFrame && !senderFrame.isDestroyed()) {
        senderFrame.send('oasis:subscriptions:chunk', { requestId: req.requestId, text });
      }
    };
    sender.on('did-start-navigation', onNavigation);
    sender.on('render-process-gone', leave);
    sender.on('destroyed', leave);
    try {
      return await service.prompt(req, (text) => {
        joined += text;
        timer ??= setTimeout(flush, JOIN_MS);
      });
    } finally {
      flush();
      sender.off('did-start-navigation', onNavigation);
      sender.off('render-process-gone', leave);
      sender.off('destroyed', leave);
    }
  });

  return {
    service,
    dispose: () => {
      disposed = true;
      service.dispose();
    },
  };
}
