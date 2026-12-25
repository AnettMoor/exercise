// Entry point: cleans the findings file at DATA_PATH and loads it into Postgres.
// Safe to re-run: unchanged records are left alone, nothing is ever deleted.
import { importFindings } from './application/import-findings.js';
import { JsonFindingSource } from './infrastructure/json-finding-source.js';
import { PostgresFindingRepository } from './infrastructure/postgres/finding-repository.js';
import { runScript } from './infrastructure/run-script.js';

await runScript('ingest failed', async ({ config, logger, pool }) => {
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
});
