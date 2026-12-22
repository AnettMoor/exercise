// The app's state lives in the URL hash, so a search can be shared and the back button works.
//   #/?q=phishing&type=ip,email&view=unique&page=2   search
//   #/f/<finding id>                                   one finding
import type { FindingType } from '@findings/types';

export const FINDING_TYPES: FindingType[] = ['domain', 'ip', 'email', 'username', 'pseudonym', 'wallet', 'unknown'];
export const PAGE_SIZE = 20;

export type View = 'all' | 'unique';
export type Sort = 'relevance' | 'newest' | 'oldest';
export type IssueFilter = '' | 'true' | 'false';

export interface SearchState {
  q: string;
  types: FindingType[];
  caseId: string; // '' any, 'none' without a case, or C-123
  issues: IssueFilter;
  from: string; // YYYY-MM-DD, UTC
  to: string;
  view: View;
  sort: Sort | ''; // '' lets the API choose: relevance with a query, newest without
  page: number;
}

export type Route = { name: 'search'; search: SearchState } | { name: 'finding'; id: string };

export const EMPTY_SEARCH: SearchState = {
  q: '',
  types: [],
  caseId: '',
  issues: '',
  from: '',
  to: '',
  view: 'all',
  sort: '',
  page: 1,
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CASE = /^(none|C-\d+)$/;

// Anything that doesn't fit is dropped, so a hand-edited or old link still opens.
export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '');
  const finding = /^\/f\/([^/?#]+)$/.exec(path);
  if (finding?.[1]) return { name: 'finding', id: decodeURIComponent(finding[1]) };

  const params = new URLSearchParams(path.split('?')[1] ?? '');
  const pick = <T extends string>(value: string | null, allowed: readonly T[]): T | undefined =>
    allowed.find((option) => option === value);
  const page = Number(params.get('page'));

  return {
    name: 'search',
    search: {
      q: params.get('q') ?? '',
      types: (params.get('type') ?? '').split(',').flatMap((t) => pick(t, FINDING_TYPES) ?? []),
      caseId: CASE.test(params.get('case') ?? '') ? params.get('case')! : '',
      issues: pick(params.get('issues'), ['true', 'false'] as const) ?? '',
      from: DATE.test(params.get('from') ?? '') ? params.get('from')! : '',
      to: DATE.test(params.get('to') ?? '') ? params.get('to')! : '',
      view: pick(params.get('view'), ['all', 'unique'] as const) ?? 'all',
      sort: pick(params.get('sort'), ['relevance', 'newest', 'oldest'] as const) ?? '',
      page: Number.isInteger(page) && page >= 1 ? page : 1,
    },
  };
}

export function searchHash(state: SearchState): string {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.types.length) params.set('type', state.types.join(','));
  if (state.caseId) params.set('case', state.caseId);
  if (state.issues) params.set('issues', state.issues);
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  if (state.view !== 'all') params.set('view', state.view);
  if (state.sort) params.set('sort', state.sort);
  if (state.page > 1) params.set('page', String(state.page));
  const query = params.toString();
  return query ? `#/?${query}` : '#/';
}

export function findingHash(id: string): string {
  return `#/f/${encodeURIComponent(id)}`;
}

// The API request for a search state.
export function searchPath(state: SearchState): string {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.types.length) params.set('type', state.types.join(','));
  if (state.caseId) params.set('case', state.caseId);
  if (state.issues) params.set('hasIssues', state.issues);
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  if (state.view !== 'all') params.set('view', state.view);
  if (state.sort) params.set('sort', state.sort);
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String((state.page - 1) * PAGE_SIZE));
  return `/api/findings?${params}`;
}
