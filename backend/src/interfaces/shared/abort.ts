// Stopping work a client gave up on, and saying so when the database gives up instead. Used by
// REST and MCP alike.
import type express from 'express';

// Aborts when the connection closes before the response is sent: the UI cancels the previous search
// on every pause in typing, and a search nobody waits for shouldn't hold a database connection.
export function abortOnClose(res: express.Response): AbortSignal {
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controller.abort(new Error('The client closed the connection'));
  });
  return controller.signal;
}

export const TIMEOUT_MESSAGE = 'The search took too long. Narrow it with more words or filters.';
// Any other read: there is nothing to narrow, only to try again.
export const LOOKUP_TIMEOUT_MESSAGE = 'The database took too long to answer. Try again in a moment.';
