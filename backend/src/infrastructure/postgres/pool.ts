import pg from 'pg';

// Longest a query waits for a connection, whether the pool is busy or the server doesn't answer.
// Past it the query fails instead of waiting forever, and /healthz reports the database as down.
export const CONNECT_TIMEOUT_MS = 5000;

// `statementTimeoutMs` cancels any query that runs longer, so one slow search can't hold a
// connection. Migrations and imports leave it off; the API sets it.
export function createPool(connectionString: string, onIdleError: (error: Error) => void, statementTimeoutMs?: number): pg.Pool {
  // Sessions run in UTC whatever the server default is, so timestamps never shift.
  const timeout = statementTimeoutMs === undefined ? '' : ` -c statement_timeout=${statementTimeoutMs}`;
  const pool = new pg.Pool({
    connectionString,
    options: `-c timezone=UTC${timeout}`,
    max: 10,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });
  // Idle clients emit 'error' when the server goes away. Unhandled, that crashes the process.
  // The pool drops the broken client and the next query reconnects.
  pool.on('error', onIdleError);
  return pool;
}

export async function pingDatabase(pool: pg.Pool): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
