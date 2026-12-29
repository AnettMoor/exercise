// Creates a throwaway database on the dev Postgres for one test file, and drops it afterwards.
// Requires `podman compose up db` and DATABASE_URL (read from ../.env by the test script).
import pg from 'pg';
import { loadConfig } from '../../src/infrastructure/config.js';
import { applyFunctions, migrate, readFunctions, readMigrations } from '../../src/infrastructure/postgres/migrate.js';
import { createPool } from '../../src/infrastructure/postgres/pool.js';

export interface TestDatabase {
  pool: pg.Pool;
  url: string; // for a second pool with other settings, such as a statement timeout
  drop: () => Promise<void>;
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and start the db.');

  const name = `findings_test_${process.pid}_${Date.now()}`;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();

  const testUrl = new URL(url);
  testUrl.pathname = `/${name}`;
  const pool = createPool(testUrl.toString(), () => {});

  return {
    pool,
    url: testUrl.toString(),
    drop: async () => {
      await pool.end();
      const cleanup = new pg.Client({ connectionString: url });
      await cleanup.connect();
      await cleanup.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await cleanup.end();
    },
  };
}

export async function createMigratedDatabase(): Promise<TestDatabase> {
  const db = await createTestDatabase();
  const config = loadConfig();
  await migrate(db.pool, await readMigrations(config.migrationsDir));
  await applyFunctions(db.pool, await readFunctions(config.functionsDir));
  return db;
}
