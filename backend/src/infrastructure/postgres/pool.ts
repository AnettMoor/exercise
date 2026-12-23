import pg from 'pg';

// `statementTimeoutMs` cancels any query that runs longer, so one slow search can't hold a
// connection. Migrations and imports leave it off; the API sets it.
export function createPool(connectionString: string, onIdleError: (error: Error) => void, statementTimeoutMs?: number): pg.Pool {
  // Sessions run in UTC whatever the server default is, so timestamps never shift.
  const timeout = statementTimeoutMs === undefined ? '' : ` -c statement_timeout=${statementTimeoutMs}`;
  const pool = new pg.Pool({ connectionString, options: `-c timezone=UTC${timeout}`, max: 10 });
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
