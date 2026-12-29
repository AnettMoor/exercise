import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_SEARCH, findingHash, lastPage, parseHash, searchHash, searchPath, typeOptions, type SearchState } from '../src/lib/route.ts';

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

test('the unknown type is offered when there are such findings or it is selected', () => {
  assert.ok(!typeOptions(undefined, []).includes('unknown'));
  assert.ok(!typeOptions({ unknown: 0, ip: 3 }, ['ip']).includes('unknown'));
  assert.ok(typeOptions({ unknown: 2 }, []).includes('unknown'));
  // A link with type=unknown and no unknown findings: the filter must stay visible to untick.
  assert.ok(typeOptions({ ip: 3 }, ['unknown']).includes('unknown'));
  assert.ok(typeOptions(undefined, ['unknown']).includes('unknown'));
});
