import React from 'react';
import { Maximize, Minus, Plus, ScanSearch } from 'lucide-react';
import { LOD_STAGE_META } from '@oasis/shared';
import { useGestureStore } from '../../state/useGestureStore';
import { useSpatialStore } from '../../state/useSpatialStore';

interface ZoomControlsProps {
  onStepZoom: (direction: -1 | 1) => void;
  onResetCamera: () => void;
}

const BUTTON = 'flex h-9 w-9 items-center justify-center rounded-full text-ink hover:bg-white/15 cursor-pointer';

/** Bottom right, where maps put it: zoom, start over, overview. */
export const ZoomControls = React.memo(function ZoomControls({ onStepZoom, onResetCamera }: ZoomControlsProps) {
  const lodStage = useSpatialStore((s) => s.lodStage);
  const scale = useSpatialStore((s) => s.camera.scale);
  const minimapOpen = useGestureStore((s) => s.minimapOpen);
  const toggleMinimap = useGestureStore((s) => s.toggleMinimap);

  return (
    <div
      role="group"
      aria-label="Zoom"
      className="on-photo smoke dock-right fixed bottom-(--zoom-y) z-[28] flex items-center rounded-full p-0.5"
    >
      <button type="button" aria-label="Zoom out one LOD step" title="Zoom out ( [ )" onClick={() => onStepZoom(-1)} className={BUTTON}>
        <Minus className="h-4 w-4" />
      </button>
      <div data-testid="lod-badge" className="w-[92px] text-center leading-tight max-sm:sr-only">
        <div className="truncate text-[13px] font-semibold">{LOD_STAGE_META[lodStage].name}</div>
        <div className="font-mono-tabular text-[12px] text-muted">
          <span className="sr-only">{lodStage} </span>{Math.round(scale * 100)}%
        </div>
      </div>
      <button type="button" aria-label="Zoom in one LOD step" title="Zoom in ( ] )" onClick={() => onStepZoom(1)} className={BUTTON}>
        <Plus className="h-4 w-4" />
      </button>
      <button type="button" aria-label="Reset camera" title="Back to the starting view" onClick={onResetCamera} className={BUTTON}>
        <Maximize className="h-4 w-4" />
      </button>
      <button
        type="button"
        data-testid="toggle-minimap-btn"
        aria-label="Overview map of all cards"
        aria-pressed={minimapOpen}
        title="Overview"
        onClick={toggleMinimap}
        className={`${BUTTON} ${minimapOpen ? 'bg-white/25' : ''}`}
      >
        <ScanSearch className="h-4 w-4" />
      </button>
    </div>
  );
});
