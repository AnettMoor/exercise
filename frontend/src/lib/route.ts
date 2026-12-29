// The app's state lives in the URL hash, so a search can be shared and the back button works.
//   #/?q=phishing&type=ip,email&view=unique&page=2   search, filters named as in the API
//   #/f/<finding id>                                   one finding
import { MAX_OFFSET, parseCaseId, type FindingType, type IssueCounts, type IssueFlag, type SearchSort, type SearchView } from '@findings/types';
import { keysOf, SORT_LABELS, TYPE_LABELS, VIEW_LABELS } from './format';

export const FINDING_TYPES = keysOf(TYPE_LABELS);
const VIEWS = keysOf(VIEW_LABELS);
const SORTS = keysOf(SORT_LABELS);
export const PAGE_SIZE = 20;

// The last page the API can return for `total` results.
export function lastPage(total: number): number {
  return Math.max(1, Math.min(Math.ceil(total / PAGE_SIZE), Math.floor(MAX_OFFSET / PAGE_SIZE) + 1));
}

// Whether the API sees a query in `q`. It drops spaces and quote marks first, so `  ` and `""` are
// no query, and the API sorts newest first rather than by relevance.
export function hasQuery(q: string): boolean {
  return q.replace(/["\s]/g, '') !== '';
}

// The page before `page`. From a page past the last one (an old or hand-edited link), the last page.
export function previousPage(page: number, total: number): number {
  return Math.max(1, Math.min(page - 1, lastPage(total)));
}

// `21-40 of 1032` for the results on `page`. A page past the last result has no range, only the total.
export function resultRange(page: number, shown: number, total: number): string {
  if (shown === 0) return String(total);
  const first = (page - 1) * PAGE_SIZE + 1;
  return `${first}-${first + shown - 1} of ${total}`;
}

export type IssueFilter = '' | 'true' | 'false';

// The issues behind the "Type problem" filter: a declared type that contradicts the entity, and a
// type that is missing or not one we know.
export const TYPE_PROBLEMS: readonly IssueFlag[] = ['type_mismatch', 'unknown_type'];

// Findings with a type problem. The cleaner gives a finding one of the two flags at most, so the
// counts add up without counting a finding twice.
export function typeProblemCount(issueCounts: IssueCounts | undefined): number {
  return TYPE_PROBLEMS.reduce((sum, issue) => sum + (issueCounts?.[issue] ?? 0), 0);
}

export interface SearchState {
  q: string;
  types: FindingType[];
  caseId: string; // '' any, 'none' without a case, or C-123
  hasIssues: IssueFilter;
  typeProblem: boolean; // only findings with one of TYPE_PROBLEMS
  from: string; // YYYY-MM-DD, UTC
  to: string;
  view: SearchView;
  sort: SearchSort | ''; // '' lets the API choose: relevance with a query, newest without
  page: number;
}

export type Route = { name: 'search'; search: SearchState } | { name: 'finding'; id: string };

export const EMPTY_SEARCH: SearchState = {
  q: '',
  types: [],
  caseId: '',
  hasIssues: '',
  typeProblem: false,
  from: '',
  to: '',
  view: 'all',
  sort: '',
  page: 1,
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// none, or a case id in a spelling the backend accepts (C-104, c-104, c104), written as C-104.
function caseParam(value: string | null): string {
  if (value === 'none') return value;
  return parseCaseId(value ?? '') ?? '';
}

// A malformed percent-encoding (`%E0`) is kept as written, so the API answers that no such
// finding exists instead of the page failing to render.
function decodeId(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// Anything that doesn't fit is dropped, so a hand-edited or old link still opens.
export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '');
  const finding = /^\/f\/([^/?#]+)$/.exec(path);
  if (finding?.[1]) return { name: 'finding', id: decodeId(finding[1]) };

  const params = new URLSearchParams(path.split('?')[1] ?? '');
  const pick = <T extends string>(value: string | null, allowed: readonly T[]): T | undefined =>
    allowed.find((option) => option === value);
  const page = Number(params.get('page'));
  const issues = (params.get('issue') ?? '').split(',');
  const typeProblem = TYPE_PROBLEMS.every((issue) => issues.includes(issue));
  const hasIssues = pick(params.get('hasIssues'), ['true', 'false'] as const) ?? '';

  return {
    name: 'search',
    search: {
      q: params.get('q') ?? '',
      types: (params.get('type') ?? '').split(',').flatMap((t) => pick(t, FINDING_TYPES) ?? []),
      caseId: caseParam(params.get('case')),
      // A finding with a type problem has an issue, so "without issues" can't go with it.
      hasIssues: typeProblem && hasIssues === 'false' ? '' : hasIssues,
      typeProblem,
      from: DATE.test(params.get('from') ?? '') ? params.get('from')! : '',
      to: DATE.test(params.get('to') ?? '') ? params.get('to')! : '',
      view: pick(params.get('view'), VIEWS) ?? 'all',
      sort: pick(params.get('sort'), SORTS) ?? '',
      page: Number.isInteger(page) && page >= 1 ? page : 1,
    },
  };
}

// The query and filters as the API names them. The hash and the API request differ only in the
// page: a page number in the hash, limit and offset for the API.
function filterParams(state: SearchState, q: string): URLSearchParams {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (state.types.length) params.set('type', state.types.join(','));
  if (state.caseId) params.set('case', state.caseId);
  if (state.hasIssues) params.set('hasIssues', state.hasIssues);
  if (state.typeProblem) params.set('issue', TYPE_PROBLEMS.join(','));
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  if (state.view !== 'all') params.set('view', state.view);
  if (state.sort) params.set('sort', state.sort);
  return params;
}

export function searchHash(state: SearchState): string {
  const params = filterParams(state, state.q);
  if (state.page > 1) params.set('page', String(state.page));
  const query = params.toString();
  return query ? `#/?${query}` : '#/';
}

export function findingHash(id: string): string {
  return `#/f/${encodeURIComponent(id)}`;
}

// The API request for a search state.
export function searchPath(state: SearchState): string {
  const params = filterParams(state, state.q.trim());
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String((state.page - 1) * PAGE_SIZE));
  return `/api/findings?${params}`;
}
