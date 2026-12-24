import React, { useEffect, useRef, useState } from 'react';
import { Activity, ChevronDown, Cpu, ShieldAlert, Sliders, Users, X } from 'lucide-react';
import { useCommandModelsStore } from '../../state/useCommandModelsStore';
import { useGovernanceUiStore } from '../../state/useGovernanceUiStore';
import { useLayer4Store } from '../../state/useLayer4Store';
import { useLayer5Store } from '../../state/useLayer5Store';
import { AccountsPoolTab } from './AccountsPoolTab';
import { CommandModelsPart } from './CommandModelsPart';
import { GovernanceDagTab } from './GovernanceDagTab';
import { LiveDiagnosticsTab } from './LiveDiagnosticsTab';
import { ObjectiveMatrixTab, plainId, plainWords } from './ObjectiveMatrixTab';
import { TOUCH } from './ModelPicker';
import { SubscriptionsPart } from './SubscriptionsPart';

export type ProviderHubTabId = 'accounts' | 'matrix' | 'dag' | 'diagnostics';

export interface ProviderHubModalProps {
  open?: boolean;
  initialTab?: ProviderHubTabId;
  onClose?: () => void;
}

const ADVANCED_TABS = [
  ['accounts', 'Example accounts', Users],
  ['matrix', 'Priorities', Sliders],
  ['dag', 'Routing steps', Cpu],
  ['diagnostics', 'Diagnostics', Activity],
] as const;

/** The "AI models" screen: the person's subscriptions, which model does what, and the older tools under Advanced. */
export const ProviderHubModal = React.memo(function ProviderHubModal({
  open,
  initialTab = 'accounts',
  onClose,
}: ProviderHubModalProps) {
  const [tab, setTab] = useState<ProviderHubTabId>(initialTab);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const storeOpen = useGovernanceUiStore((s) => s.providerHubOpen);
  const setProviderHubOpen = useGovernanceUiStore((s) => s.setProviderHubOpen);
  const agentExecutionMode = useGovernanceUiStore((s) => s.agentExecutionMode);
  const pendingTier3Approvals = useGovernanceUiStore((s) => s.pendingTier3Approvals);
  const dismissTier3Gate = useGovernanceUiStore((s) => s.dismissTier3Gate);

  // A modal dialog covers everything else on the page, so this screen steps aside for anything that opens while
  // it is up: an approval for a booking or payment first of all, and export or the group mediator opened by voice.
  const approvalOpen = useLayer4Store((s) => s.tier3ModalOpen);
  const steppingAside = useLayer5Store((s) => s.exportModalOpen || s.mediatorOpen) || approvalOpen;

  const handleClose = (leaveFocus = false) => {
    setProviderHubOpen(false);
    onClose?.();
    // The dialog hands focus back to what opened it. The menus that open this screen close as they do, so that
    // button is usually gone: go to the header button that leads back to them instead of nowhere. When this
    // screen steps aside, focus belongs to what it stepped aside for.
    if (!leaveFocus && document.activeElement === document.body) document.querySelector<HTMLElement>('[data-testid="hud-trip-btn"]')?.focus();
  };

  const isOpen = (open ?? storeOpen) && !steppingAside;
  useEffect(() => {
    if (steppingAside && (open ?? storeOpen)) handleClose(true);
  });
  useEffect(() => {
    if (!isOpen) return;
    // A native modal dialog keeps Tab inside, closes on Escape and hands focus back to where it came from.
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    void useCommandModelsStore.getState().refresh();
  }, [isOpen]);
  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="ai-models-title"
      data-testid="ai-models-dialog"
      data-scroll-isolated="true"
      onClose={() => handleClose()}
      // Only the dimmed area around the panel is the dialog element itself.
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="smoke m-auto max-h-[88dvh] w-[calc(100%-1.5rem)] max-w-[680px] overflow-hidden rounded-2xl p-0 text-ink outline-none backdrop:bg-ink/35 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-line py-1.5 pl-3.5 pr-2">
          <h2 id="ai-models-title" className="text-[13px] font-semibold text-ink">AI models</h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close AI models"
            className="btn-glass relative flex h-7 w-7 items-center justify-center cursor-pointer pointer-coarse:after:absolute pointer-coarse:after:-inset-[7px]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Things waiting for the person's OK. Shown here too so they are never missed. */}
        {pendingTier3Approvals.length > 0 && (
          <div className="space-y-1.5 border-b border-line-strong bg-ink/[0.05] px-3.5 py-2">
            {pendingTier3Approvals.slice(0, 2).map((gate) => (
              <div key={gate.id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-ink-soft" />
                  <span><strong>Needs your OK ({plainId(gate.toolName)}):</strong> {plainWords(gate.reason)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => dismissTier3Gate(gate.id)}
                  className={`btn-glass h-7 shrink-0 px-2.5 text-[11px] cursor-pointer ${TOUCH}`}
                >
                  Acknowledge
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="oasis-scroll flex-1 space-y-3 overflow-y-auto p-3">
          <SubscriptionsPart />
          <CommandModelsPart />

          <details
            data-testid="ai-models-advanced"
            onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
            className="group rounded-2xl border border-line"
          >
            <summary className="flex min-h-8 cursor-pointer items-center justify-between gap-2 px-3 text-[12px] font-semibold text-ink-soft hover:text-ink pointer-coarse:min-h-10">
              <span>Advanced</span>
              <span className="ml-auto hidden font-normal sm:inline">Example accounts, priorities, routing and diagnostics</span>
              <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            {advancedOpen && (
              <div className="border-t border-line p-3">
                <div className="mb-3 flex flex-wrap items-center gap-1.5 pointer-coarse:gap-y-3">
                  {ADVANCED_TABS.map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={tab === id}
                      onClick={() => setTab(id)}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer ${TOUCH} ${
                        tab === id ? 'bg-on text-on-ink' : 'bg-sunk text-ink-soft hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                  <span className="ml-auto text-[11px] text-ink-soft">Mode: {agentExecutionMode}</span>
                </div>
                {tab === 'accounts' && <AccountsPoolTab />}
                {tab === 'matrix' && <ObjectiveMatrixTab />}
                {tab === 'dag' && <GovernanceDagTab />}
                {tab === 'diagnostics' && <LiveDiagnosticsTab />}
              </div>
            )}
          </details>
        </div>
      </div>
    </dialog>
  );
});
