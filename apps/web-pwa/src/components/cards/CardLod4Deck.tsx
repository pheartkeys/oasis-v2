import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Compass, Layers, Pin, ShieldCheck, X } from 'lucide-react';
import type { MosaicItem } from '@oasis/shared';
import { useTripRegistryStore } from '../../runtime/tripRegistry';
import { cardTint, PHOTO_BTN } from './cardLabels';
import { DecodedGlassImage } from './DecodedGlassImage';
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

  const touring = viewMode !== 'on_trip' && activeTab === 'tour360';
  const kind = item.floorplan.schemaKind.replace('_', ' ');
  const floorplanLabel = kind.charAt(0).toUpperCase() + kind.slice(1);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} look around`}
      data-testid="lod4-deck"
      className="fixed inset-0 z-50 flex items-center justify-center bg-night/45 p-3 backdrop-blur-sm sm:p-5"
      onClick={onBackToLod3}
    >
      <div
        data-scroll-isolated="true"
        onClick={(e) => e.stopPropagation()}
        style={cardTint(item.vertical)}
        className="on-photo photo-card relative isolate flex h-full w-full max-w-[max(1320px,68vw)] flex-col overflow-hidden rounded-[26px]"
      >
        {touring ? (
          <Panorama360TabView item={item} />
        ) : (
          <DecodedGlassImage src={item.imageUrl} alt="" fallbackGradient={item.fallbackGradient} widthPx={1320} className="-z-10" />
        )}

        {/* TOP HEADER & 3-TAB BAR */}
        <div className="pointer-events-none z-20 flex flex-wrap items-start justify-between gap-2 bg-linear-to-b from-[rgb(6_11_16/0.86)] via-[rgb(6_11_16/0.72)] via-60% to-transparent px-4 pb-9 pt-4 [text-shadow:0_1px_3px_rgb(0_0_0/0.6)] *:pointer-events-auto">
          <div className="flex min-w-0 flex-1 items-start gap-3 sm:flex-initial">
            <button
              type="button"
              aria-label="Back"
              onClick={onBackToLod3}
              className="photo-glass inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-ink hover:border-line-strong cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="max-sm:hidden">Back</span>
            </button>
            <div className="min-w-0">
              <h2 className="text-[16px] font-medium leading-tight text-ink max-sm:line-clamp-2 sm:truncate sm:text-[21px]">{item.title}</h2>
              <div className="truncate text-[13px] text-ink-soft">{touring ? 'Virtual tour' : item.location}</div>
            </div>
          </div>

          <div className="photo-glass flex items-center gap-1 rounded-full p-1 max-md:order-last max-md:mx-auto">
            {(
              [
                ['tour360', '360° view', Compass],
                ['floorplan', floorplanLabel, Layers],
                ['dossier', 'Details and rules', ShieldCheck],
              ] as const
            ).map(([tabId, label, Icon]) => (
              <button
                key={tabId}
                type="button"
                aria-pressed={activeTab === tabId}
                onClick={() => setActiveTab(tabId)}
                className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition cursor-pointer ${
                  activeTab === tabId
                    ? 'bg-on text-on-ink font-semibold'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5 max-sm:hidden" strokeWidth={1.5} />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPinSegment}
              className="btn-primary inline-flex h-9 items-center gap-1.5 px-4 text-[13px] cursor-pointer"
            >
              <Pin className="h-3.5 w-3.5" />
              Add to trip
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspection deck"
              className={`${PHOTO_BTN} h-9 w-9`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!touring && (
          <div className="oasis-scroll relative z-20 min-h-0 flex-1 overflow-y-auto p-4 pt-0">
            {viewMode === 'on_trip' ? (
              <OnTripLod4ExecutionDeckTabs item={item} onClose={onClose} />
            ) : activeTab === 'floorplan' ? (
              <FloorplanSvgTabView item={item} />
            ) : (
              <SpecPolicyDossierTabView item={item} />
            )}
          </div>
        )}
      </div>
    </div>
  );
});
