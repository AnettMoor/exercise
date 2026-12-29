import path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Relative to the working directory, which is backend/ when run through npm.
  MIGRATIONS_DIR: z.string().min(1).default('../database/migrations'),
  FUNCTIONS_DIR: z.string().min(1).default('../database/functions'),
  DATA_PATH: z.string().min(1).default('../database/findings.json'),
  GLOSSARY_PATH: z.string().min(1).default('../database/glossary.json'),
  // The built frontend. Without it the API still runs, and the UI is served by Vite in development.
  STATIC_DIR: z.string().min(1).default('../frontend/dist'),
  // Longest a query from the API may run before Postgres cancels it.
  STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).max(600_000).default(5000),
  // MCP tool calls allowed per client address per minute.
  MCP_CALLS_PER_MINUTE: z.coerce.number().int().min(1).max(10_000).default(60),
  // REST searches allowed per client address per minute. The UI searches as you type.
  API_SEARCHES_PER_MINUTE: z.coerce.number().int().min(1).max(100_000).default(600),
  // Express `trust proxy`: true, a number of hops, or proxy addresses such as `loopback`. Unset
  // when clients connect directly.
  TRUST_PROXY: z
    .string()
    .trim()
    .min(1)
    .transform((value) => (value === 'true' ? true : value === 'false' ? false : /^\d+$/.test(value) ? Number(value) : value))
    .optional(),
  // Browser origins allowed to call /mcp, comma separated. Defaults to the app's own page under
  // each allowed host.
  ALLOWED_ORIGINS: z
    .string()
    .transform((value) => value.split(',').map((part) => part.trim()).filter(Boolean))
    .pipe(z.array(z.url({ protocol: /^https?$/ }).refine((url) => new URL(url).origin === url, 'Expected an origin like http://127.0.0.1:3000')))
    .optional(),
  // Host names the app answers to, comma separated, without ports. Any other Host header is
  // refused, which stops DNS rebinding: a website pointing its own name at 127.0.0.1.
  ALLOWED_HOSTS: z
    .string()
    .transform((value) => value.split(',').map((part) => part.trim().toLowerCase()).filter(Boolean))
    .pipe(z.array(z.string().regex(/^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)$/, 'Expected a host name without scheme or port, like localhost')).min(1))
    .optional(),
});

export interface Config {
  databaseUrl: string;
  host: string;
  port: number;
  logLevel: z.infer<typeof envSchema>['LOG_LEVEL'];
  migrationsDir: string;
  functionsDir: string;
  dataPath: string;
  glossaryPath: string;
  staticDir: string;
  allowedOrigins: string[];
  allowedHosts: string[];
  statementTimeoutMs: number;
  mcpCallsPerMinute: number;
  apiSearchesPerMinute: number;
  trustProxy: boolean | number | string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  const {
    DATABASE_URL,
    HOST,
    PORT,
    LOG_LEVEL,
    MIGRATIONS_DIR,
    FUNCTIONS_DIR,
    DATA_PATH,
    GLOSSARY_PATH,
    STATIC_DIR,
    STATEMENT_TIMEOUT_MS,
    MCP_CALLS_PER_MINUTE,
    API_SEARCHES_PER_MINUTE,
    TRUST_PROXY,
    ALLOWED_ORIGINS,
    ALLOWED_HOSTS,
  } = result.data;
  const allowedHosts = ALLOWED_HOSTS ?? ['127.0.0.1', 'localhost', '[::1]'];
  return {
    databaseUrl: DATABASE_URL,
    host: HOST,
    port: PORT,
    logLevel: LOG_LEVEL,
    migrationsDir: path.resolve(MIGRATIONS_DIR),
    functionsDir: path.resolve(FUNCTIONS_DIR),
    dataPath: path.resolve(DATA_PATH),
    glossaryPath: path.resolve(GLOSSARY_PATH),
    staticDir: path.resolve(STATIC_DIR),
    // The page served under each allowed host name. Not built from HOST, which is the address to
    // listen on: 0.0.0.0 is never a browser's origin, and ::1 needs brackets in one.
    allowedOrigins: ALLOWED_ORIGINS ?? allowedHosts.map((host) => `http://${host}:${PORT}`),
    allowedHosts,
    statementTimeoutMs: STATEMENT_TIMEOUT_MS,
    mcpCallsPerMinute: MCP_CALLS_PER_MINUTE,
    apiSearchesPerMinute: API_SEARCHES_PER_MINUTE,
    trustProxy: TRUST_PROXY,
  };
}
