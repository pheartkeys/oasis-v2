import { ipcMain } from 'electron';
import {
  buildSharePayloadFromText,
  parseOasisShareDeepLink,
  readClipboardTextSafe,
  type OasisShareKind,
  type OasisSharePayload,
} from './macosShareBridge';

export interface RegisterShareIpcHandlersParams {
  sendShareToRenderer: (payload: OasisSharePayload) => void;
}

export interface SubmitClipboardShareRequest {
  text?: string;
  title?: string;
  kind?: OasisShareKind;
}

/**
 * Registers Electron IPC handlers for macOS share deep links and quick clipboard intake:
 *  - `oasis:share:parseLink`
 *  - `oasis:share:submitClipboard`
 */
export function registerShareIpcHandlers({
  sendShareToRenderer,
}: RegisterShareIpcHandlersParams): void {
  ipcMain.handle(
    'oasis:share:parseLink',
    (_event, input: string | { url: string; forward?: boolean }) => {
      const rawUrl = typeof input === 'string' ? input : input?.url ?? '';
      const forward = typeof input === 'object' && input !== null && Boolean(input.forward);
      const payload = parseOasisShareDeepLink(rawUrl);
      if (payload && forward) {
        sendShareToRenderer(payload);
      }
      return payload;
    },
  );

  ipcMain.handle(
    'oasis:share:submitClipboard',
    async (_event, req?: SubmitClipboardShareRequest) => {
      let rawText = typeof req?.text === 'string' ? req.text : '';
      if (!rawText.trim()) {
        rawText = await readClipboardTextSafe();
      }
      if (!rawText.trim()) {
        return { ok: false, error: 'Clipboard is empty', payload: null };
      }

      const payload = buildSharePayloadFromText(rawText, {
        title: req?.title,
        kind: req?.kind,
        source: 'ipc_clipboard',
      });
      sendShareToRenderer(payload);
      return { ok: true, payload };
    },
  );
}
