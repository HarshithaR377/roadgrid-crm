import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../config/db';
import { ApiError } from '../utils/ApiError';
import { signToken } from '../middleware/auth';
import { notify } from '../notifications/notificationService';
import { passwordResetEmail } from '../notifications/templates';
import { notifyPasswordResetRequest } from '../notifications/inAppNotifications';
import type { AuthUser } from '../types';

/**
 * Password change and "forgot password" reset.
 *
 * Reset tokens: 32 random bytes sent to the user by email. Only the SHA-256 hash is stored, with an
 * expiry (RESET_TOKEN_TTL_MINUTES, default 30) and a used flag, so a leaked database row cannot be
 * turned into a working link and every link works once. Requesting a new link cancels older ones.
 *
 * Every password change sets users.password_changed_at; requireAuth rejects tokens issued before it,
 * so other sessions (e.g. a stolen token) are signed out. The caller gets a fresh token.
 */

export const RESET_TOKEN_TTL_MINUTES = Math.max(5, Number(process.env.RESET_TOKEN_TTL_MINUTES) || 30);

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function resetLink(token: string): string {
  const base = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');
  // The app uses a hash router; the token stays in the fragment, which browsers never send to servers.
  return `${base}/#/reset-password?token=${encodeURIComponent(token)}`;
}

function toAuthUser(row: any): AuthUser {
  return { id: row.id, name: row.name, email: row.email, role: row.role, engineerId: row.engineer_id };
}

/** Logged-in user changes their own password after confirming the current one. */
export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ token: string }> {
  const { rows } = await pool.query(`SELECT id, name, email, role, engineer_id, password_hash FROM users WHERE id = $1 AND is_active`, [userId]);
  const row = rows[0];
  if (!row) throw ApiError.unauthorized('This account is no longer active');
  if (!(await bcrypt.compare(currentPassword, row.password_hash))) throw ApiError.badRequest('Current password is incorrect');
  if (await bcrypt.compare(newPassword, row.password_hash)) throw ApiError.badRequest('New password must be different from the current one');

  const hash = await bcrypt.hash(newPassword, 10);
  await withTransaction(async (client) => {
    // password_changed_at uses this server's clock, the same clock that stamps tokens (see requireAuth).
    await client.query(`UPDATE users SET password_hash = $1, password_changed_at = $3, updated_at = now() WHERE id = $2`, [hash, userId, new Date()]);
    // Any reset links still out there are no longer needed.
    await client.query(`UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [userId]);
  });
  return { token: signToken(toAuthUser(row)) };
}

/**
 * Starts a reset. Always resolves the same way whether or not the email belongs to an active user,
 * and the email is sent in the background, so neither the response nor its timing reveals which
 * addresses have accounts.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { rows } = await pool.query(`SELECT id, name, email FROM users WHERE email = $1 AND is_active`, [email.toLowerCase()]);
  const user = rows[0];
  if (!user) return;

  const token = crypto.randomBytes(32).toString('base64url');
  await withTransaction(async (client) => {
    await client.query(`UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [user.id]);
    await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + ($3 || ' minutes')::interval)`,
      [user.id, hashToken(token), String(RESET_TOKEN_TTL_MINUTES)],
    );
  });

  setImmediate(() => {
    notify({
      ticketId: null,
      type: 'PASSWORD_RESET',
      recipients: [{ address: user.email, label: user.name }],
      render: () => passwordResetEmail(user.name, resetLink(token), RESET_TOKEN_TTL_MINUTES),
    }).catch(() => undefined);
  });
}

/** Completes a reset with the emailed token. The token is consumed even if it is the last step to fail. */
export async function resetPassword(token: string, newPassword: string): Promise<AuthUser> {
  const hash = await bcrypt.hash(newPassword, 10);
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT t.id, t.user_id, u.name, u.email, u.role, u.engineer_id
       FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.expires_at > now() AND u.is_active
       FOR UPDATE OF t`,
      [hashToken(token)],
    );
    const row = rows[0];
    if (!row) throw ApiError.badRequest('This reset link is invalid or has expired. Request a new one.');
    await client.query(`UPDATE users SET password_hash = $1, password_changed_at = $3, updated_at = now() WHERE id = $2`, [hash, row.user_id, new Date()]);
    await client.query(`UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [row.user_id]);
    return toAuthUser({ ...row, id: row.user_id });
  });
}

// ===================== Forgot password without email (admin approval) =====================

/** Pending requests older than this are ignored and cannot be approved. */
const REQUEST_TTL = "interval '24 hours'";

export interface PasswordResetRequest {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  requestedAt: string;
}

/**
 * The user chose a new password on the Forgot password page. It is stored as a pending request and
 * only becomes their password when an admin approves it. Resolves the same way whether or not the
 * email belongs to an active login, and always does the bcrypt work, so neither the answer nor its
 * timing reveals which emails have accounts.
 */
export async function requestPasswordChange(email: string, newPassword: string): Promise<void> {
  const hash = await bcrypt.hash(newPassword, 10);
  const { rows } = await pool.query(`SELECT id, name, email FROM users WHERE email = $1 AND is_active`, [email.toLowerCase()]);
  const user = rows[0];
  if (!user) return;

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE password_reset_requests SET status = 'CANCELLED', decided_at = now() WHERE user_id = $1 AND status = 'PENDING'`,
      [user.id],
    );
    await client.query(`INSERT INTO password_reset_requests (user_id, password_hash) VALUES ($1, $2)`, [user.id, hash]);
  });

  setImmediate(() => {
    notifyPasswordResetRequest(user).catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[in-app] password reset request notification failed:', (err as Error).message);
    });
  });
}

/** Requests waiting for an admin, newest first. */
export async function listPendingRequests(): Promise<PasswordResetRequest[]> {
  const { rows } = await pool.query(
    `SELECT r.id::text AS id, u.id AS user_id, u.name, u.email, u.role, r.requested_at
     FROM password_reset_requests r JOIN users u ON u.id = r.user_id
     WHERE r.status = 'PENDING' AND u.is_active AND r.requested_at > now() - ${REQUEST_TTL}
     ORDER BY r.requested_at DESC`,
  );
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    email: r.email,
    role: r.role,
    requestedAt: new Date(r.requested_at).toISOString(),
  }));
}

/**
 * Admin approves or rejects a request. Approving sets the user's password to the one they chose and
 * signs out their other sessions (password_changed_at), like any other password change.
 */
export async function decidePasswordRequest(
  requestId: string,
  approve: boolean,
  adminId: string,
): Promise<{ userId: string; email: string }> {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT r.id, r.user_id, r.password_hash, u.email
       FROM password_reset_requests r JOIN users u ON u.id = r.user_id
       WHERE r.id = $1 AND r.status = 'PENDING' AND u.is_active AND r.requested_at > now() - ${REQUEST_TTL}
       FOR UPDATE OF r`,
      [requestId],
    );
    const row = rows[0];
    if (!row) throw ApiError.badRequest('This request was already handled, replaced by a newer one, or has expired.');

    await client.query(
      `UPDATE password_reset_requests SET status = $2, decided_at = now(), decided_by = $3 WHERE id = $1`,
      [row.id, approve ? 'APPROVED' : 'REJECTED', adminId],
    );
    if (approve) {
      await client.query(
        `UPDATE users SET password_hash = $1, password_changed_at = $3, updated_at = now() WHERE id = $2`,
        [row.password_hash, row.user_id, new Date()],
      );
      await client.query(`UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [row.user_id]);
    }
    return { userId: row.user_id, email: row.email };
  });
}
