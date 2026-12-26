// Composition root: builds the adapters and hands them to the entry points.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pino } from 'pino';
import { loadConfig } from './infrastructure/config.js';
import { PostgresFindingRepository } from './infrastructure/postgres/finding-repository.js';
import { createPool, pingDatabase } from './infrastructure/postgres/pool.js';
import { createApp } from './interfaces/http/app.js';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const pool = createPool(config.databaseUrl, (error) => logger.error(error, 'idle database client failed'), config.statementTimeoutMs);

const repository = new PostgresFindingRepository(pool);
// In development the frontend is usually not built and Vite serves it instead.
const hasFrontend = existsSync(path.join(config.staticDir, 'index.html'));
if (!hasFrontend) logger.warn(`no frontend build in ${config.staticDir}, serving the API only`);
const app = createApp({
  logger,
  checkDatabase: () => pingDatabase(pool),
  repository,
  allowedOrigins: config.allowedOrigins,
  allowedHosts: config.allowedHosts,
  mcpCallsPerMinute: config.mcpCallsPerMinute,
  apiSearchesPerMinute: config.apiSearchesPerMinute,
  trustProxy: config.trustProxy,
  staticDir: hasFrontend ? config.staticDir : undefined,
});

const server = app.listen(config.port, config.host, (error) => {
  if (error) {
    logger.fatal(error, 'could not start server');
    process.exit(1);
  }
  logger.info(`listening on http://${config.host}:${config.port}`);
});

// Podman sends SIGKILL 10 seconds after SIGTERM. Requests still running after 8 are cut off here
// instead, so the exit is logged.
const SHUTDOWN_DEADLINE_MS = 8000;

function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, 'shutting down');
  setTimeout(() => {
    logger.error('requests still running at the shutdown deadline, exiting');
    process.exit(1);
  }, SHUTDOWN_DEADLINE_MS).unref();
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
