import type pg from 'pg';
import { QueryTimeoutError } from '../../application/errors.js';

// Postgres's code for a statement cancelled by statement_timeout.
const QUERY_CANCELED = '57014';

// Runs one statement on a connection of its own, so it can be stopped alone. When `signal` aborts,
// the connection is closed: the statement fails here at once, and Postgres notices the closed
// connection within CONNECTION_CHECK_MS and stops running it. A statement past the statement
// timeout throws QueryTimeoutError.
export async function query<R extends pg.QueryResultRow>(
  pool: pg.Pool,
  text: string,
  values: unknown[] = [],
  signal?: AbortSignal,
): Promise<pg.QueryResult<R>> {
  signal?.throwIfAborted();
  const client = await pool.connect();
  let closed = false;
  const close = () => {
    closed = true;
    client.release(true);
  };
  if (signal?.aborted) {
    close();
    signal.throwIfAborted();
  }
  signal?.addEventListener('abort', close, { once: true });
  try {
    return await client.query<R>(text, values);
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if ((error as { code?: unknown }).code === QUERY_CANCELED) throw new QueryTimeoutError({ cause: error });
    throw error;
  } finally {
    signal?.removeEventListener('abort', close);
    if (!closed) client.release();
  }
}
