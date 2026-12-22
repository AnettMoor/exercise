// Entry point: cleans the findings file at DATA_PATH and loads it into Postgres.
// Safe to re-run: unchanged records are left alone, nothing is ever deleted.
import { pino } from 'pino';
import { importFindings } from './application/import-findings.js';
import { loadConfig } from './infrastructure/config.js';
import { JsonFindingSource } from './infrastructure/json-finding-source.js';
import { PostgresFindingRepository } from './infrastructure/postgres/finding-repository.js';
import { createPool } from './infrastructure/postgres/pool.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const pool = createPool(config.databaseUrl, (error) => logger.error(error, 'idle database client failed'));

try {
  const report = await importFindings({
    source: new JsonFindingSource(config.dataPath),
    repository: new PostgresFindingRepository(pool),
  });
  if (report.declaredCount !== null && report.declaredCount !== report.total) {
    logger.warn(
      { declared: report.declaredCount, found: report.total },
      'file metadata count does not match the number of findings',
    );
  }
  logger.info(report, `ingested ${report.total} findings`);
} catch (error) {
  logger.fatal(error, 'ingest failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
