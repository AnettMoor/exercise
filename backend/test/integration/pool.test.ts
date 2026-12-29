import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryTimeoutError } from '../../src/application/errors.js';
import { CONNECTION_CHECK_MS, createPool } from '../../src/infrastructure/postgres/pool.js';
import { query } from '../../src/infrastructure/postgres/query.js';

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

test('an aborted query fails at once and stops running in Postgres', { skip: url ? false : 'DATABASE_URL is not set' }, async () => {
  const pool = createPool(url!, () => {});
  const marker = `abort_test_${process.pid}_${Date.now()}`;
  const running = () =>
    pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE query LIKE '%' || $1 || '%' AND pid <> pg_backend_pid()`, [marker]);
  try {
    const controller = new AbortController();
    const sleep = query(pool, `SELECT pg_sleep(30), '${marker}'`, [], controller.signal);
    while ((await running()).rows[0]?.n !== 1) await new Promise((resolve) => setTimeout(resolve, 20));

    const started = Date.now();
    controller.abort(new Error('gone'));
    await assert.rejects(sleep, /gone/);
    assert.ok(Date.now() - started < 500, 'the caller does not wait for the query');

    // Postgres notices the closed connection within CONNECTION_CHECK_MS.
    const deadline = Date.now() + CONNECTION_CHECK_MS * 5;
    while ((await running()).rows[0]?.n !== 0) {
      assert.ok(Date.now() < deadline, 'the query is still running in Postgres');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal((await pool.query<{ ok: number }>('SELECT 1 AS ok')).rows[0]?.ok, 1);
  } finally {
    await pool.end();
  }
});

test('a query past the statement timeout throws QueryTimeoutError', { skip: url ? false : 'DATABASE_URL is not set' }, async () => {
  const pool = createPool(url!, () => {}, 100);
  try {
    await assert.rejects(query(pool, 'SELECT pg_sleep(1)', []), QueryTimeoutError);
    await assert.rejects(query(pool, 'SELECT 1', [], AbortSignal.abort()), { name: 'AbortError' });
  } finally {
    await pool.end();
  }
});
