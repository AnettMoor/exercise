import { useEffect, useRef, useState } from 'react';
import { MAX_QUERY_LENGTH, type CasesResponse, type SearchResponse } from '@findings/types';
import { useApi } from '../lib/api';
import { SORT_LABELS } from '../lib/format';
import { navigate } from '../lib/navigation';
import { hasQuery, parseHash, resultRange, searchHash, searchPath, type SearchState } from '../lib/route';
import { ErrorBox } from './ErrorBox';
import { Filters } from './Filters';
import { Pagination } from './Pagination';
import { ResultItem } from './ResultItem';

const TYPING_DELAY_MS = 150;

export function SearchPage({ state }: { state: SearchState }) {
  const [text, setText] = useState(state.q);
  const [syncedQ, setSyncedQ] = useState(state.q);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The query changed from outside (back button, a shared link): show it in the box.
  if (state.q !== syncedQ) {
    setSyncedQ(state.q);
    setText(state.q);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  const search = useApi<SearchResponse>(searchPath(state));
  const cases = useApi<CasesResponse>('/api/cases');

  // Reads the current route when it fires, so a filter changed meanwhile is kept.
  function updateQuery(q: string, delay: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const current = parseHash(window.location.hash);
      const base = current.name === 'search' ? current.search : state;
      navigate(searchHash({ ...base, q, page: 1 }), { replace: true });
    }, delay);
  }

  function change(change: Partial<SearchState>) {
    navigate(searchHash({ ...state, ...change, page: change.page ?? 1 }));
  }

  const data = search.data;

  return (
    <div className="layout">
      <Filters state={state} typeCounts={data?.typeCounts} issueCounts={data?.issueCounts} cases={cases.data} onChange={change} />
      <section className="results">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            updateQuery(text, 0);
          }}
        >
          <input
            type="search"
            className="query"
            aria-label="Search findings"
            placeholder="Search entities and notes: an IP, domain, email, name or words"
            value={text}
            // Keeps typing near the server's character limit. The server counts after
            // collapsing spaces and removing hidden characters, so the two can differ slightly.
            maxLength={MAX_QUERY_LENGTH}
            autoFocus
            onChange={(e) => {
              setText(e.target.value);
              updateQuery(e.target.value, TYPING_DELAY_MS);
            }}
          />
          <select aria-label="Sort" value={state.sort} onChange={(e) => change({ sort: e.target.value as SearchState['sort'] })}>
            <option value="">{hasQuery(state.q) ? SORT_LABELS.relevance : SORT_LABELS.newest}</option>
            <option value="newest">{SORT_LABELS.newest}</option>
            <option value="oldest">{SORT_LABELS.oldest}</option>
          </select>
        </form>

        <p className="summary" aria-live="polite">
          {search.error
            ? ''
            : data
              ? data.total === 0
                ? 'No findings match.'
                : `${resultRange(state.page, data.items.length, data.total)} ${state.view === 'unique' ? 'unique findings' : 'records'}`
              : 'Loading...'}
          {search.loading && data && <span className="muted"> updating...</span>}
        </p>

        {search.error && <ErrorBox onRetry={search.retry}>Search failed: {search.error.message}</ErrorBox>}

        {data && data.items.length > 0 && (
          <ol className={`result-list${search.loading ? ' stale' : ''}`}>
            {data.items.map((hit) => (
              <ResultItem key={hit.finding.id} hit={hit} />
            ))}
          </ol>
        )}

        {data && data.total > 0 && data.items.length === 0 && (
          <p>
            This page is past the last result.{' '}
            <button type="button" className="small" onClick={() => change({ page: 1 })}>
              Go to the first page
            </button>
          </p>
        )}

        {data && <Pagination page={state.page} total={data.total} onPage={(page) => change({ page })} />}
      </section>
    </div>
  );
}
