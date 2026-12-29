// Search behaviour that doesn't need the real dataset: a few handmade findings.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { findBySourceId, getFinding } from '../../src/application/get-finding.js';
import { importFindings } from '../../src/application/import-findings.js';
import { listCases } from '../../src/application/list-cases.js';
import type { FindingSource } from '../../src/application/ports.js';
import { searchFindings } from '../../src/application/search-findings.js';
import { PostgresFindingRepository } from '../../src/infrastructure/postgres/finding-repository.js';
import { createMigratedDatabase, type TestDatabase } from './test-database.js';

let db: TestDatabase;
let repository: PostgresFindingRepository;

const base = { caseId: 'C-101', type: 'username', sourceUrl: 'https://forum.example/1', observedAt: '2026-09-01T10:00:00Z' };
const records = [
  { ...base, id: 'F-1', entity: 'salt_drift73', notes: 'Observed beaconing every 300s.' },
  { ...base, id: 'F-2', entity: 'saltXdrift73', notes: 'Price was 100% fake.' },
  { ...base, id: 'F-3', entity: 'Öökull', type: 'alias', caseId: ['C-101', 'C-102'], notes: 'Šifreeritud fail leiti serverist.' },
  { ...base, id: 'F-4', entity: 'onyx-quill.test', type: 'domain', caseId: null, observedAt: '2026-09-02T10:00:00Z', notes: 'Kasutaja märgiti õngitsuskampaanias.' },
  // A near copy of F-4: whitespace, other time format, tracking parameters.
  { ...base, id: 'F-5', entity: '  onyx-quill.test ', type: 'domain', caseId: null, observedAt: Date.parse('2026-09-02T10:00:00Z'), sourceUrl: 'https://forum.example/1?utm_source=x', notes: 'Kasutaja märgiti õngitsuskampaanias.' },
  { ...base, id: 'F-6', entity: 'onyx-quill.test', type: 'domain', observedAt: '2026-09-03T10:00:00Z', notes: 'Seen in phishing kit config for onyx-quill.test.' },
];

before(async () => {
  db = await createMigratedDatabase();
  repository = new PostgresFindingRepository(db.pool);
  const source: FindingSource = { read: async () => ({ location: 'fixture', declaredCount: null, records }) };
  await importFindings({ source, repository });
});

after(async () => {
  await db.drop();
});

const search = (query: string, extra = {}) => searchFindings(repository, { query, ...extra });
const ids = async (query: string, extra = {}) => (await search(query, extra)).items.map((h) => h.finding.sourceId).sort();

test('hostile input is just text', async () => {
  for (const query of ["x' OR 1=1 --", "'; DROP TABLE findings; --", '&|!:*()<->', '\\', '%%', '__']) {
    const page = await search(query);
    assert.equal(page.total, 0, query);
  }
  const { rows } = await db.pool.query<{ count: number }>('SELECT count(*)::int AS count FROM findings');
  assert.equal(rows[0]?.count, records.length);
});

test('a query of only quotes is empty and lists everything', async () => {
  assert.equal((await search('"')).total, records.length);
  assert.equal((await search('""')).total, records.length);
});

test('a quoted phrase turns off near-miss matching', async () => {
  assert.equal((await search('"every beaconing"')).total, 0);
  assert.deepEqual(await ids('"beaconing every"'), ['F-1']);
});

test('search as you type: every prefix of the query already finds the finding', async () => {
  const input = 'phishing kit';
  for (let i = 1; i <= input.length; i++) {
    const found = await ids(input.slice(0, i));
    assert.ok(found.includes('F-6'), `${input.slice(0, i)}: ${found.join(',')}`);
  }
  assert.deepEqual(await ids('phishing ki', { view: 'unique' }), ['F-6']); // ki as the start of kit, not a whole word
});

test('only the last word is a prefix; a short finished word is matched whole', async () => {
  const typing = await search('every b');
  assert.deepEqual(typing.items.map((h) => [h.finding.sourceId, h.matchedBy.includes('text')]), [['F-1', true]]);
  const finished = await search('b every');
  assert.ok(finished.items.every((h) => !h.matchedBy.includes('text')));
});

test('an unclosed quote while typing is searched as words', async () => {
  assert.deepEqual(await ids('"beaconing ev'), ['F-1']);
});

test('LIKE wildcards in the query match literally', async () => {
  assert.deepEqual(await ids('t_d'), ['F-1']); // not saltXdrift73
  assert.deepEqual(await ids('100%'), ['F-2']);
});

