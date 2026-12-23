import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Relative to the working directory, which is backend/ when run through npm.
  MIGRATIONS_DIR: z.string().min(1).default('../database/migrations'),
  DATA_PATH: z.string().min(1).default('../database/findings.json'),
  GLOSSARY_PATH: z.string().min(1).default('../database/glossary.json'),
  // Browser origins allowed to call /mcp, comma separated. Defaults to the app's own origin.
  ALLOWED_ORIGINS: z
    .string()
    .transform((value) => value.split(',').map((part) => part.trim()).filter(Boolean))
    .pipe(z.array(z.url({ protocol: /^https?$/ }).refine((url) => new URL(url).origin === url, 'expected an origin like http://127.0.0.1:3000')))
    .optional(),
});

export interface Config {
  databaseUrl: string;
  host: string;
  port: number;
  logLevel: z.infer<typeof envSchema>['LOG_LEVEL'];
  migrationsDir: string;
  dataPath: string;
  glossaryPath: string;
  allowedOrigins: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  const { DATABASE_URL, HOST, PORT, LOG_LEVEL, MIGRATIONS_DIR, DATA_PATH, GLOSSARY_PATH, ALLOWED_ORIGINS } = result.data;
  return {
    databaseUrl: DATABASE_URL,
    host: HOST,
    port: PORT,
    logLevel: LOG_LEVEL,
    migrationsDir: path.resolve(MIGRATIONS_DIR),
    dataPath: path.resolve(DATA_PATH),
    glossaryPath: path.resolve(GLOSSARY_PATH),
    allowedOrigins: ALLOWED_ORIGINS ?? [`http://${HOST}:${PORT}`, `http://localhost:${PORT}`],
  };
}
