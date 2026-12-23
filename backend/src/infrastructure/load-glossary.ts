import type pg from 'pg';
import type { Logger } from 'pino';
import { importGlossary, type GlossaryImportReport } from '../application/import-glossary.js';
import { JsonGlossarySource } from './json-glossary-source.js';
import { PostgresGlossaryRepository } from './postgres/glossary-repository.js';

// Replaces the stored glossary with the file and logs what was left out.
// Used by `npm run glossary` and after every migration run.
export async function loadGlossary(pool: pg.Pool, file: string, logger: Logger): Promise<GlossaryImportReport> {
  const report = await importGlossary({
    source: new JsonGlossarySource(file),
    repository: new PostgresGlossaryRepository(pool),
  });
  if (report.skipped.length) {
    logger.warn({ skipped: report.skipped }, 'terms with nothing searchable in them (stopwords) were left out');
  }
  if (report.incomplete.length) {
    logger.warn({ concepts: report.incomplete }, 'concepts left with fewer than two languages translate nothing');
  }
  logger.info(report, `loaded ${report.concepts} glossary concepts with ${report.terms} terms`);
  return report;
}
