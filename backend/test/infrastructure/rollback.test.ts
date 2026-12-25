import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { migrate } from '../../src/infrastructure/postgres/migrate.js';
import { withTransaction } from '../../src/infrastructure/postgres/transaction.js';

// A client whose connection drops: `failing` statements reject, ROLLBACK and unlock included.
function droppedConnection(failing: (sql: string) => boolean) {
  const released: unknown[] = [];
  const client = {
    query: async (sql: string) => {
      if (failing(sql)) throw new Error(`connection lost during ${sql.trim().split(/\s/)[0]}`);
      return { rows: [] };
    },
    release: (destroy?: unknown) => released.push(destroy),
  };
  const pool = { connect: async () => client } as unknown as pg.Pool;
  return { pool, released };
}

test('withTransaction rethrows the error from work when ROLLBACK fails, and closes the client', async () => {
  const { pool, released } = droppedConnection((sql) => sql === 'ROLLBACK');
  await assert.rejects(
    withTransaction(pool, 1, async () => {
      throw new Error('insert failed');
    }),
    /insert failed/,
  );
  assert.deepEqual(released, [true]);
});

test('withTransaction returns the client to the pool after a normal rollback', async () => {
  const { pool, released } = droppedConnection(() => false);
  await assert.rejects(
    withTransaction(pool, 1, async () => {
      throw new Error('insert failed');
    }),
    /insert failed/,
  );
  assert.deepEqual(released, [false]);
});

test('migrate reports the failed migration when ROLLBACK and unlock fail too, and closes the client', async () => {
  const { pool, released } = droppedConnection((sql) => sql.startsWith('CREATE TABLE broken') || sql === 'ROLLBACK' || sql.includes('pg_advisory_unlock'));
  const migrations = [{ version: '001_broken', sql: 'CREATE TABLE broken ()', checksum: 'x' }];
  await assert.rejects(migrate(pool, migrations), (error: Error) => {
    assert.equal(error.message, 'Migration 001_broken failed');
    assert.match(String((error.cause as Error).message), /CREATE/);
    return true;
  });
  assert.deepEqual(released, [true]);
});
