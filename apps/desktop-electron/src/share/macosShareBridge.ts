import { clipboard, Menu, nativeImage, Tray } from 'electron';

export type OasisShareKind = 'url' | 'text' | 'confirmation' | 'place' | 'file';

export interface OasisSharePayload {
  kind: OasisShareKind;
  title: string;
  text: string;
  url?: string;
  source: 'deep_link' | 'tray_clipboard' | 'ipc_clipboard';
  receivedAt: number;
}

export interface InitMacosQuickShareTrayParams {
  onSharePayload: (payload: OasisSharePayload) => void;
  onNewTrip: () => void;
}

export interface QuickShareTrayHandle {
  destroy: () => void;
}

const ALLOWED_SHARE_KINDS = new Set<OasisShareKind>(['url', 'text', 'confirmation', 'place', 'file']);

// Minimal valid 1x1 transparent PNG data URL for programmatic macOS menu-bar Tray creation
const TINY_TEMPLATE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function clampField(value: string | null, maxLen: number): string {
  return value ? value.trim().slice(0, maxLen) : '';
}

/** Parses `oasis://share?kind=...&title=...&text=...&url=...` into an `OasisSharePayload`. */
export function parseOasisShareDeepLink(rawUrl: string): OasisSharePayload | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'oasis:') return null;
  const host = parsed.hostname.toLowerCase();
  const pathSegment = parsed.pathname.replace(/^\/+/, '').toLowerCase();
  if (host !== 'share' && pathSegment !== 'share') return null;

  const rawKind = (parsed.searchParams.get('kind') ?? '').toLowerCase() as OasisShareKind;
  const urlParam = clampField(parsed.searchParams.get('url'), 2048);
  const title = clampField(parsed.searchParams.get('title'), 240);
  const text = clampField(parsed.searchParams.get('text'), 8192);
  const kind: OasisShareKind = ALLOWED_SHARE_KINDS.has(rawKind) ? rawKind : urlParam ? 'url' : 'text';

  return {
    kind,
    title: title || (urlParam ? 'Shared Link' : 'Shared Note'),
    text,
    url: urlParam || undefined,
    source: 'deep_link',
    receivedAt: Date.now(),
  };
}

/** Builds an `OasisSharePayload` from clipboard text, auto-detecting HTTP(S) URLs. */
export function buildSharePayloadFromText(
  rawText: string,
  opts?: { title?: string; kind?: OasisShareKind; source?: OasisSharePayload['source'] },
): OasisSharePayload {
  const trimmed = clampField(rawText, 8192);
  const looksLikeUrl = /^https?:\/\/\S+$/i.test(trimmed);
  const kind: OasisShareKind =
    opts?.kind && ALLOWED_SHARE_KINDS.has(opts.kind) ? opts.kind : looksLikeUrl ? 'url' : 'text';
  return {
    kind,
    title: clampField(opts?.title ?? null, 240) || (looksLikeUrl ? 'Clipboard Link' : 'Clipboard Snippet'),
    text: trimmed,
    url: looksLikeUrl ? trimmed : undefined,
    source: opts?.source ?? 'tray_clipboard',
    receivedAt: Date.now(),
  };
}

/** Reads system clipboard text safely across sync or async Electron clipboard APIs. */
export async function readClipboardTextSafe(): Promise<string> {
  try {
    const val = await Promise.resolve(clipboard.readText());
    return typeof val === 'string' ? val : '';
  } catch {
    return '';
  }
}

/**
 * Creates a safe programmatic macOS Menu-Bar Quick-Share `Tray`.
 * Skipped during `OASIS_SMOKE_TEST=1` or on non-macOS platforms; wrapped in `try/catch`.
 */
export function initMacosQuickShareTray(params: InitMacosQuickShareTrayParams): QuickShareTrayHandle | null {
  if (process.env.OASIS_SMOKE_TEST === '1' || process.platform !== 'darwin') {
    return null;
  }
  try {
    const icon = nativeImage.createFromDataURL(TINY_TEMPLATE_PNG_DATA_URL);
    icon.setTemplateImage(true);
    const tray = new Tray(icon);
    tray.setTitle('Oasis');
    tray.setToolTip('Oasis v2 Quick Share');

    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: 'Send Clipboard to Active Trip',
          click: () => {
            void readClipboardTextSafe().then((clip) => {
              if (!clip.trim()) return;
              params.onSharePayload(buildSharePayloadFromText(clip, { source: 'tray_clipboard' }));
            });
          },
        },
        {
          label: 'New Trip Workspace',
          click: () => params.onNewTrip(),
        },
      ]),
    );

    return {
      destroy: () => {
        try {
          if (!tray.isDestroyed()) tray.destroy();
        } catch {
          // Ignore already-destroyed tray
        }
      },
    };
  } catch {
    return null;
  }
}
