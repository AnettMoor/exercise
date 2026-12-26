import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';
import { sha256 } from '../../domain/normalize/hash.js';
import { LOCK_KEYS } from './lock-keys.js';
import { withTransaction } from './transaction.js';

export interface SqlFile {
  name: string; // the file name without .sql, e.g. 001_extensions
  sql: string;
  checksum: string;
}

export interface Migration {
  version: string;
  sql: string;
  checksum: string;
}

const FILE_PATTERN = /^(\d{3})_[a-z0-9_]+\.sql$/;

// The .sql files in `dir`, in order of their number.
async function readSqlFiles(dir: string): Promise<SqlFile[]> {
  const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
  const result: SqlFile[] = [];
  for (const file of files) {
    if (!FILE_PATTERN.test(file)) {
      throw new Error(`SQL file name must look like 001_name.sql: ${path.join(dir, file)}`);
    }
    const sql = await readFile(path.join(dir, file), 'utf8');
    result.push({ name: file.replace(/\.sql$/, ''), sql, checksum: sha256(sql) });
  }
  return result;
}

export async function readMigrations(dir: string): Promise<Migration[]> {
  return (await readSqlFiles(dir)).map(({ name, sql, checksum }) => ({ version: name, sql, checksum }));
}

export const readFunctions = readSqlFiles;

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

// Search functions live in database/functions/, one current definition per file, and are applied
// again whenever a file changes. Only functions nothing stored depends on belong there. A
// generated column, index or trigger keeps what the old definition computed, so f_unaccent,
// finding_document and glossary_key stay in migrations, and changing one takes a migration that
// also rewrites what was stored.
// Every file is applied, in order, in one transaction, so a file may use the ones before it. A file
// removed from the directory leaves its function in place; drop it in a migration.
// Returns the files that were new or changed.
export async function applyFunctions(pool: pg.Pool, files: SqlFile[]): Promise<string[]> {
  return withTransaction(pool, LOCK_KEYS.migrate, async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_functions (
        name       text PRIMARY KEY,
        checksum   text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM schema_functions');
    const stored = new Map(rows.map((row) => [row.name, row.checksum]));
    const changed = files.filter((file) => stored.get(file.name) !== file.checksum).map((file) => file.name);
    const removed = [...stored.keys()].some((name) => !files.some((file) => file.name === name));
    if (changed.length === 0 && !removed) return [];

    for (const file of files) {
      try {
        await client.query(file.sql);
      } catch (error) {
        throw new Error(`Function file ${file.name} failed`, { cause: error });
      }
    }
    await client.query('DELETE FROM schema_functions');
    await client.query('INSERT INTO schema_functions (name, checksum) SELECT * FROM unnest($1::text[], $2::text[])', [
      files.map((file) => file.name),
      files.map((file) => file.checksum),
    ]);
    return changed;
  });
}
