// Entry point: replaces the stored translation glossary with the file at GLOSSARY_PATH.
// Safe to re-run: the result only depends on the file.
import { pino } from 'pino';
import { importGlossary } from './application/import-glossary.js';
import { loadConfig } from './infrastructure/config.js';
import { JsonGlossarySource } from './infrastructure/json-glossary-source.js';
import { PostgresGlossaryRepository } from './infrastructure/postgres/glossary-repository.js';
import { createPool } from './infrastructure/postgres/pool.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const pool = createPool(config.databaseUrl, (error) => logger.error(error, 'idle database client failed'));

try {
  const report = await importGlossary({
    source: new JsonGlossarySource(config.glossaryPath),
    repository: new PostgresGlossaryRepository(pool),
  });
  if (report.skipped.length) {
    logger.warn({ skipped: report.skipped }, 'terms with nothing searchable in them (stopwords) were left out');
  }
  if (report.incomplete.length) {
    logger.warn({ concepts: report.incomplete }, 'concepts left with fewer than two languages translate nothing');
  }
  logger.info(report, `loaded ${report.concepts} glossary concepts with ${report.terms} terms`);
} catch (error) {
  logger.fatal(error, 'glossary import failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
