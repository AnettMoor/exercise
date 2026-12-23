import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../../src/infrastructure/postgres/pool.js';

const url = process.env['DATABASE_URL'];

test('the statement timeout cancels a slow query, and the pool stays usable', { skip: url ? false : 'DATABASE_URL is not set' }, async () => {
  const pool = createPool(url!, () => {}, 100);
  try {
    await assert.rejects(pool.query('SELECT pg_sleep(1)'), { code: '57014' });
    assert.equal((await pool.query<{ ok: number }>('SELECT 1 AS ok')).rows[0]?.ok, 1);
    assert.equal((await pool.query<{ statement_timeout: string }>('SHOW statement_timeout')).rows[0]?.statement_timeout, '100ms');
  } finally {
    await pool.end();
  }
});
