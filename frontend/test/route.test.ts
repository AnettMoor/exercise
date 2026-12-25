import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_SEARCH, findingHash, parseHash, searchHash, searchPath, type SearchState } from '../src/lib/route.ts';

const full: SearchState = {
  q: 'phishing "leaked chat" & 100%',
  types: ['ip', 'username'],
  caseId: 'C-101',
  hasIssues: 'true',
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
  const { search } = parseHash('#/?type=alias,ip,<script>&case=101&issues=maybe&from=yesterday&view=x&sort=score&page=-2') as {
    search: SearchState;
  };
  assert.deepEqual(search, { ...EMPTY_SEARCH, types: ['ip'] });
});

test('the hash names the issues filter as the API does, and still reads the old name', () => {
  assert.match(searchHash(full), /[?&]hasIssues=true(&|$)/);
  assert.doesNotMatch(searchHash(full), /[?&]issues=/);
  const old = parseHash('#/?issues=false') as { search: SearchState };
  assert.equal(old.search.hasIssues, 'false');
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
