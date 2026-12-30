import CheetahError from './cheetahError';

/** Raised when the q process reports an error for a query. */
export default class QueryError extends CheetahError {
  constructor(
    readonly qError: string,
    readonly query: string
  ) {
    super(`kdb+ returned the error '${qError} for the query: ${query}`);
    this.name = 'QueryError';
  }
}
