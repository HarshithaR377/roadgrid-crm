import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as userService from '../services/userService';
import { actorFrom, audited, recordAudit } from '../services/auditService';
import * as passwordService from '../services/passwordService';

const ROLE = z.enum(['ADMIN', 'SUPPORT_AGENT', 'ENGINEER', 'MANAGER']);

// At least 8 characters with a letter and a digit — the same rule the Settings form shows.
export const PASSWORD = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a digit');

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  password: PASSWORD,
  role: ROLE,
  engineerId: z.string().trim().min(1).nullable().optional(),
});
const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().optional(),
  role: ROLE.optional(),
  engineerId: z.string().trim().min(1).nullable().optional(),
  password: PASSWORD.optional(),
  isActive: z.boolean().optional(),
});
const idParam = z.object({ id: z.string().uuid('Invalid user id') });

function parseId(req: Request): string {
  const parsed = idParam.safeParse(req.params);
  if (!parsed.success) throw ApiError.badRequest('Invalid user id');
  return parsed.data.id;
}

export const list = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await userService.getUsers());
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid user payload', parsed.error.flatten());
  const user = await audited(
    { entityType: 'user', action: 'create', actor: actorFrom(req.user), entityId: null, idOf: (u) => u.id },
    () => userService.createUser(parsed.data),
  );
  res.status(201).json(user);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const id = parseId(req);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid user payload', parsed.error.flatten());
  res.json(
    await audited({ entityType: 'user', action: 'update', actor: actorFrom(req.user), entityId: id }, () =>
      userService.updateUser(id, parsed.data, req.user!.id),
    ),
  );
});

export const deactivate = asyncHandler(async (req: Request, res: Response) => {
  const id = parseId(req);
  res.json(
    await audited({ entityType: 'user', action: 'deactivate', actor: actorFrom(req.user), entityId: id }, () =>
      userService.deactivateUser(id, req.user!.id),
    ),
  );
});

// ---------- Forgot password requests (no email: an admin approves the new password) ----------

/** GET /users/password-requests — pending requests from the Forgot password page. */
export const listPasswordRequests = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await passwordService.listPendingRequests());
});

function decide(approve: boolean) {
  return asyncHandler(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!/^\d+$/.test(id)) throw ApiError.badRequest('Invalid request id');
    const result = await passwordService.decidePasswordRequest(id, approve, req.user!.id);
    if (approve) {
      await recordAudit({
        entityType: 'user',
        entityId: result.userId,
        action: 'update',
        actor: actorFrom(req.user),
        changes: { password: { from: null, to: '(reset approved by admin)' } },
      });
    }
    res.json({ message: approve ? `New password approved for ${result.email}` : `Request from ${result.email} rejected` });
  });
}

/** POST /users/password-requests/:id/approve — the user's chosen password becomes active. */
export const approvePasswordRequest = decide(true);
/** POST /users/password-requests/:id/reject — the request is dropped; the old password stays. */
export const rejectPasswordRequest = decide(false);
