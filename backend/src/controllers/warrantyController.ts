import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as warrantyService from '../services/warrantyService';
import { actorFrom, audited } from '../services/auditService';

const PAYMENT_STATUS = z.enum(['Pending', 'Paid', 'Failed', 'Refunded']);
const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Must be a valid date');

const createSchema = z.object({
  chargerId: z.string().trim().min(1).max(60),
  planYears: z.number().int().min(1).max(10),
  amount: z.number().min(0).max(10_000_000),
  paymentMode: z.string().trim().min(1).max(40),
  paymentStatus: PAYMENT_STATUS,
  paymentRef: z.string().trim().max(120).optional(),
  purchasedAt: ymd,
  notes: z.string().trim().max(1000).optional(),
});
const updateSchema = createSchema.omit({ chargerId: true }).partial();
const listSchema = z.object({ chargerId: z.string().max(60).optional(), status: PAYMENT_STATUS.optional() });
const idSchema = z.string().regex(/^\d{1,18}$/, 'Transaction id must be numeric');

export const listTransactions = asyncHandler(async (req: Request, res: Response) => {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) throw ApiError.badRequest('Invalid filters', parsed.error.flatten());
  res.json(await warrantyService.listWarrantyTransactions(parsed.data));
});

export const createTransaction = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid warranty transaction', parsed.error.flatten());
  const txn = await audited(
    { entityType: 'warranty_transaction', action: 'create', actor: actorFrom(req.user), entityId: null, idOf: (t) => t.id },
    () => warrantyService.createWarrantyTransaction(parsed.data, req.user?.id ?? null),
  );
  res.status(201).json(txn);
});

export const updateTransaction = asyncHandler(async (req: Request, res: Response) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) throw ApiError.badRequest('Invalid transaction id');
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid warranty transaction', parsed.error.flatten());
  res.json(
    await audited({ entityType: 'warranty_transaction', action: 'update', actor: actorFrom(req.user), entityId: id.data }, () =>
      warrantyService.updateWarrantyTransaction(id.data, parsed.data),
    ),
  );
});
