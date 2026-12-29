import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBySourceId, getFinding } from '../../src/application/get-finding.js';
import type { FindingRepository, SearchCriteria, SearchPage, StoredFinding } from '../../src/application/ports.js';
import { searchFindings } from '../../src/application/search-findings.js';
import type { Finding } from '../../src/domain/finding.js';

class FakeSearch implements Pick<FindingRepository, 'search'> {
  criteria: SearchCriteria | undefined;
  async search(criteria: SearchCriteria): Promise<SearchPage> {
    this.criteria = criteria;
    return { total: 0, items: [], typeCounts: {}, issueCounts: {} };
  }
}

test('defaults: 20 results, all records, relevance with a query, newest without', async () => {
  const repository = new FakeSearch();
  await searchFindings(repository, { query: 'phishing' });
  assert.equal(repository.criteria?.limit, 20);
  assert.equal(repository.criteria?.offset, 0);
  assert.equal(repository.criteria?.view, 'all');
  assert.equal(repository.criteria?.sort, 'relevance');

  await searchFindings(repository, {});
  assert.equal(repository.criteria?.sort, 'newest');
});

test('relevance without a query falls back to newest', async () => {
  const repository = new FakeSearch();
  await searchFindings(repository, { query: '  ', sort: 'relevance' });
  assert.equal(repository.criteria?.sort, 'newest');
});

test('limit and offset are clamped', async () => {
  const repository = new FakeSearch();
  await searchFindings(repository, { limit: 1000, offset: -5 });
  assert.deepEqual([repository.criteria?.limit, repository.criteria?.offset], [100, 0]);
  await searchFindings(repository, { limit: 0 });
  assert.equal(repository.criteria?.limit, 1);
  await searchFindings(repository, { limit: Number.NaN });
  assert.equal(repository.criteria?.limit, 1);
});

test('the query is parsed before it reaches the repository', async () => {
  const repository = new FakeSearch();
  await searchFindings(repository, { query: '"leaked chat" export' });
  assert.deepEqual(repository.criteria?.query, { text: 'leaked chat export', words: ['export'], phrases: ['leaked chat'] });
});

const finding = (id: string, sourceId: string): Finding => ({
  id,
  sourceId,
  type: 'email',
  typeRaw: 'email',
  entity: 'a@b.test',
  caseIds: ['C-101'],
  sourceLabel: 'chat.example',
  sourceUrl: 'https://chat.example/1',
  sourceRaw: 'https://chat.example/1',
  observedAt: new Date('2026-10-31T06:35:39Z'),
  observedRaw: '2026-10-31T06:35:39Z',
  notes: 'x',
  lang: 'en',
  issues: [],
  duplicateOf: null,
  ingestedAt: new Date(),
});

const ORIGINAL_ID = '00000000-0000-8000-8000-000000000001';
const raw = { id: 'F-10028', entity: 'a@b.test', observedAt: '2026-10-31T06:35:39Z' };
const original: StoredFinding = { finding: finding(ORIGINAL_ID, 'F-10028'), raw, exactKey: 'e1', dedupKey: 'd1' };
const exactCopy: StoredFinding = { finding: finding('00000000-0000-8000-8000-000000000002', 'F-20001'), raw: { ...raw, id: 'F-20001' }, exactKey: 'e1', dedupKey: 'd1' };
const nearCopy: StoredFinding = {
  finding: finding('00000000-0000-8000-8000-000000000003', 'F-20016'),
  raw: { ...raw, id: 'F-20016', observedAt: 1793428539000 },
  exactKey: 'e2',
  dedupKey: 'd1',
};

const detailRepository: Pick<FindingRepository, 'getById' | 'getCopyGroup' | 'getRelated' | 'findBySourceId'> = {
  getById: async (id) => (id === ORIGINAL_ID ? original : null),
  getCopyGroup: async () => [original, exactCopy, nearCopy],
  getRelated: async () => [],
  findBySourceId: async (sourceId) => (sourceId.toLowerCase() === 'f-10028' ? [original.finding] : []),
};

test('a finding comes with its copies, marked exact or near, with the fields that differ', async () => {
  const detail = await getFinding(detailRepository, ORIGINAL_ID);
  assert.ok(detail);
  assert.deepEqual(detail.raw, raw);
  assert.deepEqual(
    detail.copies.map((c) => [c.finding.sourceId, c.exact, c.differences]),
    [
      ['F-20001', true, []],
      ['F-20016', false, ['observedAt']],
    ],
  );
});

test('an unknown or malformed id gives null without querying', async () => {
  assert.equal(await getFinding(detailRepository, '00000000-0000-8000-8000-000000000099'), null);
  assert.equal(await getFinding({ ...detailRepository, getById: async () => assert.fail('queried') }, 'F-10028'), null);
  assert.equal(await getFinding({ ...detailRepository, getById: async () => assert.fail('queried') }, "1' OR '1'='1"), null);
});

test('source id lookup is trimmed, takes the search box spellings and returns a list', async () => {
  for (const spelling of [' F-10028 ', 'f-10028', 'f10028', '10028']) {
    assert.equal((await findBySourceId(detailRepository, spelling)).length, 1, spelling);
  }
  assert.deepEqual(await findBySourceId(detailRepository, '   '), []);
});
