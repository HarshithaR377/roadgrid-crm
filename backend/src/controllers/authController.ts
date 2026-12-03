import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import * as authService from '../services/authService';
import { ApiError } from '../utils/ApiError';
import { actorFrom, audited } from '../services/auditService';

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
