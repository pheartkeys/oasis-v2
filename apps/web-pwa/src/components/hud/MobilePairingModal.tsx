import React, { useMemo, useState } from 'react';
import { Check, Copy, QrCode, Smartphone, X } from 'lucide-react';
import {
  buildBrowserPairingUri,
  generateDeterministicQrMatrix,
} from '../../pwa/mobilePairing';
import { useTripRegistryStore } from '../../runtime/tripRegistry';

interface MobilePairingModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * "Pair Mobile Companion" QR Modal linking desktop `Oasis.app` with an offline-first
 * Mobile PWA viewport (`<768px`) over WAN/LAN `companion-relay`.
 */
export const MobilePairingModal = React.memo(function MobilePairingModal({
  open,
  onClose,
}: MobilePairingModalProps) {
  const activeTripId = useTripRegistryStore((s) => s.activeTripId);
  const activeUserId = useTripRegistryStore((s) => s.activeUserId);
  const getActiveRuntime = useTripRegistryStore((s) => s.getActiveRuntime);
  const [copied, setCopied] = useState(false);

  const pairingUri = useMemo(
    () =>
      buildBrowserPairingUri({
        relayUrl: 'ws://127.0.0.1:8787',
        tripId: activeTripId,
        userId: activeUserId,
        token: `pair_${activeTripId.slice(-8)}_${activeUserId}`,
      }),
    [activeTripId, activeUserId],
  );

  const qrMatrix = useMemo(() => generateDeterministicQrMatrix(pairingUri, 21), [pairingUri]);

  if (!open) return null;
  const activeTrip = getActiveRuntime();

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(pairingUri).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pair Mobile Companion"
      data-testid="mobile-pairing-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/80 backdrop-blur-xl p-4"
      onClick={onClose}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass w-full max-w-[440px] rounded-[22px] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-400/20 border border-sky-400/40 text-sky-300">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-white">Pair Mobile Companion PWA</h2>
              <p className="text-[11px] text-zinc-400">Syncs "{activeTrip.title}" offline-first</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile pairing modal"
            className="rounded-full bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3 rounded-2xl bg-[#090A0F]/85 border border-white/12 p-5">
          <svg
            width="172"
            height="172"
            viewBox="0 0 21 21"
            role="img"
            aria-label="Mobile Companion Pairing QR Code"
            className="rounded-xl bg-white p-2 shadow-lg"
          >
            {qrMatrix.map((row, r) =>
              row.map((cell, c) =>
                cell ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#090A0F" /> : null,
              ),
            )}
          </svg>
          <div className="inline-flex items-center gap-1.5 text-[11px] text-amber-300 font-semibold">
            <QrCode className="h-3.5 w-3.5" />
            Scan with phone camera or open Oasis PWA
          </div>
        </div>

        <div className="rounded-xl bg-black/50 border border-white/12 p-2.5 flex items-center justify-between gap-2">
          <code className="truncate text-[10.5px] font-mono-tabular text-zinc-300">{pairingUri}</code>
          <button
            type="button"
            onClick={handleCopy}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
});
