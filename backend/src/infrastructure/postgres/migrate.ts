import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';
import { sha256 } from '../../domain/normalize/hash.js';
import { LOCK_KEYS } from './lock-keys.js';

export interface Migration {
  version: string;
  sql: string;
  checksum: string;
}

const FILE_PATTERN = /^(\d{3})_[a-z0-9_]+\.sql$/;

export async function readMigrations(dir: string): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
  const migrations: Migration[] = [];
  for (const file of files) {
    if (!FILE_PATTERN.test(file)) {
      throw new Error(`Migration file name must look like 001_name.sql: ${file}`);
    }
    const sql = await readFile(path.join(dir, file), 'utf8');
    const checksum = sha256(sql);
    migrations.push({ version: file.replace(/\.sql$/, ''), sql, checksum });
  }
  return migrations;
}

// Applies pending migrations in order, each in its own transaction.
// Applied migrations must not change: an edited or missing file is an error, not a silent skip.
export async function migrate(pool: pg.Pool, migrations: Migration[]): Promise<string[]> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEYS.migrate]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    text PRIMARY KEY,
        checksum   text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);

    const { rows } = await client.query<{ version: string; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations',
    );
    const applied = new Map(rows.map((row) => [row.version, row.checksum]));
    const onDisk = new Set(migrations.map((migration) => migration.version));

    for (const version of applied.keys()) {
      if (!onDisk.has(version)) throw new Error(`Applied migration ${version} is missing on disk`);
    }

    const done: string[] = [];
    for (const migration of migrations) {
      const checksum = applied.get(migration.version);
      if (checksum === migration.checksum) continue;
      if (checksum !== undefined) {
        throw new Error(`Migration ${migration.version} was changed after it was applied. Add a new migration instead.`);
      }

      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [
          migration.version,
          migration.checksum,
        ]);
        await client.query('COMMIT');
      } catch (error) {
        // A failed ROLLBACK means the connection is gone; the migration's error is the one to report.
        await client.query('ROLLBACK').catch(() => {
          broken = true;
        });
        throw new Error(`Migration ${migration.version} failed`, { cause: error });
      }
      done.push(migration.version);
    }
    return done;
  } finally {
    // The lock belongs to the session. If it can't be released, the client is closed rather than
    // returned to the pool still holding it, and closing the session releases it.
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEYS.migrate]).catch(() => {
      broken = true;
    });
    client.release(broken);
  }
}
