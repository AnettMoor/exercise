import { pino, type Logger } from 'pino';
import type pg from 'pg';
import { loadConfig, type Config } from './config.js';
import { createPool } from './postgres/pool.js';

export interface ScriptContext {
  config: Config;
  logger: Logger;
  pool: pg.Pool;
}

// Runs a one-off command (migrate, ingest, glossary): sets up config, logger and pool, logs a
// failure as `failure` and sets a non-zero exit code, and always closes the pool.
export async function runScript(failure: string, work: (context: ScriptContext) => Promise<void>): Promise<void> {
  const config = loadConfig();
  const logger = pino({ level: config.logLevel });
  const pool = createPool(config.databaseUrl, (error) => logger.error(error, 'idle database client failed'));
  try {
    await work({ config, logger, pool });
  } catch (error) {
    logger.fatal(error, failure);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
