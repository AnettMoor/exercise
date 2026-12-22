import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import type { HealthResponse } from '@findings/types';

export interface AppDeps {
  logger: Logger;
  checkDatabase: () => Promise<boolean>;
}

export function createApp({ logger, checkDatabase }: AppDeps): express.Express {
  const app = express();

  app.use(helmet({ referrerPolicy: { policy: 'no-referrer' } }));
  app.use(pinoHttp({ logger }));

  app.get('/healthz', async (_req, res) => {
    const dbOk = await checkDatabase();
    const body: HealthResponse = { status: dbOk ? 'ok' : 'error', db: dbOk ? 'ok' : 'error' };
    res.status(dbOk ? 200 : 503).json(body);
  });

  return app;
}
