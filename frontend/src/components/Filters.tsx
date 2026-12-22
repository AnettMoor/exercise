import type { CasesResponse, FindingType } from '@findings/types';
import { TYPE_LABELS } from '../lib/format';
import { FINDING_TYPES, type SearchState } from '../lib/route';
import { CaseFilter } from './CaseFilter';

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
            <span className="count">{typeCounts?.[type] ?? 0}</span>
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Case</legend>
        <CaseFilter value={state.caseId} cases={cases} onChange={(caseId) => onChange({ caseId })} />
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
