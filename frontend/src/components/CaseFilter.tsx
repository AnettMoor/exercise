import { useId, useState, type KeyboardEvent } from 'react';
import type { CasesResponse } from '@findings/types';
import { caseOptions, exactCaseOption, filterCaseOptions, type CaseOption } from '../lib/cases';

interface Props {
  value: string;
  cases: CasesResponse | undefined;
  onChange: (caseId: string) => void;
}

// A text field with a list of cases under it. Typing narrows the list; Enter or a click applies.
export function CaseFilter({ value, cases, onChange }: Props) {
  const listId = useId();
  const options = caseOptions(cases);
  const current = options.find((o) => o.value === value)?.label ?? value;
  // null while not editing: the field then shows the current case.
  const [draft, setDraft] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const shown = draft === null ? [] : filterCaseOptions(options, draft);

  function stop() {
    setDraft(null);
    setActive(-1);
    setError(null);
  }

  function choose(option: CaseOption, input: HTMLInputElement | null) {
    stop();
    input?.blur();
    if (option.value !== value) onChange(option.value);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (draft === null) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (shown.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + shown.length) % shown.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const option = shown[active] ?? exactCaseOption(options, draft) ?? (shown.length === 1 ? shown[0] : undefined);
      if (option) choose(option, e.currentTarget);
      else setError(shown.length === 0 ? 'No such case' : 'Pick a case from the list');
    } else if (e.key === 'Escape') {
      stop();
      e.currentTarget.blur();
    }
  }

  return (
    <div className="combo">
      <input
        role="combobox"
        aria-label="Case"
        aria-expanded={draft !== null}
        aria-controls={listId}
        aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
        aria-invalid={error !== null}
        autoComplete="off"
        spellCheck={false}
        value={draft ?? current}
        placeholder={current}
        onFocus={() => setDraft('')}
        onBlur={stop}
        onChange={(e) => {
          setDraft(e.target.value);
          setActive(-1);
          setError(null);
        }}
        onKeyDown={onKeyDown}
      />
      {draft !== null && (
        <ul id={listId} role="listbox" className="combo-list">
          {shown.map((option, i) => (
            <li
              key={option.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={option.value === value}
              className={i === active ? 'active' : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(option, document.activeElement instanceof HTMLInputElement ? document.activeElement : null)}
            >
              {option.label}
              {option.count !== undefined && <span className="count">{option.count}</span>}
            </li>
          ))}
          {shown.length === 0 && (
            <li role="option" aria-selected={false} aria-disabled className="muted">
              No matching case
            </li>
          )}
        </ul>
      )}
      {error && <p className="hint warning-text">{error}</p>}
    </div>
  );
}
