// Loads the real dataset and checks the result against the profiling in the README.
// Skipped when the file is not present (it may not be committed).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { importFindings, type ImportReport } from '../../src/application/import-findings.js';
import { loadConfig } from '../../src/infrastructure/config.js';
import { JsonFindingSource } from '../../src/infrastructure/json-finding-source.js';
import { PostgresFindingRepository } from '../../src/infrastructure/postgres/finding-repository.js';
import { migrate, readMigrations } from '../../src/infrastructure/postgres/migrate.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

const config = loadConfig();
const skip = existsSync(config.dataPath) ? false : `dataset not found at ${config.dataPath}`;

describe('real dataset', { skip }, () => {
  let db: TestDatabase;
  let report: ImportReport;

  before(async () => {
    db = await createTestDatabase();
    await migrate(db.pool, await readMigrations(config.migrationsDir));
    report = await importFindings({
      source: new JsonFindingSource(config.dataPath),
      repository: new PostgresFindingRepository(db.pool),
    });
  });

  after(async () => {
    await db?.drop();
  });

  const count = async (sql: string, params: unknown[] = []) =>
    (await db.pool.query<{ count: number }>(sql, params)).rows[0]?.count;

  test('every record is stored', () => {
    assert.equal(report.declaredCount, 1032);
    assert.equal(report.total, 1032);
    assert.equal(report.inserted, 1032);
  });

  test('issue counts match the profiling', () => {
    assert.deepEqual(report.issues, {
      type_mismatch: 6,
      missing_notes: 7,
      html_in_notes: 6,
      suspicious_instructions: 4,
      unsafe_source_url: 2,
      invalid_source_url: 1,
      missing_source_url: 1,
      missing_case: 1,
      duplicate_source_id: 4,
    });
  });

  test('30 copies, 6 of them exact, all pointing at an original F-10xxx record', async () => {
    assert.equal(report.copies, 30);
    assert.equal(await count(`SELECT count(*)::int AS count FROM findings WHERE duplicate_of IS NOT NULL AND source_id NOT LIKE 'F-200%'`), 0);
    assert.equal(
      await count(`SELECT count(*)::int AS count FROM findings c JOIN findings o ON o.id = c.duplicate_of
                   WHERE c.exact_key = o.exact_key`),
      6,
    );
    assert.equal(
      await count(`SELECT count(*)::int AS count FROM findings c JOIN findings o ON o.id = c.duplicate_of
                   WHERE o.source_id NOT LIKE 'F-10%' OR o.duplicate_of IS NOT NULL`),
      0,
    );
  });

  test('40 cases, F-10906 in two of them', async () => {
    assert.equal(await count('SELECT count(*)::int AS count FROM cases'), 40);
    assert.equal(
      await count(`SELECT count(*)::int AS count FROM finding_cases fc JOIN findings f ON f.id = fc.finding_id
                   WHERE f.source_id = 'F-10906'`),
      2,
    );
  });

  test('all timestamps parsed, epoch copy matches its ISO original', async () => {
    assert.equal(await count('SELECT count(*)::int AS count FROM findings WHERE observed_at IS NULL'), 0);
    const { rows } = await db.pool.query<{ source_id: string; observed_at: Date }>(
      `SELECT source_id, observed_at FROM findings WHERE source_id IN ('F-10028', 'F-20016')`,
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.observed_at.toISOString(), rows[1]?.observed_at.toISOString());
  });

  test('an unaccented query finds Öökull through entity_norm (issue 63)', async () => {
    assert.equal(await count('SELECT count(*)::int AS count FROM findings WHERE entity_norm = lower(f_unaccent($1))', ['ookull']), 18);
  });

  test('every note has a language except the 7 without notes', async () => {
    assert.equal(await count(`SELECT count(*)::int AS count FROM findings WHERE lang = 'unknown'`), 7);
    assert.equal(await count(`SELECT count(*)::int AS count FROM findings WHERE lang = 'unknown' AND notes IS NOT NULL`), 0);
  });

  test('a second run changes nothing', async () => {
    const again = await importFindings({
      source: new JsonFindingSource(config.dataPath),
      repository: new PostgresFindingRepository(db.pool),
    });
    assert.deepEqual([again.inserted, again.updated, again.unchanged], [0, 0, 1032]);
  });
});
