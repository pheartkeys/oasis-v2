import React from 'react';
import { useSpatialStore } from '../../state/useSpatialStore';

interface HudMenuProps {
  id: string;
  /** Names the panel for screen readers; the button is named by its own content. */
  label: string;
  trigger: React.ReactNode;
  triggerClassName: string;
  triggerTitle?: string;
  testId: string;
  /** Panel width. */
  className: string;
  onOpen?: () => void;
  children: React.ReactNode;
}

/**
 * A header button and the panel it opens. The browser's own popover handles
 * outside clicks, Esc, focus order and stacking; `.hud-menu` in index.css places it.
 */
export function HudMenu({
  id, label, trigger, triggerClassName, triggerTitle, testId, className, onOpen, children,
}: HudMenuProps) {
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        data-testid={testId}
        title={triggerTitle}
        onClick={onOpen}
        style={{ anchorName: `--${id}` }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      <div
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        data-scroll-isolated="true"
        style={{ positionAnchor: `--${id}` }}
        className={`hud-menu oasis-glass oasis-scroll rounded-2xl p-3 text-[14px] text-ink ${className}`}
      >
        {children}
      </div>
    </>
  );
}

/** Closes whatever the clicked item sits in: a header menu, or the side panel. */
export function closeHudMenu(e: React.MouseEvent<HTMLElement>): void {
  const menu = e.currentTarget.closest<HTMLElement>('[popover]');
  if (menu) menu.hidePopover();
  else useSpatialStore.getState().setSidePanel(null);
}

/** One look for every header button. */
export const HUD_BUTTON =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold cursor-pointer transition-colors';
export const HUD_BUTTON_IDLE = 'border-line-strong/70 bg-surface text-ink hover:bg-sunk';
export const HUD_BUTTON_ON = 'border-transparent bg-on text-on-ink';
/** Label that gives way to its icon on phones but is still read aloud. */
export const HUD_LABEL = 'max-sm:sr-only';

/** Section titles in the side panel. */
export const PANEL_HEADING = 'mb-1.5 text-[12px] font-semibold uppercase tracking-[0.07em] text-muted';

/** Pick-one row of buttons. */
export function Segmented<T extends string>({
  label, options, value, onChange, hint,
}: {
  label: string;
  options: ReadonlyArray<{ id: T; label: string; testId?: string }>;
  value: T;
  onChange: (next: T) => void;
  hint?: string;
}) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <div className="text-[13px] font-semibold text-ink">{label}</div>
      <div className="flex gap-1 rounded-full bg-sunk p-1">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            data-testid={o.testId}
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={`min-h-8 flex-1 rounded-full px-2 text-[13px] font-medium cursor-pointer ${
              value === o.id ? 'bg-on text-on-ink' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint && <p className="text-[12px] text-muted">{hint}</p>}
    </div>
  );
}
