import pg from 'pg';

export function createPool(connectionString: string, onIdleError: (error: Error) => void): pg.Pool {
  // Sessions run in UTC whatever the server default is, so timestamps never shift.
  const pool = new pg.Pool({ connectionString, options: '-c timezone=UTC', max: 10 });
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
