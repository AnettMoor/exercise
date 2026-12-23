// Composition root: builds the adapters and hands them to the entry points.
import { pino } from 'pino';
import { loadConfig } from './infrastructure/config.js';
import { PostgresFindingRepository } from './infrastructure/postgres/finding-repository.js';
import { createPool, pingDatabase } from './infrastructure/postgres/pool.js';
import { createApp } from './interfaces/http/app.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const pool = createPool(config.databaseUrl, (error) => logger.error(error, 'idle database client failed'), config.statementTimeoutMs);

const repository = new PostgresFindingRepository(pool);
const app = createApp({
  logger,
  checkDatabase: () => pingDatabase(pool),
  repository,
  allowedOrigins: config.allowedOrigins,
  allowedHosts: config.allowedHosts,
  mcpCallsPerMinute: config.mcpCallsPerMinute,
});

const server = app.listen(config.port, config.host, (error) => {
  if (error) {
    logger.fatal(error, 'could not start server');
    process.exit(1);
  }
  logger.info(`listening on http://${config.host}:${config.port}`);
});

function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
