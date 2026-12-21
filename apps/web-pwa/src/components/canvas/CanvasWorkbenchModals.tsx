import React from 'react';
import type { LayoutRect, MosaicItem, VillaLayoutType } from '@oasis/shared';
import { useLayer5Store } from '../../state/useLayer5Store';
import { CardLod3Workbench } from '../cards/CardLod3Workbench';
import { CardLod4Deck } from '../cards/CardLod4Deck';
import { CompareWorkbenchOverlay } from '../cards/CompareWorkbenchOverlay';
import { runViewTransition } from './viewTransitions';

export interface CanvasWorkbenchModalsProps {
  focusedItem: MosaicItem | null;
  focusedRect: LayoutRect | null;
  focusedLod: 3 | 4 | null;
  effectiveCostMode: boolean;
  prevNeighbor: MosaicItem | null;
  nextNeighbor: MosaicItem | null;
  compareOverlayOpen: boolean;
  swapCandidates: MosaicItem[];
  overrideCompareItems?: MosaicItem[] | null;
  overrideCompareTitle?: string;
  onSelectOverrideWinner?: (item: MosaicItem) => void;
  onCloseOverrideCompare?: () => void;
  onSetFocusedItem: (id: string | null, lod: 3 | 4 | null) => void;
  onPinSegment: (
    item: MosaicItem,
    opts?: {
      checkIn?: string;
      checkOut?: string;
      guests?: number;
      selectedTierName?: string;
      selectedVillaLayout?: VillaLayoutType;
      refundable?: boolean;
      price?: number;
    },
  ) => void;
  onExitOverlayToGrid: () => void;
}

export const CanvasWorkbenchModals = React.memo(function CanvasWorkbenchModals({
  focusedItem,
  focusedRect,
  focusedLod,
  effectiveCostMode,
  prevNeighbor,
  nextNeighbor,
  compareOverlayOpen,
  swapCandidates,
  overrideCompareItems,
  overrideCompareTitle,
  onSelectOverrideWinner,
  onCloseOverrideCompare,
  onSetFocusedItem,
  onPinSegment,
  onExitOverlayToGrid,
}: CanvasWorkbenchModalsProps) {
  return (
    <>
      {focusedItem && focusedLod === 3 && (
        <CardLod3Workbench
          item={focusedItem}
          rect={focusedRect}
          effectiveCostMode={effectiveCostMode}
          prevNeighbor={prevNeighbor}
          nextNeighbor={nextNeighbor}
          onShiftNeighbor={(id) => runViewTransition(() => onSetFocusedItem(id, 3))}
          onOpenLod4={() => runViewTransition(() => onSetFocusedItem(focusedItem.id, 4))}
          onPinSegment={(opts) => onPinSegment(focusedItem, opts)}
          onClose={onExitOverlayToGrid}
        />
      )}

      {focusedItem && focusedLod === 4 && (
        <CardLod4Deck
          item={focusedItem}
          onBackToLod3={() => runViewTransition(() => onSetFocusedItem(focusedItem.id, 3))}
          onClose={onExitOverlayToGrid}
          onPinSegment={() => onPinSegment(focusedItem)}
        />
      )}

      {(compareOverlayOpen || Boolean(overrideCompareItems)) && (
        <CompareWorkbenchOverlay
          swapCandidates={swapCandidates}
          overrideItems={overrideCompareItems}
          overrideTitle={overrideCompareTitle}
          onSelectOverrideWinner={
            onSelectOverrideWinner ??
            ((it) => {
              const id = it.id.includes('audible_b') ? 'audible_b' : 'audible_a';
              useLayer5Store.getState().applyAudibleOption(id);
            })
          }
          onExitToGrid={() => {
            if (overrideCompareItems && onCloseOverrideCompare) onCloseOverrideCompare();
            else onExitOverlayToGrid();
          }}
          onInspect360={(id) => runViewTransition(() => onSetFocusedItem(id, 4))}
          onPinWinner={(it) => onPinSegment(it)}
        />
      )}
    </>
  );
});
