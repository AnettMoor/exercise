import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { importFindings } from '../../src/application/import-findings.js';
import { cleanFinding } from '../../src/domain/normalize/finding.js';
import { JsonFindingSource } from '../../src/infrastructure/json-finding-source.js';
import { PostgresFindingRepository } from '../../src/infrastructure/postgres/finding-repository.js';
import { createMigratedDatabase, type TestDatabase } from './test-database.js';

let db: TestDatabase;
let repository: PostgresFindingRepository;
let dir: string;

before(async () => {
  db = await createMigratedDatabase();
  repository = new PostgresFindingRepository(db.pool);
  dir = await mkdtemp(path.join(tmpdir(), 'findings-ingest-'));
});

after(async () => {
  await db.drop();
  await rm(dir, { recursive: true, force: true });
});

let fileCounter = 0;

async function ingest(records: unknown[]) {
  fileCounter += 1;
  const file = path.join(dir, `findings-${fileCounter}.json`);
  await writeFile(file, JSON.stringify({ _meta: { count: records.length }, findings: records }));
  return importFindings({ source: new JsonFindingSource(file), repository });
}

async function row(sourceId: string) {
  const { rows } = await db.pool.query<{ id: string; observed_at: Date; observed_text: string; duplicate_of: string | null; issues: string[] }>(
    'SELECT id, observed_at, observed_at::text AS observed_text, duplicate_of, issues FROM findings WHERE source_id = $1 ORDER BY ingested_at',
    [sourceId],
  );
  return rows;
}

const first = {
  id: 'F-10327',
  caseId: 'C-109',
  entity: '198.51.100.237',
  type: 'ip',
  sourceUrl: 'https://archive.example/74361',
  observedAt: '2026-09-10T14:11:30+03:00',
  notes: 'Allikas on ebakindel, vajab kontrolli.',
};
const second = {
  id: 'F-10906',
  caseId: ['C-104', 'C-122'],
  entity: 'Öökull',
  type: 'alias',
  sourceUrl: 'https://chat.example/5',
  observedAt: 1789082402000,
  notes: 'Mentioned twice in leaked chat export.',
};

test('a file is loaded and timestamps are stored as UTC', async () => {
  const report = await ingest([first, second]);
  assert.equal(report.inserted, 2);

  const [stored] = await row('F-10327');
  assert.equal(stored?.observed_at.toISOString(), '2026-09-10T11:11:30.000Z');
  assert.equal(stored?.observed_text, '2026-09-10 11:11:30+00');
});

test('a finding in two cases is linked to both', async () => {
  const { rows } = await db.pool.query<{ case_id: string }>(
    `SELECT fc.case_id FROM finding_cases fc JOIN findings f ON f.id = fc.finding_id
     WHERE f.source_id = 'F-10906' ORDER BY fc.case_id`,
  );
  assert.deepEqual(rows.map((r) => r.case_id), ['C-104', 'C-122']);
});

test('re-running the same file changes nothing', async () => {
  const report = await ingest([first, second]);
  assert.deepEqual([report.inserted, report.updated, report.unchanged], [0, 0, 2]);
});

test('the same records with keys in another order are recognised', async () => {
  const reversed = [first, second].map((r) => Object.fromEntries(Object.entries(r).reverse()));
  const report = await ingest(reversed);
  assert.deepEqual([report.inserted, report.unchanged], [0, 2]);
});

test('a copy in a later file is linked to the row from the earlier import', async () => {
  const copy = { ...first, id: 'F-20099', observedAt: '2026-09-10T11:11:30Z', sourceUrl: 'https://archive.example/74361/' };
  const report = await ingest([copy]);
  assert.equal(report.inserted, 1);
  assert.equal(report.copies, 1);

  const [original] = await row('F-10327');
  const [stored] = await row('F-20099');
  assert.equal(stored?.duplicate_of, original?.id);
  assert.equal(original?.duplicate_of, null);
});

test('an id reused in a later file flags both rows', async () => {
  const report = await ingest([{ ...second, entity: 'tundra-ember.test', type: 'domain', caseId: 'C-116' }]);
  assert.equal(report.sharedSourceIds, 1);
  assert.equal(report.issues.duplicate_source_id, 1);
  const rows = await row('F-10906');
  assert.equal(rows.length, 2);
  for (const stored of rows) assert.ok(stored.issues.includes('duplicate_source_id'));
});

