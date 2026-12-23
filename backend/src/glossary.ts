// Entry point: replaces the stored translation glossary with the file at GLOSSARY_PATH.
// Safe to re-run: the result only depends on the file. `npm run migrate` does this too.
import { pino } from 'pino';
import { loadConfig } from './infrastructure/config.js';
import { loadGlossary } from './infrastructure/load-glossary.js';
import { createPool } from './infrastructure/postgres/pool.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const pool = createPool(config.databaseUrl, (error) => logger.error(error, 'idle database client failed'));

try {
  await loadGlossary(pool, config.glossaryPath, logger);
} catch (error) {
  logger.fatal(error, 'glossary import failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
