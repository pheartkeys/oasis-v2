import { useEffect, useRef } from 'react';
import { SpatialCanvas } from './components/canvas/SpatialCanvas';
import { useCameraPhysics } from './components/canvas/useCameraPhysics';
import { CompactTripDockDrawer } from './components/chrome/CompactTripDockDrawer';
import { Layer1TopBar } from './components/chrome/Layer1TopBar';
import { useTreemapLayout } from './hooks/useTreemapLayout';
import { useSpatialStore } from './state/useSpatialStore';

export default function App() {
  useTreemapLayout();
  const worldRef = useRef<HTMLDivElement | null>(null);
  const physics = useCameraPhysics(worldRef);
  const lastToast = useSpatialStore((s) => s.lastToast);
  const setToast = useSpatialStore((s) => s.setToast);

  useEffect(() => {
    if (!lastToast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [lastToast, setToast]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090A0F] text-zinc-100">
      <Layer1TopBar
        onStepZoom={physics.stepZoom}
        onResetCamera={physics.resetCamera}
      />

      <SpatialCanvas physics={physics} worldRef={worldRef} />

      <CompactTripDockDrawer />

      {lastToast && (
        <div
          role="status"
          className="oasis-glass fixed bottom-12 left-1/2 -translate-x-1/2 z-40 rounded-full px-4 py-1.5 text-[12px] font-medium text-amber-200 border border-amber-400/35"
        >
          {lastToast}
        </div>
      )}
    </main>
  );
}