test('re-running after the duplicate flag was set still reports unchanged', async () => {
  const report = await ingest([first, second]);
  assert.deepEqual([report.inserted, report.updated], [0, 0]);
});

test('every run is recorded', async () => {
  const { rows } = await db.pool.query<{ count: number }>('SELECT count(*)::int AS count FROM ingest_runs WHERE finished_at IS NOT NULL');
  assert.equal(rows[0]?.count, fileCounter);
});

test('each finding records the import that first brought it in', async () => {
  const { rows } = await db.pool.query<{ source_id: string; file: string }>(
    `SELECT f.source_id, r.file FROM findings f JOIN ingest_runs r ON r.id = f.first_ingest_run_id
     WHERE f.source_id IN ('F-10327', 'F-20099') ORDER BY f.source_id`,
  );
  // F-10327 came in with file 1 and was re-imported several times since; F-20099 with file 4.
  assert.deepEqual(rows.map((r) => [r.source_id, path.basename(r.file)]), [
    ['F-10327', 'findings-1.json'],
    ['F-20099', 'findings-4.json'],
  ]);
});

test('finding ids survive a rebuild of the database', async () => {
  const before = await db.pool.query<{ id: string; source_id: string }>('SELECT id, source_id FROM findings ORDER BY id');
  await db.pool.query('TRUNCATE findings, finding_cases, ingest_runs CASCADE');
  await ingest([first, second]);
  await ingest([{ ...first, id: 'F-20099', observedAt: '2026-09-10T11:11:30Z', sourceUrl: 'https://archive.example/74361/' }]);
  await ingest([{ ...second, entity: 'tundra-ember.test', type: 'domain', caseId: 'C-116' }]);
  const afterwards = await db.pool.query<{ id: string; source_id: string }>('SELECT id, source_id FROM findings ORDER BY id');
  assert.deepEqual(afterwards.rows, before.rows);
});

test('a failure in a later batch leaves nothing behind', async () => {
  const before = await db.pool.query<{ count: number }>('SELECT count(*)::int AS count FROM findings');
  const findings = Array.from({ length: 501 }, (_, i) => cleanFinding({ ...first, id: `F-9${i}`, entity: `10.0.${i >> 8}.${i & 255}` }));
  // The last row lands in the second batch and violates the lang check.
  findings[500] = { ...findings[500]!, lang: 'xx' as 'et' };

  await assert.rejects(
    repository.saveImport(findings, { location: 'broken.json', startedAt: new Date(), issueCounts: {} }),
    /findings_lang_check/,
  );
  const afterwards = await db.pool.query<{ count: number }>('SELECT count(*)::int AS count FROM findings');
  assert.equal(afterwards.rows[0]?.count, before.rows[0]?.count);
});

test('a missing data file gives a clear error', async () => {
  await assert.rejects(new JsonFindingSource(path.join(dir, 'nope.json')).read(), /Data file not found: .*Set DATA_PATH/);
});

test('records without an id share nothing; ids that differ only in case are shared', async () => {
  const noId = { ...first, id: undefined };
  const report = await ingest([
    { ...noId, entity: '198.51.100.1' },
    { ...noId, entity: '198.51.100.2' },
    { ...first, id: 'F-30001', entity: '198.51.100.3' },
    { ...first, id: 'f-30001', entity: '198.51.100.4' },
  ]);
  assert.equal(report.sharedSourceIds, 2);
  for (const stored of await row('')) assert.ok(!stored.issues.includes('duplicate_source_id'));
  for (const sourceId of ['F-30001', 'f-30001']) {
    const [stored] = await row(sourceId);
    assert.ok(stored?.issues.includes('duplicate_source_id'), sourceId);
  }
});

test('a flag set on a row whose id is not shared is taken off on the next import', async () => {
  // As an earlier version left rows without an id.
  await db.pool.query(`UPDATE findings SET issues = array_append(issues, 'duplicate_source_id') WHERE source_id = ''`);
  await ingest([first]);
  const rows = await row('');
  assert.equal(rows.length, 2);
  for (const stored of rows) assert.ok(!stored.issues.includes('duplicate_source_id'));
});
