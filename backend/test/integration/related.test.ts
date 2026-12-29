// Related sightings across types, on a separate database so the counts in search.test.ts stay put.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { findBySourceId, getFinding } from '../../src/application/get-finding.js';
import { importFindings } from '../../src/application/import-findings.js';
import type { FindingSource } from '../../src/application/ports.js';
import { PostgresFindingRepository } from '../../src/infrastructure/postgres/finding-repository.js';
import { createMigratedDatabase, type TestDatabase } from './test-database.js';

let db: TestDatabase;
let repository: PostgresFindingRepository;

const base = { caseId: 'C-103', sourceUrl: 'https://forum.example/1', observedAt: '2026-09-01T10:00:00Z' };
const records = [
  { ...base, id: 'F-1', entity: 'cobalt_harbor31', type: 'handle', notes: 'Posted the leak.' },
  { ...base, id: 'F-2', entity: 'Cobalt_Harbor31', type: 'alias', observedAt: '2026-09-02T10:00:00Z', notes: 'Signed the ransom note.' },
  { ...base, id: 'F-3', entity: 'onyx-quill.test', type: 'domain', notes: 'Phishing page.' },
  { ...base, id: 'F-4', entity: 'onyx-quill.test', type: 'domain', observedAt: '2026-09-03T10:00:00Z', notes: 'Phishing page again.' },
  // Two unrelated records that both lack an entity.
  { ...base, id: 'F-5', entity: '', type: 'handle', notes: 'Name lost in the export.' },
  { ...base, id: 'F-6', entity: '   ', type: 'handle', notes: 'Another post, author unknown.' },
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

const related = async (sourceId: string) => {
  const [found] = await findBySourceId(repository, sourceId);
  return (await getFinding(repository, found!.id))?.related.map((f) => [f.sourceId, f.type]);
};

test('a username and a pseudonym with the same name are related sightings', async () => {
  assert.deepEqual(await related('F-1'), [['F-2', 'pseudonym']]);
  assert.deepEqual(await related('F-2'), [['F-1', 'username']]);
});

test('other types still need the same type', async () => {
  assert.deepEqual(await related('F-3'), [['F-4', 'domain']]);
});

test('a finding without an entity has no related sightings', async () => {
  assert.deepEqual(await related('F-5'), []);
  assert.deepEqual(await related('F-6'), []);
});
