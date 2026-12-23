// Entry point: applies pending migrations from MIGRATIONS_DIR, then loads the translation
// glossary from GLOSSARY_PATH, so the stored glossary always matches the file. Exits after.
import { pino } from 'pino';
import { loadConfig } from './infrastructure/config.js';
import { loadGlossary } from './infrastructure/load-glossary.js';
import { migrate, readMigrations } from './infrastructure/postgres/migrate.js';
import { createPool } from './infrastructure/postgres/pool.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const pool = createPool(config.databaseUrl, (error) => logger.error(error, 'idle database client failed'));

try {
  const migrations = await readMigrations(config.migrationsDir);
  const applied = await migrate(pool, migrations);
  if (applied.length === 0) {
    logger.info({ dir: config.migrationsDir }, 'database is up to date');
  } else {
    logger.info({ applied }, `applied ${applied.length} migration(s)`);
  }
  await loadGlossary(pool, config.glossaryPath, logger);
} catch (error) {
  logger.fatal(error, 'migration or glossary import failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
