import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Compass, Layers, Pin, ShieldCheck, X } from 'lucide-react';
import type { MosaicItem } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import {
  FloorplanSvgTabView,
  Panorama360TabView,
  SpecPolicyDossierTabView,
} from './InspectionDeckViews';
import { OnTripLod4ExecutionDeckTabs } from './OnTripCardWidgets';

export interface CardLod4DeckProps {
  item: MosaicItem;
  onBackToLod3: () => void;
  onClose: () => void;
  onPinSegment: () => void;
}

/**
 * Memoized LOD 4 Near-Fullscreen 3-Tab Spatial Inspection Deck:
 *   1. 360° Interactive Panorama & Spec Hotspots
 *   2. 2D SVG Floorplan / Jet Seat-Map / Cruise Deck-Plan
 *   3. Fee Taxonomy & Trait Physics Clearance Dossier
 */
export const CardLod4Deck = React.memo(function CardLod4Deck({
  item,
  onBackToLod3,
  onClose,
  onPinSegment,
}: CardLod4DeckProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<'tour360' | 'floorplan' | 'dossier'>('tour360');
  const viewMode = useTripRegistryStore((s) => s.viewMode);

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.deltaY > 4) {
        e.preventDefault();
        e.stopPropagation();
        onBackToLod3();
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [onBackToLod3]);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} LOD 4 Spatial Inspection Deck`}
      data-testid="lod4-deck"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090A0F]/85 backdrop-blur-2xl p-3 sm:p-5"
      onClick={onBackToLod3}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        className="oasis-glass flex h-full max-h-[92vh] w-full max-w-[1320px] flex-col overflow-hidden rounded-[22px] border border-amber-400/35"
      >
        {/* TOP HEADER & 3-TAB BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 bg-[#090A0F]/75 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToLod3}
              className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] text-zinc-200 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              LOD 3
            </button>
            <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-[#090A0F]">
              LOD 4 · Inspection Deck
            </span>
            <span className="truncate text-[14px] font-semibold text-white">{item.title}</span>
          </div>

          <div className="flex items-center gap-1 rounded-full bg-white/[0.06] p-1 border border-white/12">
            {(
              [
                ['tour360', '1. 360° Panorama', Compass],
                ['floorplan', `2. ${item.floorplan.schemaKind.replace('_', ' ')}`, Layers],
                ['dossier', '3. Specs & Policy', ShieldCheck],
              ] as const
            ).map(([tabId, label, Icon]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium capitalize transition cursor-pointer ${
                  activeTab === tabId
                    ? 'bg-amber-400 text-[#090A0F] font-semibold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPinSegment}
              className="oasis-amber-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] cursor-pointer"
            >
              <Pin className="h-3.5 w-3.5" />
              Pin to TripDock
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspection deck"
              className="rounded-full bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* ACTIVE TAB CONTENT */}
        <div className="flex-1 overflow-y-auto oasis-scroll p-5">
          {viewMode === 'on_trip' ? (
            <OnTripLod4ExecutionDeckTabs item={item} onClose={onClose} />
          ) : (
            <>
              {activeTab === 'tour360' && <Panorama360TabView item={item} />}
              {activeTab === 'floorplan' && <FloorplanSvgTabView item={item} />}
              {activeTab === 'dossier' && <SpecPolicyDossierTabView item={item} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
});
