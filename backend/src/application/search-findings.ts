import { parseQuery } from '../domain/search/query.js';
import type { FindingRepository, SearchFilters, SearchPage, SearchSort, SearchView } from './ports.js';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export interface SearchRequest {
  query?: string;
  filters?: SearchFilters;
  view?: SearchView;
  sort?: SearchSort;
  limit?: number;
  offset?: number;
}

export async function searchFindings(
  repository: Pick<FindingRepository, 'search'>,
  request: SearchRequest,
  signal?: AbortSignal,
): Promise<SearchPage> {
  const query = parseQuery(request.query);
  const hasQuery = query.text !== '';
  let sort = request.sort ?? (hasQuery ? 'relevance' : 'newest');
  // Without a query there is nothing to rank by, so newest first.
  if (sort === 'relevance' && !hasQuery) sort = 'newest';

  return repository.search({
    query,
    filters: request.filters ?? {},
    view: request.view ?? 'all',
    sort,
    limit: clamp(Math.trunc(request.limit ?? DEFAULT_LIMIT), 1, MAX_LIMIT),
    offset: Math.max(0, Math.trunc(request.offset ?? 0)),
  }, signal);
}

function clamp(value: number, min: number, max: number): number {
  return Number.isNaN(value) ? min : Math.min(max, Math.max(min, value));
}
