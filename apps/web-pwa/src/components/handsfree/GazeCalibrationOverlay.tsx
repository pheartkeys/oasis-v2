import React, { useEffect, useState } from 'react';
import { Camera, Eye, Mic, ShieldCheck, Sparkles, Wifi, X } from 'lucide-react';
import {
  COMMERCIAL_GAZE_MODEL_ID,
  NINE_DOT_CALIBRATION_GRID,
  solveNineDotCalibration,
  type CalibrationSampleInput,
} from '@oasis/shared';
import { useLayer9Store } from '../../state/useLayer9Store';
import { useSpatialStore } from '../../state/useSpatialStore';

const LOOK_AND_SPEAK_COMMANDS = ['shortlist', 'open', 'compare', 'throw away'] as const;

export const GazeCalibrationOverlay = React.memo(function GazeCalibrationOverlay() {
  const open = useLayer9Store((s) => s.calibrationOpen);
  const gazeEnabled = useLayer9Store((s) => s.gazeEnabled);
  const gazeBackend = useLayer9Store((s) => s.gazeBackend);
  const simulateGazePointer = useLayer9Store((s) => s.simulateGazePointer);
  const eyetraxStatus = useLayer9Store((s) => s.eyetraxStatus);
  const calibrationProfile = useLayer9Store((s) => s.calibrationProfile);
  const gazeFocusedItemId = useLayer9Store((s) => s.gazeFocusedItemId);
  const setCalibrationOpen = useLayer9Store((s) => s.setCalibrationOpen);
  const setGazeEnabled = useLayer9Store((s) => s.setGazeEnabled);
  const setSimulateGazePointer = useLayer9Store((s) => s.setSimulateGazePointer);
  const saveCalibrationProfile = useLayer9Store((s) => s.saveCalibrationProfile);
  const simulateGazeOnItem = useLayer9Store((s) => s.simulateGazeOnItem);
  const executeLookAndSpeak = useLayer9Store((s) => s.executeLookAndSpeak);
  const items = useSpatialStore((s) => s.items);

  const [capturedDots, setCapturedDots] = useState<number[]>([]);
  const [samples, setSamples] = useState<CalibrationSampleInput[]>([]);
  const [lastCmdResult, setLastCmdResult] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalibrationOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setCalibrationOpen]);

  if (!open) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const finalizeCalibration = (allSamples: CalibrationSampleInput[]) => {
    if (allSamples.length < 3) return;
    const profile = solveNineDotCalibration(allSamples, {
      displayKey: `${vw}x${vh}`,
      modelId: COMMERCIAL_GAZE_MODEL_ID,
    });
    saveCalibrationProfile(profile);
  };

  const captureDot = (id: number, nx: number, ny: number) => {
    const targetX = nx * vw;
    const targetY = ny * vh;
    const sample: CalibrationSampleInput = {
      rawX: targetX + (Math.random() - 0.5) * 4,
      rawY: targetY + (Math.random() - 0.5) * 4,
      targetX,
      targetY,
    };
    const nextSamples = [...samples, sample];
    const nextDots = Array.from(new Set([...capturedDots, id]));
    setSamples(nextSamples);
    setCapturedDots(nextDots);
    if (nextDots.length >= NINE_DOT_CALIBRATION_GRID.length) {
      finalizeCalibration(nextSamples);
    }
  };

  const runQuickCalibration = () => {
    const fullSamples: CalibrationSampleInput[] = NINE_DOT_CALIBRATION_GRID.map((dot, idx) => ({
      rawX: dot.nx * vw + ((idx % 3) - 1) * 1.5,
      rawY: dot.ny * vh + (Math.floor(idx / 3) - 1) * 1.5,
      targetX: dot.nx * vw,
      targetY: dot.ny * vh,
    }));
    setCapturedDots(NINE_DOT_CALIBRATION_GRID.map((d) => d.id));
    setSamples(fullSamples);
    finalizeCalibration(fullSamples);
  };

  const runQuickLookAndSpeak = (phrase: string) => {
    if (!gazeFocusedItemId && items[0]) {
      simulateGazeOnItem(items[0].id);
    }
    const ok = executeLookAndSpeak(phrase);
    setLastCmdResult(ok ? `Executed "${phrase}"` : `Focus a card first before "${phrase}"`);
  };

  return (
    <div
      data-testid="gaze-calibration-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Hands-Free Gaze and 9-Dot Calibration"
      className="fixed inset-0 z-50 bg-[#090A0F]/86 backdrop-blur-xl"
    >
      {/* Interactive 9-Dot Calibration Grid */}
      {NINE_DOT_CALIBRATION_GRID.map((dot) => {
        const done = capturedDots.includes(dot.id);
        return (
          <button
            key={dot.id}
            type="button"
            data-testid={`cal-dot-${dot.id}`}
            onClick={() => captureDot(dot.id, dot.nx, dot.ny)}
            style={{ left: `${dot.nx * 100}%`, top: `${dot.ny * 100}%` }}
            aria-label={`Calibration dot ${dot.id + 1}`}
            className={`absolute -translate-x-1/2 -translate-y-1/2 h-8 w-8 rounded-full border-2 transition cursor-pointer flex items-center justify-center font-mono-tabular text-[10px] font-bold ${
              done
                ? 'bg-emerald-400 border-emerald-200 text-[#090A0F] scale-105'
                : 'bg-[#F59E0B]/25 border-[#F59E0B] text-amber-200 hover:scale-110'
            }`}
          >
            {dot.id + 1}
          </button>
        );
      })}

      {/* Bottom-Docked Liquid-Glass Control Panel (leaves all 9 dots unobstructed) */}
      <div className="oasis-glass absolute bottom-6 left-1/2 -translate-x-1/2 w-[min(92vw,540px)] rounded-[22px] border border-white/15 p-4 space-y-3 shadow-[0_24px_70px_rgba(0,0,0,0.82)] text-[12px]">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[14px] font-bold text-white">
              <Eye className="h-4 w-4 text-amber-400" />
              Hands-Free Gaze &amp; 9-Dot Calibration
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
              <ShieldCheck className="h-3 w-3" />
              {COMMERCIAL_GAZE_MODEL_ID} · 100% Local In-Memory · Zero Frame Upload · Zero m68
            </div>
          </div>
          <button
            type="button"
            aria-label="Close gaze calibration overlay"
            onClick={() => setCalibrationOpen(false)}
            className="rounded-full bg-white/10 hover:bg-white/20 p-1.5 text-zinc-200 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={runQuickCalibration}
            className="oasis-amber-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[11.5px] font-bold cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Run Quick 9-Dot Calibration
          </button>

          <button
            type="button"
            data-testid="simulate-gaze-toggle"
            onClick={() => setSimulateGazePointer(!simulateGazePointer)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11.5px] font-semibold border cursor-pointer ${
              simulateGazePointer
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-white/[0.07] border-white/15 text-zinc-200 hover:bg-white/15'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {simulateGazePointer ? 'Simulate Gaze Pointer: ON' : 'Simulate Gaze Pointer'}
          </button>

          <button
            type="button"
            onClick={() => void setGazeEnabled(!(gazeEnabled && gazeBackend === 'mediapipe_m69'), 'mediapipe_m69')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/15 px-3 py-2 text-[11.5px] text-zinc-200 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5 text-amber-400" />
            {gazeEnabled && gazeBackend === 'mediapipe_m69' ? 'Stop Webcam' : 'Start Webcam (m69)'}
          </button>

          <button
            type="button"
            onClick={() => void setGazeEnabled(true, 'eyetrax_sidecar')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/12 px-3 py-2 text-[11px] text-zinc-300 cursor-pointer"
          >
            <Wifi className="h-3.5 w-3.5 text-sky-400" />
            Try EyeTrax Sidecar (ws://127.0.0.1:8765)
          </button>
        </div>

        <div className="rounded-xl bg-black/45 border border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono-tabular text-zinc-300">
          <span>Dots: {capturedDots.length}/{NINE_DOT_CALIBRATION_GRID.length}</span>
          <span>Backend: {gazeBackend}</span>
          <span>EyeTrax: {eyetraxStatus}</span>
          {calibrationProfile && (
            <span className="text-emerald-300">Mean Err: {calibrationProfile.meanErrorPx.toFixed(2)}px</span>
          )}
        </div>

        {/* Look + Speak Quick Test Bar */}
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
            <Mic className="h-3.5 w-3.5 text-amber-400" />
            Look+Speak Quick Test Bar
            {gazeFocusedItemId && (
              <span className="ml-auto font-mono-tabular text-[10px] text-zinc-400 truncate max-w-[180px]">
                Target: {gazeFocusedItemId}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {LOOK_AND_SPEAK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => runQuickLookAndSpeak(cmd)}
                className="rounded-full bg-white/[0.08] hover:bg-amber-400/25 border border-white/12 hover:border-amber-400/50 px-3 py-1 text-[11px] font-semibold text-zinc-100 cursor-pointer"
              >
                &ldquo;{cmd}&rdquo;
              </button>
            ))}
          </div>
          {lastCmdResult && <div className="text-[10.5px] text-emerald-300">{lastCmdResult}</div>}
        </div>
      </div>
    </div>
  );
});
