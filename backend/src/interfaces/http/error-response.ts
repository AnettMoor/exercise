import type express from 'express';
import type { ErrorResponse } from '@findings/types';

type ErrorBody = ErrorResponse['error'];

export function sendError(
  res: express.Response,
  status: number,
  code: ErrorBody['code'],
  message: string,
  details?: ErrorBody['details'],
): void {
  const body: ErrorResponse = { error: { code, message, ...(details ? { details } : {}) } };
  res.status(status).json(body);
}
