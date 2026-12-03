import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as auditService from '../services/auditService';
import { parseListQuery } from '../utils/listQuery';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const filterSchema = z.object({
  entityType: z.enum(auditService.AUDIT_ENTITIES).optional(),
  entityId: z.string().trim().min(1).max(80).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  action: z.string().trim().regex(/^[a-z_]{1,30}$/).optional(),
  actorUserId: z.string().uuid().optional(),
  from: ymd.optional(),
  to: ymd.optional(),
});

/** GET /audit-logs — ADMIN and MANAGER only (enforced on the route). */
export const list = asyncHandler(async (req: Request, res: Response) => {
  const parsed = filterSchema.safeParse({
    entityType: req.query.entityType || undefined,
    entityId: req.query.entityId || undefined,
    q: req.query.q || undefined,
    action: req.query.action || undefined,
    actorUserId: req.query.actorUserId || undefined,
    from: req.query.from || undefined,
    to: req.query.to || undefined,
  });
  if (!parsed.success) throw ApiError.badRequest('Invalid audit log filters', parsed.error.flatten());
  const listQuery = parseListQuery(req.query, auditService.AUDIT_SORTS, auditService.AUDIT_SORT_DEFAULTS);
  res.json(await auditService.getAuditLogsPage(parsed.data, listQuery));
});
