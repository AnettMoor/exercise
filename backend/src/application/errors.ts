// The database gave up on a query that ran past the statement timeout. The same request would time
// out again; a narrower one may not.
export class QueryTimeoutError extends Error {
  constructor(options?: ErrorOptions) {
    super('The query ran past the statement timeout', options);
    this.name = 'QueryTimeoutError';
  }
}
