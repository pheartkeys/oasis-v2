import React from 'react';
import { X } from 'lucide-react';
import { useGestureStore } from '../../state/useGestureStore';
import { useSpatialStore } from '../../state/useSpatialStore';
import { dropTokenToTripDock, OASIS_CARD_MIME, OASIS_TOKEN_MIME } from '../composer/cardChatBridge';
import { ShortlistPanel } from './ShortlistPanel';
import { ToolsMenuPanel } from './ToolsMenuPanel';
import { TripPanel } from './TripPanel';
import { TripsPanel } from './TripsPanel';

interface SidePanelProps {
  onOpenPairing: () => void;
  onOpenAnalytics: () => void;
}

const holdsCard = (e: React.DragEvent) =>
  e.dataTransfer.types.includes(OASIS_TOKEN_MIME) || e.dataTransfer.types.includes(OASIS_CARD_MIME);

/** Everything you've saved and every tool, in one glass panel. Drop a card on it to add it to the trip. */
export const SidePanel = React.memo(function SidePanel({ onOpenPairing, onOpenAnalytics }: SidePanelProps) {
  const panel = useSpatialStore((s) => s.sidePanel);
  const setSidePanel = useSpatialStore((s) => s.setSidePanel);
  const tripCount = useSpatialStore((s) => s.tripSegments.length);
  const activeTripId = useSpatialStore((s) => s.activeTripId);
  const shortlistCount = useGestureStore((s) => s.shortlistByTrip[activeTripId]?.length ?? 0);
  if (!panel) return null;

  const tabs = [
    { id: 'trips', label: 'Trips', testId: 'panel-tab-trips' },
    { id: 'trip', label: `This trip (${tripCount})`, testId: 'panel-tab-trip' },
    { id: 'shortlist', label: `Shortlist (${shortlistCount})`, testId: 'panel-tab-shortlist' },
    { id: 'tools', label: 'Tools', testId: 'open-tools-btn' },
  ] as const;

  return (
    <aside
      id="side-panel"
      data-testid="side-panel"
      data-scroll-isolated="true"
      aria-label="Trips, shortlist and tools"
      onKeyDown={(e) => { if (e.key === 'Escape') setSidePanel(null); }}
      onDragOver={(e) => { if (holdsCard(e)) e.preventDefault(); }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(OASIS_TOKEN_MIME) || e.dataTransfer.getData(OASIS_CARD_MIME);
        if (!raw) return;
        e.preventDefault();
        try {
          const parsed = JSON.parse(raw) as { itemId?: string };
          if (parsed.itemId) dropTokenToTripDock(parsed.itemId);
        } catch {
          // Not a card.
        }
      }}
      className="smoke fixed bottom-(--panel-bottom) right-2 top-(--hud-top) z-[35] flex w-[min(calc(100vw-1rem),21rem)] flex-col max-sm:w-[calc(100vw-1rem)] overflow-hidden rounded-3xl text-[13px]"
    >
      <div className="flex items-center gap-1 border-b border-line p-1.5">
        <nav aria-label="Panel" className="flex min-w-0 flex-1 gap-0.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={t.testId}
              aria-current={panel === t.id || undefined}
              onClick={() => setSidePanel(t.id)}
              className={`h-7 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium cursor-pointer ${
                panel === t.id ? 'bg-on text-on-ink' : 'text-ink-soft hover:bg-white/15 hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setSidePanel(null)}
          aria-label="Close panel"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-white/15 hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {panel === 'trips' && <TripsPanel onOpenPairing={onOpenPairing} />}
      {panel === 'trip' && <TripPanel />}
      {panel === 'shortlist' && <ShortlistPanel />}
      {panel === 'tools' && <div className="oasis-scroll min-h-0 flex-1 overflow-y-auto p-3"><ToolsMenuPanel onOpenAnalytics={onOpenAnalytics} /></div>}
    </aside>
  );
});