test('an exact entity ranks first and is fully highlighted', async () => {
  const page = await search('SALT_DRIFT73');
  assert.equal(page.items[0]?.finding.sourceId, 'F-1');
  assert.ok(page.items[0]?.matchedBy.includes('exact_entity'));
  assert.deepEqual(page.items[0]?.highlights.entity, [[0, 12]]);
});

test('highlight ranges cover exactly the matched words', async () => {
  const [hit] = (await search('serverile')).items;
  const notes = hit?.finding.notes ?? '';
  assert.deepEqual(hit?.highlights.notes.map(([a, b]) => notes.slice(a, b)), ['serverist']);

  const [compound] = (await search('kampaania', { view: 'unique' })).items;
  const text = compound?.finding.notes ?? '';
  assert.deepEqual(compound?.highlights.notes.map(([a, b]) => text.slice(a, b)), ['kampaania']);
});

test('cross-language: phishing finds the Estonian note too, highlighted', async () => {
  const page = await search('phishing', { view: 'unique' });
  assert.deepEqual(page.items.map((h) => h.finding.sourceId).sort(), ['F-4', 'F-6']);
  const estonian = page.items.find((h) => h.finding.sourceId === 'F-4');
  const notes = estonian?.finding.notes ?? '';
  assert.deepEqual(estonian?.highlights.notes.map(([a, b]) => notes.slice(a, b)), ['õngitsuskampaanias']);
});

test('several words: each may match inside an Estonian compound, in any order', async () => {
  for (const query of ['phishing kampaania', 'kampaania phishing', 'õngitsus campaign', 'kasutaja kampaania']) {
    assert.deepEqual(await ids(query), ['F-4', 'F-5'], query);
  }
  const [hit] = (await search('phishing kampaania', { view: 'unique' })).items;
  const notes = hit?.finding.notes ?? '';
  assert.deepEqual(hit?.highlights.notes.map(([a, b]) => notes.slice(a, b)), ['õngitsuskampaanias']);
  assert.deepEqual(hit?.matchedBy, ['notes_substring']);
});

test('a translation is found inside a compound', async () => {
  const [hit] = (await search('campaign', { view: 'unique' })).items;
  const notes = hit?.finding.notes ?? '';
  assert.equal(hit?.finding.sourceId, 'F-4');
  assert.deepEqual(hit?.highlights.notes.map(([a, b]) => notes.slice(a, b)), ['kampaania']);
});

test('every word still has to match, and short words are not looked for inside other words', async () => {
  assert.deepEqual(await ids('phishing beaconing'), []);
  assert.deepEqual(await ids('kampaania kit'), []); // kit is not a piece of anything in F-4
});

test('the unique view shows one row per copy group with its size', async () => {
  const all = await search('onyx-quill.test');
  const unique = await search('onyx-quill.test', { view: 'unique' });
  assert.equal(all.total, 3);
  assert.equal(unique.total, 2);
  const group = unique.items.find((h) => h.finding.sourceId === 'F-4');
  assert.equal(group?.groupSize, 2);
});

test('the unique view shows the copy that matched when the original does not', async () => {
  const unique = await search('F-5', { view: 'unique' });
  assert.equal(unique.total, 1);
  assert.deepEqual(unique.items.map((h) => [h.finding.sourceId, h.groupSize]), [['F-5', 2]]);
  assert.deepEqual(unique.typeCounts, { domain: 1 });
});

test('filters: type, case, no case, source, time range, issues', async () => {
  assert.deepEqual(await ids('', { filters: { types: ['pseudonym'] } }), ['F-3']);
  assert.deepEqual(await ids('', { filters: { caseId: 'C-102' } }), ['F-3']);
  assert.deepEqual(await ids('', { filters: { caseId: null } }), ['F-4', 'F-5']);
  assert.equal((await search('', { filters: { source: 'forum.example' } })).total, records.length);
  assert.deepEqual(await ids('', { filters: { from: new Date('2026-09-03T00:00:00Z') } }), ['F-6']);
  assert.deepEqual(await ids('', { filters: { to: new Date('2026-09-02T00:00:00Z') } }), ['F-1', 'F-2', 'F-3']);
  assert.deepEqual(await ids('', { filters: { issues: ['missing_case'] } }), ['F-4', 'F-5']);
  // Any of the issues, not all of them.
  assert.deepEqual(await ids('', { filters: { issues: ['missing_case', 'unknown_type'] } }), ['F-4', 'F-5']);
  assert.deepEqual(await ids('', { filters: { issues: ['unknown_type'] } }), []);
});

