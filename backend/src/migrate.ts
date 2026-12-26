// Entry point: applies pending migrations from MIGRATIONS_DIR and changed search functions from
// FUNCTIONS_DIR, then loads the translation glossary from GLOSSARY_PATH, so the stored glossary
// always matches the file. Exits after.
import { loadGlossary } from './infrastructure/load-glossary.js';
import { applyFunctions, migrate, readFunctions, readMigrations } from './infrastructure/postgres/migrate.js';
import { runScript } from './infrastructure/run-script.js';

await runScript('migration or glossary import failed', async ({ config, logger, pool }) => {
  const migrations = await readMigrations(config.migrationsDir);
  const applied = await migrate(pool, migrations);
  if (applied.length === 0) {
    logger.info({ dir: config.migrationsDir }, 'database is up to date');
  } else {
    logger.info({ applied }, `applied ${applied.length} migration(s)`);
  }
  const functions = await applyFunctions(pool, await readFunctions(config.functionsDir));
  if (functions.length > 0) logger.info({ functions }, `applied ${functions.length} changed function file(s)`);
  await loadGlossary(pool, config.glossaryPath, logger);
});
