import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ApiError } from '../utils/ApiError';
import { pool } from '../config/db';
import type { AuthUser, UserRole } from '../types';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

/**
 * Verifies the Bearer JWT, then re-reads the user from the database so that deactivating a user
 * or changing their role takes effect immediately instead of when their token expires.
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(ApiError.unauthorized('Missing or malformed Authorization header'));
  }
  const token = header.slice('Bearer '.length);
  let payload: AuthUser & { iat?: number; ts?: number };
  try {
    payload = jwt.verify(token, JWT_SECRET) as AuthUser & { iat?: number; ts?: number };
  } catch {
    return next(ApiError.unauthorized('Invalid or expired token'));
  }
  pool
    .query(`SELECT id, name, email, role, engineer_id, is_active, password_changed_at FROM users WHERE id = $1`, [payload.id])
    .then(({ rows }) => {
      const row = rows[0];
      if (!row || !row.is_active) return next(ApiError.unauthorized('This account is no longer active'));
      // Tokens issued before the last password change are no longer valid (signs out other sessions).
      // `ts` is the issue time in ms (iat is whole seconds, which would leave a 1-second gap).
      const issuedMs = payload.ts ?? (payload.iat ?? 0) * 1000;
      if (row.password_changed_at && issuedMs < new Date(row.password_changed_at).getTime()) {
        return next(ApiError.unauthorized('Your password was changed. Please sign in again.'));
      }
      req.user = { id: row.id, name: row.name, email: row.email, role: row.role, engineerId: row.engineer_id };
      next();
    })
    .catch(next);
}

/** Restricts a route to one or more roles. Use after requireAuth. */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden(`This action requires one of: ${roles.join(', ')}`));
    }
    next();
  };
}

export function signToken(user: AuthUser): string {
  const expiresIn = process.env.JWT_EXPIRES_IN || '8h';
  const { id, name, email, role, engineerId } = user;
  return jwt.sign({ id, name, email, role, engineerId, ts: Date.now() }, JWT_SECRET, { expiresIn } as jwt.SignOptions);
}
