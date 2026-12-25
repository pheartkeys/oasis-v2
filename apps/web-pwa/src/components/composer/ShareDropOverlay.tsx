import React, { useEffect, useState } from 'react';
import { FileDown, ShieldCheck } from 'lucide-react';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { OASIS_CARD_MIME, OASIS_TOKEN_MIME } from './cardChatBridge';
import {
  ingestOmnichannelPayload,
  parseAndIngestShareUri,
  sampleVideoKeyframes,
} from './omnichannelIntake';

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return (el as HTMLElement).isContentEditable === true;
}

async function ingestTransferredFiles(files: FileList | File[]): Promise<boolean> {
  const list = Array.from(files);
  if (list.length === 0) return false;

  for (const file of list.slice(0, 3)) {
    const lower = file.name.toLowerCase();
    if (file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(lower)) {
      const captions = await sampleVideoKeyframes(file, 4);
      ingestOmnichannelPayload({
        sourceKind: 'video_keyframes',
        rawText: `Video Reel: ${file.name}`,
        keyframeCaptions: captions,
        sourceLabel: file.name,
      });
    } else if (lower.endsWith('.ics') || file.type === 'text/calendar') {
      const text = await file.text();
      ingestOmnichannelPayload({
        sourceKind: 'ics_calendar',
        rawText: text,
        sourceLabel: file.name,
      });
    } else if (file.type.startsWith('image/')) {
      ingestOmnichannelPayload({
        sourceKind: 'dom_html',
        rawText: `Shared Travel Screenshot (${file.name}) — Maui $540/nt`,
        sourceLabel: file.name,
      });
    } else {
      const text = await file.text();
      ingestOmnichannelPayload({
        sourceKind: 'ai_chat_paste',
        rawText: text || file.name,
        sourceLabel: file.name,
      });
    }
  }
  useGovernanceUiStore.getState().setThreadSheetOpen(true);
  return true;
}

function ingestPlainPayload(raw: string, sourceLabel: string): void {
  const trimmed = raw.trim();
  if (!trimmed) return;
  if (trimmed.toLowerCase().startsWith('oasis://share')) {
    parseAndIngestShareUri(trimmed);
    useGovernanceUiStore.getState().setThreadSheetOpen(true);
    return;
  }
  const urlMatch = trimmed.match(/^https?:\/\/[^\s]+$/i);
  if (urlMatch) {
    ingestOmnichannelPayload({
      sourceKind: 'social_url',
      rawText: trimmed,
      sourceUrl: trimmed,
      sourceLabel,
    });
  } else {
    ingestOmnichannelPayload({
      sourceKind: /\bPNR[:\s]/i.test(trimmed) ? 'gds_pnr' : trimmed.includes('BEGIN:VEVENT') ? 'ics_calendar' : 'ai_chat_paste',
      rawText: trimmed,
      sourceLabel,
    });
  }
  useGovernanceUiStore.getState().setThreadSheetOpen(true);
}

export const ShareDropOverlay = React.memo(function ShareDropOverlay() {
  const [draggingExternal, setDraggingExternal] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isInternalDrag = (dt: DataTransfer | null): boolean => {
      if (!dt) return false;
      return dt.types.includes(OASIS_CARD_MIME) || dt.types.includes(OASIS_TOKEN_MIME);
    };

    /** Text dropped on a text box goes into it, as pasted text does. */
    const isForTextBox = (e: DragEvent): boolean =>
      !e.dataTransfer?.types.includes('Files') && e.target instanceof Element && isEditableElement(e.target);

    const onDragOver = (e: DragEvent) => {
      if (isInternalDrag(e.dataTransfer)) return;
      if (isForTextBox(e)) return setDraggingExternal(false);
      e.preventDefault();
      setDraggingExternal(true);
    };

    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) {
        setDraggingExternal(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (isInternalDrag(e.dataTransfer)) return;
      setDraggingExternal(false);
      if (isForTextBox(e)) return;
      e.preventDefault();
      const dt = e.dataTransfer;
      if (!dt) return;
      if (dt.files && dt.files.length > 0) {
        void ingestTransferredFiles(dt.files);
        return;
      }
      const uri = dt.getData('text/uri-list') || dt.getData('text/plain');
      if (uri) ingestPlainPayload(uri, 'Window Drop Intake');
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isEditableElement(document.activeElement)) return;
      const cd = e.clipboardData;
      if (!cd) return;
      if (cd.files && cd.files.length > 0) {
        e.preventDefault();
        void ingestTransferredFiles(cd.files);
        return;
      }
      const text = cd.getData('text/plain');
      if (text && text.trim().length >= 6) {
        e.preventDefault();
        ingestPlainPayload(text, 'Global Clipboard Paste');
      }
    };

    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);

    const desktop = (
      window as unknown as {
        oasisDesktop?: { onDeepLink?: (cb: (url: string) => void) => () => void };
      }
    ).oasisDesktop;
    const unsubDeepLink = desktop?.onDeepLink?.((url) => {
      parseAndIngestShareUri(url);
    });

    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
      unsubDeepLink?.();
    };
  }, []);

  if (!draggingExternal) return null;

  return (
    <div
      aria-label="Omnichannel Drop Target"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-ink/35 backdrop-blur-sm p-6"
    >
      <div className="smoke rounded-3xl border-2 border-dashed border-ink/50 px-10 py-8 text-center max-w-lg space-y-2.5">
        <FileDown className="h-9 w-9 text-ink-soft mx-auto" />
        <div className="text-[18px] font-bold text-ink">
          Drop Media, Link, PNR, or .ics into Oasis
        </div>
        <p className="text-[13px] text-ink-soft leading-relaxed">
          Videos (<code>.mp4</code>/<code>.mov</code>/<code>.webm</code>), screenshots, URLs, AI-chat lists, and GDS PNRs pass strictly through the{' '}
          <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
            <ShieldCheck className="h-3.5 w-3.5" /> Zero-Tool Tier X Sandbox
          </span>{' '}
          into spatial tiles.
        </p>
      </div>
    </div>
  );
});
