import type { CasesResponse, FindingType, IssueCounts, TypeCounts } from '@findings/types';
import { ISSUE_TEXT, keysOf, TYPE_LABELS, VIEW_LABELS } from '../lib/format';
import { FINDING_TYPES, TYPE_PROBLEMS, typeProblemCount, type SearchState } from '../lib/route';
import { CaseFilter } from './CaseFilter';

interface Props {
  state: SearchState;
  typeCounts: TypeCounts | undefined;
  issueCounts: IssueCounts | undefined;
  cases: CasesResponse | undefined;
  onChange: (change: Partial<SearchState>) => void;
}

export function Filters({ state, typeCounts, issueCounts, cases, onChange }: Props) {
  function toggleType(type: FindingType) {
    const types = state.types.includes(type) ? state.types.filter((t) => t !== type) : [...state.types, type];
    onChange({ types: FINDING_TYPES.filter((t) => types.includes(t)) });
  }

  return (
    <aside className="filters">
      <fieldset>
        <legend>View</legend>
        <div className="segmented" role="radiogroup">
          {keysOf(VIEW_LABELS).map((view) => (
            <label key={view} className={state.view === view ? 'selected' : undefined}>
              <input type="radio" name="view" value={view} checked={state.view === view} onChange={() => onChange({ view })} />
              {VIEW_LABELS[view]}
            </label>
          ))}
        </div>
        <p className="hint">
          {state.view === 'all' ? 'Every record as collected.' : 'Copies of the same finding are grouped into one row.'}
        </p>
      </fieldset>

      <fieldset>
        <legend>Type</legend>
        {FINDING_TYPES.map((type) => (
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
        <select
          aria-label="Data issues"
          value={state.hasIssues}
          onChange={(e) => {
            const hasIssues = e.target.value as SearchState['hasIssues'];
            // Without issues there can't be a type problem.
            onChange({ hasIssues, typeProblem: hasIssues === 'false' ? false : state.typeProblem });
          }}
        >
          <option value="">Any</option>
          <option value="true">Only with issues</option>
          <option value="false">Only without issues</option>
        </select>
        <label className="check" title={TYPE_PROBLEMS.map((issue) => ISSUE_TEXT[issue]).join('\n')}>
          <input
            type="checkbox"
            checked={state.typeProblem}
            onChange={(e) => {
              const typeProblem = e.target.checked;
              onChange({ typeProblem, hasIssues: typeProblem && state.hasIssues === 'false' ? '' : state.hasIssues });
            }}
          />
          Type problem
          <span className="count">{typeProblemCount(issueCounts)}</span>
        </label>
      </fieldset>
    </aside>
  );
}
