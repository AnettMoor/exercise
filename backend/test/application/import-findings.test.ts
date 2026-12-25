import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importFindings } from '../../src/application/import-findings.js';
import type { FindingRepository, FindingSource, ImportRun, SaveResult } from '../../src/application/ports.js';
import type { CleanFinding } from '../../src/domain/finding.js';

const record = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  caseId: 'C-101',
  entity: `${id.toLowerCase()}.test`,
  type: 'domain',
  sourceUrl: 'https://paste.example/1',
  observedAt: '2026-09-01T00:00:00Z',
  notes: 'Registered three days before the incident.',
  ...extra,
});

function source(records: unknown[], declaredCount: number | null = records.length): FindingSource {
  return { read: async () => ({ location: 'test.json', declaredCount, records }) };
}

class FakeRepository implements Pick<FindingRepository, 'saveImport'> {
  saved: CleanFinding[] = [];
  run: ImportRun | undefined;
  result: Partial<SaveResult> = {};

  async saveImport(findings: CleanFinding[], run: ImportRun): Promise<SaveResult> {
    this.saved = findings;
    this.run = run;
    return { inserted: findings.length, updated: 0, unchanged: 0, copies: 0, sharedSourceIds: 0, issues: run.issueCounts, ...this.result };
  }
}

test('cleans every record and hands them to the repository', async () => {
  const repository = new FakeRepository();
  const report = await importFindings({ source: source([record('F-1'), record('F-2')]), repository });
  assert.deepEqual(repository.saved.map((f) => f.sourceId), ['F-1', 'F-2']);
  assert.equal(report.total, 2);
  assert.equal(report.inserted, 2);
  assert.equal(report.declaredCount, 2);
});

test('a record repeated byte for byte is saved once', async () => {
  const repository = new FakeRepository();
  const report = await importFindings({ source: source([record('F-1'), record('F-1')]), repository });
  assert.equal(repository.saved.length, 1);
  assert.equal(report.total, 2);
  assert.equal(report.identical, 1);
});

test('the same id with different content is kept twice', async () => {
  const repository = new FakeRepository();
  await importFindings({ source: source([record('F-1'), record('F-1', { type: 'ip', entity: '192.0.2.1' })]), repository });
  assert.equal(repository.saved.length, 2);
});

test('issue counts from the cleaned records go to the repository, which reports the final counts', async () => {
  const repository = new FakeRepository();
  repository.result = { issues: { missing_case: 2, missing_notes: 1, duplicate_source_id: 2 } };
  const report = await importFindings({
    source: source([record('F-1', { caseId: null }), record('F-2', { notes: null, caseId: null })]),
    repository,
  });
  assert.deepEqual(repository.run?.issueCounts, { missing_case: 2, missing_notes: 1 });
  assert.deepEqual(report.issues, { missing_case: 2, missing_notes: 1, duplicate_source_id: 2 });
});

test('the run records where the data came from and when the import started', async () => {
  const repository = new FakeRepository();
  const startedAt = new Date('2026-12-22T10:00:00Z');
  await importFindings({ source: source([record('F-1')]), repository, now: () => startedAt });
  assert.equal(repository.run?.location, 'test.json');
  assert.equal(repository.run?.startedAt, startedAt);
});

test('the declared count is reported so a mismatch can be shown', async () => {
  const report = await importFindings({ source: source([record('F-1')], 5), repository: new FakeRepository() });
  assert.equal(report.declaredCount, 5);
  assert.equal(report.total, 1);
});
