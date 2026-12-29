import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_SEARCH,
  findingHash,
  hasQuery,
  lastPage,
  parseHash,
  previousPage,
  resultRange,
  searchHash,
  searchPath,
  TYPE_PROBLEMS,
  typeProblemCount,
  type SearchState,
} from '../src/lib/route.ts';

const full: SearchState = {
  q: 'phishing "leaked chat" & 100%',
  types: ['ip', 'username'],
  caseId: 'C-101',
  hasIssues: 'true',
  typeProblem: true,
  from: '2026-09-01',
  to: '2026-09-30',
  view: 'unique',
  sort: 'oldest',
  page: 3,
};

test('a search survives the round trip through the hash', () => {
  assert.deepEqual(parseHash(searchHash(full)), { name: 'search', search: full });
  assert.deepEqual(parseHash(searchHash(EMPTY_SEARCH)), { name: 'search', search: EMPTY_SEARCH });
  assert.equal(searchHash(EMPTY_SEARCH), '#/');
});

test('an empty hash is the empty search', () => {
  assert.deepEqual(parseHash(''), { name: 'search', search: EMPTY_SEARCH });
  assert.deepEqual(parseHash('#'), { name: 'search', search: EMPTY_SEARCH });
});

test('finding links', () => {
  const id = '0190a3b4-0000-8000-8000-000000000001';
  assert.deepEqual(parseHash(findingHash(id)), { name: 'finding', id });
});

test('values that do not fit are dropped, not passed on', () => {
  const { search } = parseHash('#/?type=alias,ip,<script>&case=101&hasIssues=maybe&from=yesterday&view=x&sort=score&page=-2') as {
    search: SearchState;
  };
  assert.deepEqual(search, { ...EMPTY_SEARCH, types: ['ip'] });
});

test('the hash names the issues filter as the API does', () => {
  assert.match(searchHash(full), /[?&]hasIssues=true(&|$)/);
  const { search } = parseHash('#/?issues=false') as { search: SearchState };
  assert.equal(search.hasIssues, '');
});

test('a case id in any spelling the backend accepts is read as C-104', () => {
  for (const spelling of ['C-104', 'c-104', 'c104', 'C104']) {
    const { search } = parseHash(`#/?case=${spelling}`) as { search: SearchState };
    assert.equal(search.caseId, 'C-104');
  }
  assert.equal((parseHash('#/?case=none') as { search: SearchState }).search.caseId, 'none');
});

test('the API request maps the page to an offset and trims the query', () => {
  const path = searchPath({ ...full, q: '  phishing  ' });
  const params = new URLSearchParams(path.split('?')[1]);
  assert.equal(path.split('?')[0], '/api/findings');
  assert.equal(params.get('q'), 'phishing');
  assert.equal(params.get('type'), 'ip,username');
  assert.equal(params.get('hasIssues'), 'true');
  assert.equal(params.get('offset'), '40');
  assert.equal(params.get('limit'), '20');
  assert.equal(new URLSearchParams(searchPath({ ...EMPTY_SEARCH, q: '   ' }).split('?')[1]).has('q'), false);
});

test('finding links by source id', () => {
  assert.deepEqual(parseHash('#/f/F-10578'), { name: 'finding', id: 'F-10578' });
});

test('a finding link with a malformed percent-encoding is kept as written', () => {
  assert.deepEqual(parseHash('#/f/%E0'), { name: 'finding', id: '%E0' });
});

test('pagination stops at the last page the API accepts', () => {
  assert.equal(lastPage(0), 1);
  assert.equal(lastPage(41), 3);
  assert.equal(lastPage(10_020), 501);
  assert.equal(lastPage(500_000), 501);
  // The last page's offset is the API's maximum.
  const path = searchPath({ ...EMPTY_SEARCH, page: lastPage(500_000) });
  assert.equal(new URLSearchParams(path.split('?')[1]).get('offset'), '10000');
});

test('a hash that is not an app route still gives an app route back', () => {
  for (const hash of ['#evil', '#?q=phishing', '#javascript:alert(1)', '']) {
    const route = parseHash(hash);
    assert.equal(route.name, 'search');
    if (route.name === 'search') assert.ok(searchHash(route.search).startsWith('#/'), hash);
  }
  const route = parseHash('#?q=phishing');
  assert.equal(route.name === 'search' && searchHash(route.search), '#/?q=phishing');
});

test('the type problem filter asks the API for either type issue', () => {
  const state = { ...EMPTY_SEARCH, typeProblem: true };
  assert.equal(new URLSearchParams(searchPath(state).split('?')[1]).get('issue'), 'type_mismatch,unknown_type');
  assert.equal(searchHash(state), '#/?issue=type_mismatch%2Cunknown_type');
  assert.equal(new URLSearchParams(searchPath(EMPTY_SEARCH).split('?')[1]).get('issue'), null);
});

test('a link reads the type problem filter in any order, and only with both issues', () => {
  const read = (hash: string) => {
    const route = parseHash(hash);
    return route.name === 'search' && route.search.typeProblem;
  };
  assert.equal(read(`#/?issue=${TYPE_PROBLEMS.join(',')}`), true);
  assert.equal(read('#/?issue=unknown_type,type_mismatch'), true);
  assert.equal(read('#/?issue=type_mismatch'), false);
  assert.equal(read('#/?issue=everything'), false);
});

test('a link with a type problem and "without issues" keeps the type problem', () => {
  const route = parseHash('#/?issue=type_mismatch,unknown_type&hasIssues=false');
  assert.equal(route.name === 'search' && route.search.typeProblem, true);
  assert.equal(route.name === 'search' && route.search.hasIssues, '');
});

test('the result range counts from the page, and a page past the last result shows only the total', () => {
  assert.equal(resultRange(1, 20, 1032), '1-20 of 1032');
  assert.equal(resultRange(52, 12, 1032), '1021-1032 of 1032');
  // page=101: offset 2000, no items. It used to read "2001-2000 of 1032".
  assert.equal(resultRange(101, 0, 1032), '1032');
});

test('previous from a page past the last result goes to the last page', () => {
  assert.equal(previousPage(3, 1032), 2);
  assert.equal(previousPage(101, 1032), 52);
  assert.equal(previousPage(5, 0), 1);
});

test('spaces and quote marks alone are no query, as for the API', () => {
  for (const q of ['', '   ', '""', ' " " ', '\t\n']) assert.equal(hasQuery(q), false, JSON.stringify(q));
  for (const q of ['x', ' phishing ', '"leaked chat"', '10']) assert.equal(hasQuery(q), true, q);
});

test('the type problem count adds both type issues and nothing else', () => {
  assert.equal(typeProblemCount({ type_mismatch: 5, unknown_type: 1, missing_notes: 7 }), 6);
  assert.equal(typeProblemCount({ missing_notes: 7 }), 0);
  assert.equal(typeProblemCount(undefined), 0);
});
