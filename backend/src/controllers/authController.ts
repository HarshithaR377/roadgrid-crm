import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import * as authService from '../services/authService';
import { ApiError } from '../utils/ApiError';
import { actorFrom, audited, recordAudit } from '../services/auditService';
import * as passwordService from '../services/passwordService';
import { PASSWORD } from './userController';

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const registerSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['ADMIN', 'SUPPORT_AGENT', 'ENGINEER', 'MANAGER']),
  engineerId: z.string().nullable().optional(),
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid login payload', parsed.error.flatten());
  const result = await authService.login(parsed.data.email, parsed.data.password);
  res.json(result);
});

export const register = asyncHandler(async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid registration payload', parsed.error.flatten());
  const user = await audited(
    { entityType: 'user', action: 'create', actor: actorFrom(req.user), entityId: null, idOf: (u) => u.id },
    () => authService.register(parsed.data),
  );
  res.status(201).json(user);
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.getMe(req.user!.id);
  res.json(user);
});

const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: PASSWORD });
const forgotSchema = z.object({ email: z.string().trim().email().max(254) });
const resetSchema = z.object({ token: z.string().trim().min(20).max(200), newPassword: PASSWORD });

/** POST /auth/change-password — returns a fresh token; other sessions are signed out. */
export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid password change', parsed.error.flatten());
  const result = await audited({ entityType: 'user', action: 'update', actor: actorFrom(req.user), entityId: req.user!.id }, () =>
    passwordService.changePassword(req.user!.id, parsed.data.currentPassword, parsed.data.newPassword),
  );
  res.json(result);
});

/** POST /auth/forgot-password — same answer whether or not the email has an account. */
export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Enter a valid email address');
  await passwordService.requestPasswordReset(parsed.data.email);
  res.json({ message: 'If an account exists for that email, a password reset link has been sent. It expires in ' + passwordService.RESET_TOKEN_TTL_MINUTES + ' minutes.' });
});

/** POST /auth/reset-password — completes a reset with the emailed one-time token. */
export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid reset request', parsed.error.flatten());
  const user = await passwordService.resetPassword(parsed.data.token, parsed.data.newPassword);
  await recordAudit({
    entityType: 'user',
    entityId: user.id,
    action: 'update',
    actor: actorFrom(user),
    changes: { password: { from: null, to: '(reset via email link)' } },
  });
  res.json({ message: 'Your password has been reset. You can sign in with the new password.' });
});
