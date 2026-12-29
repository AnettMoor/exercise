import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { HealthResponse } from '@findings/types';
import { QueryTimeoutError } from '../../application/errors.js';
import type { FindingRepository } from '../../application/ports.js';
import { mcpRouter } from '../mcp/router.js';
import { LOOKUP_TIMEOUT_MESSAGE } from '../shared/abort.js';
import { apiRouter } from './api.js';
import { sendError } from './error-response.js';

export interface AppDeps {
  logger: Logger;
  checkDatabase: () => Promise<boolean>;
  repository: FindingRepository;
  allowedOrigins: string[]; // browser origins that may call /mcp
  allowedHosts: string[]; // host names the app answers to, without ports
  mcpCallsPerMinute?: number; // per client address
  apiSearchesPerMinute?: number; // per client address
  // Express's `trust proxy`: unset when clients connect directly, so req.ip is the socket address.
  trustProxy?: boolean | number | string;
  staticDir?: string; // the built frontend, served at /
}

// The built page loads only its own script and stylesheet, so everything is limited to 'self'.
// upgrade-insecure-requests is off because the app is served over plain http on localhost,
// where Safari would upgrade the asset requests to https and fail to load them.
const CSP_DIRECTIVES = {
  'font-src': ["'self'"],
  'frame-ancestors': ["'none'"],
  'img-src': ["'self'"],
  'style-src': ["'self'"],
  'upgrade-insecure-requests': null,
};

// Vite puts a content hash in every file name under assets/, so those never change.
// index.html names the current ones and must be checked on every load.
function serveFrontend(staticDir: string): express.Handler {
  const assets = path.join(path.resolve(staticDir), 'assets') + path.sep;
  return express.static(staticDir, {
    setHeaders: (res, filePath) => {
      res.set('Cache-Control', filePath.startsWith(assets) ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
}

export function createApp({
  logger,
  checkDatabase,
  repository,
  allowedOrigins,
  allowedHosts,
  mcpCallsPerMinute = 60,
  apiSearchesPerMinute = 600,
  trustProxy,
  staticDir,
}: AppDeps): express.Express {
  const app = express();
  // Behind a proxy, req.ip (rate limits) and req.hostname (the host check) come from the
  // X-Forwarded-* headers it sets, so only a proxy named here may set them.
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy);

  // First, so refused requests are logged too.
  app.use(pinoHttp({ logger }));

  // DNS rebinding: a website can point its own name at 127.0.0.1 and then read the API as if it
  // were same-origin. Its requests still carry its own name in Host, so only known names pass.
  app.use((req, res, next) => {
    if (allowedHosts.includes(req.hostname?.toLowerCase() ?? '')) {
      next();
      return;
    }
    res.log.warn({ host: req.get('Host') }, 'unknown host refused');
    sendError(res, 403, 'forbidden', 'Unknown host');
  });

  app.use(helmet({ contentSecurityPolicy: { directives: CSP_DIRECTIVES }, referrerPolicy: { policy: 'no-referrer' } }));

  app.get('/healthz', async (_req, res) => {
    const dbOk = await checkDatabase();
    const body: HealthResponse = { status: dbOk ? 'ok' : 'error', db: dbOk ? 'ok' : 'error' };
    res.status(dbOk ? 200 : 503).json(body);
  });

  app.use('/api', apiRouter(repository, apiSearchesPerMinute));
  app.use('/mcp', mcpRouter(repository, allowedOrigins, mcpCallsPerMinute));
  // The UI routes with the URL hash, so only real files are served and there is no fallback to index.html.
  if (staticDir) app.use(serveFrontend(staticDir));

  app.use((_req, res) => {
    sendError(res, 404, 'not_found', 'No such endpoint');
  });

  // Express 5 passes rejected promises from handlers here. It recognizes an error handler
  // by its four parameters, so `_next` has to stay.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof z.ZodError) {
      const details = error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
      sendError(res, 400, 'bad_request', 'Invalid request', details);
      return;
    }
    // The search route answers its own timeouts; this is any other read.
    if (error instanceof QueryTimeoutError) {
      res.log.warn('query timed out');
      sendError(res, 503, 'timeout', LOOKUP_TIMEOUT_MESSAGE);
      return;
    }
    // Errors Express raises itself for bad input, e.g. a malformed percent-encoding.
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      sendError(res, 400, 'bad_request', 'Invalid request');
      return;
    }
    res.log.error({ err: error }, 'request failed');
    sendError(res, 500, 'internal', 'Internal error');
  });

  return app;
}
