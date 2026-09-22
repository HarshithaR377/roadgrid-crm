import { Request, Response, NextFunction, RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError';

/** Wraps an async route handler so rejected promises reach the error middleware instead of hanging the request. */
export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }

  // Postgres unique_violation / foreign_key_violation etc. — surface a clean message, not the raw DB error.
  const pgErr = err as { code?: string; detail?: string };
  if (pgErr && typeof pgErr.code === 'string') {
    if (pgErr.code === '23505') return res.status(409).json({ error: 'Duplicate record.' });
    if (pgErr.code === '23503') return res.status(400).json({ error: 'Referenced record does not exist.' });
    if (pgErr.code === '22P02') return res.status(400).json({ error: 'Invalid input value.' });
  }

  // eslint-disable-next-line no-console
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
}
