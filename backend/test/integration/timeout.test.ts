// Every repository read, not only search, reports a statement timeout as QueryTimeoutError.
// The table is locked by another session, so each read waits past a short timeout.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { QueryTimeoutError } from '../../src/application/errors.js';
import type { StoredFinding } from '../../src/application/ports.js';
import { PostgresFindingRepository } from '../../src/infrastructure/postgres/finding-repository.js';
import { createPool } from '../../src/infrastructure/postgres/pool.js';
import { createMigratedDatabase, type TestDatabase } from './test-database.js';

let db: TestDatabase;
let slowPool: pg.Pool;
let locker: pg.PoolClient;

before(async () => {
  db = await createMigratedDatabase();
  slowPool = createPool(db.url, () => {}, 200);
  locker = await db.pool.connect();
  await locker.query('BEGIN');
  await locker.query('LOCK TABLE findings IN ACCESS EXCLUSIVE MODE');
});

after(async () => {
  await locker.query('ROLLBACK');
  locker.release();
  await slowPool.end();
  await db.drop();
});

test('lookups past the statement timeout throw QueryTimeoutError', async () => {
  const repository = new PostgresFindingRepository(slowPool);
  const stored = { finding: { type: 'domain', entity: 'onyx-quill.test' }, dedupKey: 'd' } as StoredFinding;
  const reads: [string, () => Promise<unknown>][] = [
    ['getById', () => repository.getById('0190a3b4-0000-8000-8000-000000000001')],
    ['getCopyGroup', () => repository.getCopyGroup('d')],
    ['getRelated', () => repository.getRelated(stored, 10)],
    ['findBySourceId', () => repository.findBySourceId('F-1')],
    ['countTypes', () => repository.countTypes()],
    ['listCases', () => repository.listCases()],
  ];
  for (const [name, read] of reads) await assert.rejects(read(), QueryTimeoutError, name);
});
