import React from 'react';
import { useTripRegistryStore } from '../../../runtime/tripRegistry';
import { useLayer6Store, type AdvisorSubMode } from '../../../state/useLayer6Store';
import { runViewTransition } from '../../canvas/viewTransitions';

const PILL = 'h-8 rounded-[10px] px-3 text-[13px] font-semibold cursor-pointer';
const tone = (on: boolean) => (on ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink');

/** Second row under the header in Advisor mode: which room, and whose eyes. */
export const AdvisorModeBar = React.memo(function AdvisorModeBar() {
  const viewMode = useTripRegistryStore((s) => s.viewMode);
  const subMode = useLayer6Store((s) => s.advisorSubMode);
  const setSubMode = useLayer6Store((s) => s.setAdvisorSubMode);
  const clientPreview = useLayer6Store((s) => s.clientFrontstagePreview);
  const setClientPreview = useLayer6Store((s) => s.setClientFrontstagePreview);
  const clientCount = useLayer6Store((s) => s.portfolioClients.length);

  if (viewMode !== 'advisor_pro') return null;

  const room = (id: AdvisorSubMode, label: string) => (
    <button
      type="button"
      aria-pressed={subMode === id}
      onClick={() => runViewTransition(() => setSubMode(id))}
      className={`${PILL} ${tone(subMode === id)}`}
    >
      {label}
    </button>
  );

  return (
    <div
      data-testid="advisor-mode-bar"
      className="oasis-glass-subtle fixed left-1/2 top-(--hud-top) z-30 flex max-w-[96vw] -translate-x-1/2 items-center gap-2 rounded-xl p-0.5"
    >
      <div role="group" aria-label="Advisor workspace" className="flex gap-0.5">
        {room('closing_room', 'Closing room')}
        {room('mission_control', `Mission control (${clientCount})`)}
      </div>
      <span className="h-5 w-px bg-line-strong" />
      <div role="group" aria-label="Whose view" className="flex gap-0.5">
        <button type="button" aria-pressed={!clientPreview} onClick={() => setClientPreview(false)} className={`${PILL} ${tone(!clientPreview)}`}>
          My view
        </button>
        <button type="button" aria-pressed={clientPreview} onClick={() => setClientPreview(true)} className={`${PILL} ${tone(clientPreview)}`}>
          Client view
        </button>
      </div>
    </div>
  );
});