test('type counts ignore the type filter, the total respects it', async () => {
  const page = await search('', { filters: { types: ['domain'] } });
  assert.equal(page.total, 3);
  assert.deepEqual(page.typeCounts, { username: 2, pseudonym: 1, domain: 3 });
});

test('issue counts ignore the issue filter and respect the others', async () => {
  // F-4 and F-5 have no case.
  assert.deepEqual((await search('')).issueCounts, { missing_case: 2 });
  assert.deepEqual((await search('', { filters: { issues: ['unknown_type'] } })).issueCounts, { missing_case: 2 });
  assert.deepEqual((await search('', { filters: { types: ['username'] } })).issueCounts, {});
  assert.deepEqual((await search('', { filters: { caseId: 'C-101' } })).issueCounts, {});
  // F-5 is a copy of F-4, so the unique view counts them once.
  assert.deepEqual((await search('', { view: 'unique' })).issueCounts, { missing_case: 1 });
});

test('sorting and paging', async () => {
  const newest = await search('', { sort: 'newest', limit: 2 });
  assert.equal(newest.items[0]?.finding.sourceId, 'F-6');
  assert.equal(newest.items.length, 2);
  assert.equal(newest.total, records.length);
  const beyond = await search('', { offset: 100 });
  assert.deepEqual([beyond.items.length, beyond.total], [0, records.length]);
});

test('a typo is found only when nothing matches exactly', async () => {
  assert.deepEqual(await ids('salt_drfit73'), ['F-1']);
  const [hit] = (await search('salt_drfit73')).items;
  assert.deepEqual(hit?.matchedBy, ['fuzzy']);
});

test('a typo match in one type does not appear when another type matches exactly', async () => {
  // onyx-quill.test matches domains exactly; the typo fallback stays off under a type filter too.
  const page = await search('onyx-quill', { filters: { types: ['username'] } });
  assert.deepEqual([page.total, page.items.length], [0, 0]);
  assert.equal(page.typeCounts.domain, 3);
});

test('the total always equals the number of results on a single page', async () => {
  for (const query of ['salt_drfit73', 'onyx-quill', 'salt', 'beaconing']) {
    for (const type of ['username', 'domain', 'pseudonym'] as const) {
      const page = await search(query, { filters: { types: [type] }, limit: 100 });
      assert.equal(page.total, page.items.length, `${query} / ${type}`);
    }
  }
});

test('timestamps come back as UTC instants', async () => {
  const [hit] = (await search('Öökull')).items;
  assert.equal(hit?.finding.observedAt?.toISOString(), '2026-09-01T10:00:00.000Z');
});

test('a finding shows its copies with the fields that differ, and related sightings', async () => {
  const [original] = (await search('', { filters: { caseId: null }, sort: 'oldest', view: 'unique' })).items;
  const detail = await getFinding(repository, original!.finding.id);
  assert.deepEqual(
    detail?.copies.map((c) => [c.finding.sourceId, c.exact, c.differences]),
    [['F-5', false, ['entity', 'observedAt', 'sourceUrl']]],
  );
  assert.deepEqual(detail?.related.map((f) => f.sourceId), ['F-6']);
});

test('a source id can be searched without its F-, like a case id without its C-', async () => {
  for (const query of ['3', 'f3', 'F-3']) {
    const page = await search(query);
    assert.equal(page.items[0]?.finding.sourceId, 'F-3', query);
    assert.ok(page.items[0]?.matchedBy.includes('source_id'), query);
  }
});

test('lookup by source id, in any spelling the search box accepts', async () => {
  for (const spelling of ['F-3', 'f-3', 'f3', '3']) {
    assert.deepEqual((await findBySourceId(repository, spelling)).map((f) => f.entity), ['Öökull'], spelling);
  }
  assert.deepEqual(await findBySourceId(repository, 'F-999'), []);
});

test('cases list counts per case and findings without a case', async () => {
  const { cases, withoutCase } = await listCases(repository);
  assert.equal(withoutCase, 2);
  const c101 = cases.find((c) => c.id === 'C-101');
  assert.equal(c101?.findings, 4);
  assert.deepEqual(c101?.types, { username: 2, pseudonym: 1, domain: 1 });
  assert.equal(cases.find((c) => c.id === 'C-102')?.findings, 1);
});
