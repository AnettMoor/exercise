import type { CasesResponse, FindingType } from '@findings/types';
import { DATA_TERMS, TYPE_LABELS } from '../lib/format';
import { FINDING_TYPES, type SearchState } from '../lib/route';

interface Props {
  state: SearchState;
  typeCounts: Partial<Record<FindingType, number>> | undefined;
  cases: CasesResponse | undefined;
  onChange: (change: Partial<SearchState>) => void;
}

export function Filters({ state, typeCounts, cases, onChange }: Props) {
  function toggleType(type: FindingType) {
    const types = state.types.includes(type) ? state.types.filter((t) => t !== type) : [...state.types, type];
    onChange({ types: FINDING_TYPES.filter((t) => types.includes(t)) });
  }

  return (
    <aside className="filters">
      <fieldset>
        <legend>View</legend>
        <div className="segmented" role="radiogroup">
          {(['all', 'unique'] as const).map((view) => (
            <label key={view} className={state.view === view ? 'selected' : undefined}>
              <input type="radio" name="view" value={view} checked={state.view === view} onChange={() => onChange({ view })} />
              {view === 'all' ? 'All results' : 'Unique results'}
            </label>
          ))}
        </div>
        <p className="hint">
          {state.view === 'all' ? 'Every record as collected.' : 'Copies of the same finding are grouped into one row.'}
        </p>
      </fieldset>

      <fieldset>
        <legend>Type</legend>
        {FINDING_TYPES.filter((type) => type !== 'unknown' || typeCounts?.unknown).map((type) => (
          <label key={type} className="check">
            <input type="checkbox" checked={state.types.includes(type)} onChange={() => toggleType(type)} />
            {TYPE_LABELS[type]}
            {DATA_TERMS[type] && <span className="muted"> ({DATA_TERMS[type]})</span>}
            <span className="count">{typeCounts?.[type] ?? 0}</span>
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Case</legend>
        <select aria-label="Case" value={state.caseId} onChange={(e) => onChange({ caseId: e.target.value })}>
          <option value="">All cases</option>
          {cases && <option value="none">No case ({cases.withoutCase})</option>}
          {cases?.cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} ({c.findings})
            </option>
          ))}
        </select>
      </fieldset>

      <fieldset>
        <legend>Observed (UTC)</legend>
        <label className="stacked">
          From
          <input type="date" value={state.from} onChange={(e) => onChange({ from: e.target.value })} />
        </label>
        <label className="stacked">
          To
          <input type="date" value={state.to} onChange={(e) => onChange({ to: e.target.value })} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Data issues</legend>
        <select aria-label="Data issues" value={state.issues} onChange={(e) => onChange({ issues: e.target.value as SearchState['issues'] })}>
          <option value="">Any</option>
          <option value="true">Only with issues</option>
          <option value="false">Only without issues</option>
        </select>
      </fieldset>
    </aside>
  );
}
