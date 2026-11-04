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
  let payload: AuthUser;
  try {
    payload = jwt.verify(token, JWT_SECRET) as AuthUser;
  } catch {
    return next(ApiError.unauthorized('Invalid or expired token'));
  }
  pool
    .query(`SELECT id, name, email, role, engineer_id, is_active FROM users WHERE id = $1`, [payload.id])
    .then(({ rows }) => {
      const row = rows[0];
      if (!row || !row.is_active) return next(ApiError.unauthorized('This account is no longer active'));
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
  return jwt.sign(user, JWT_SECRET, { expiresIn } as jwt.SignOptions);
}
