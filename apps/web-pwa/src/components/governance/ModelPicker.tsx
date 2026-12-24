import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { SUBSCRIPTION_META, type CommandModelChoice, type SubscriptionInfo } from '@oasis/shared';

/** On touch screens a slim button keeps a 40px tap area without looking any bigger (7px past its 1px border, each side). */
export const TOUCH = 'relative pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-[7px]';

export interface ModelPickerProps {
  /** Read aloud, for example "Voice model". */
  label: string;
  /** Only subscriptions that are ready, each with its whole model list. */
  subscriptions: readonly SubscriptionInfo[];
  value: CommandModelChoice | null;
  onPick: (choice: CommandModelChoice) => void;
  testId: string;
}

/** A button that opens a search box over every model, grouped by subscription. Arrow keys, Enter and Escape work. */
export function ModelPicker({ label, subscriptions, value, onPick, testId }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  const q = query.trim().toLowerCase();
  const groups = subscriptions
    .map((sub) => ({
      sub,
      models: sub.models.filter((m) => !q || `${m.name} ${m.id} ${SUBSCRIPTION_META[sub.id].name}`.toLowerCase().includes(q)),
    }))
    .filter((g) => g.models.length > 0);
  const flat = groups.flatMap((g) => g.models.map((m) => ({ subscription: g.sub.id, modelId: m.id })));
  const isValue = (c: CommandModelChoice) => c.subscription === value?.subscription && c.modelId === value?.modelId;
  const optionId = (index: number) => `${id}-option-${index}`;

  const current = subscriptions.find((s) => s.id === value?.subscription);
  const currentModel = current?.models.find((m) => m.id === value?.modelId);

  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  });

  const openList = () => {
    setQuery('');
    setActive(Math.max(0, subscriptions.flatMap((s) => s.models.map((m) => ({ subscription: s.id, modelId: m.id }))).findIndex(isValue)));
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  const pick = (choice: CommandModelChoice) => {
    onPick(choice);
    close(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = flat.length - 1;
    if (e.key === 'ArrowDown') setActive((i) => Math.min(last, i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(last);
    else if (e.key === 'Enter' && flat[active]) pick(flat[active]);
    else return;
    e.preventDefault();
  };

  let index = -1;
  return (
    // `contents`: the button sits in the caller's row and the open list takes a full line under it.
    <div
      className="contents"
      // Wherever focus is in the picker, Escape closes the list and not the whole screen.
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.preventDefault();
        e.stopPropagation();
        close(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        data-testid={testId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${currentModel ? `${currentModel.name}, ${SUBSCRIPTION_META[current!.id].name}` : 'none'}. Change`}
        onClick={() => (open ? close(false) : openList())}
        className={`btn-glass flex h-8 min-w-0 flex-1 basis-48 items-center gap-1.5 px-3 text-left text-[12px] cursor-pointer ${TOUCH}`}
      >
        <span className="min-w-0 flex-1 truncate">{currentModel?.name ?? 'Choose a model'}</span>
        {current && <span className="shrink-0 font-normal text-ink-soft">{SUBSCRIPTION_META[current.id].name}</span>}
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="order-last basis-full overflow-hidden rounded-2xl border border-line bg-sunk">
          <input
            autoFocus
            type="search"
            role="combobox"
            aria-label={`Search ${label.toLowerCase()}s`}
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={flat[active] ? optionId(active) : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search models"
            className="h-8 w-full border-b border-line bg-transparent px-3 text-[13px] text-ink -outline-offset-2 placeholder:text-muted pointer-coarse:h-10"
          />
          <div id={`${id}-list`} role="listbox" aria-label={label} className="oasis-scroll max-h-56 overflow-y-auto p-1">
            {groups.length === 0 && <p className="px-2 py-2 text-[12px] text-ink-soft">No model matches that.</p>}
            {groups.map(({ sub, models }) => (
              <div key={sub.id} role="group" aria-labelledby={`${id}-${sub.id}`}>
                <div id={`${id}-${sub.id}`} className="px-2 pb-0.5 pt-1.5 text-[11px] font-semibold text-muted">
                  {SUBSCRIPTION_META[sub.id].name} · {models.length}
                </div>
                {models.map((m) => {
                  index += 1;
                  const at = index;
                  const choice = { subscription: sub.id, modelId: m.id };
                  const selected = isValue(choice);
                  return (
                    <div
                      key={m.id}
                      id={optionId(at)}
                      role="option"
                      aria-selected={selected}
                      // Keep focus in the search box so the list doesn't close before the click lands.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(choice)}
                      onMouseMove={() => setActive(at)}
                      className={`flex min-h-8 cursor-pointer items-center gap-2 rounded-full px-2.5 text-[12px] pointer-coarse:min-h-10 ${
                        selected ? 'bg-on font-semibold text-on-ink' : at === active ? 'bg-surface text-ink ring-1 ring-line-strong' : 'text-ink'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{m.name}</span>
                      {m.description && !selected && <span className="hidden min-w-0 max-w-[45%] truncate text-ink-soft sm:block">{m.description}</span>}
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
