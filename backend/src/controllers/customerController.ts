import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as customerService from '../services/customerService';
import { parseListQuery } from '../utils/listQuery';
import { parseFormat, sendExport } from '../utils/exportWriter';
import * as exportService from '../services/exportService';
import { actorFrom, audited } from '../services/auditService';

const createSchema = z.object({
  id: z.string().trim().min(1).max(40).optional(),
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().min(1).max(160),
  phone: z
    .string()
    .trim()
    .min(5)
    .max(30)
    .regex(/^[0-9+()\-\s]+$/, 'Phone may only contain digits, spaces, +, - and ()'),
  email: z.string().trim().email(),
  location: z.string().trim().min(1).max(80),
});
// The customer id is generated on create and can't be changed afterwards.
const updateSchema = createSchema.omit({ id: true }).partial();

function customerFiltersFrom(req: Request): { q?: string } {
  const q = z.string().max(200).optional().safeParse(req.query.q);
  if (!q.success) throw ApiError.badRequest('q must be a string of at most 200 characters');
  return { q: q.data };
}

export const list = asyncHandler(async (req: Request, res: Response) => {
  const filters = customerFiltersFrom(req);
  const listQuery = parseListQuery(req.query, customerService.CUSTOMER_SORTS, customerService.CUSTOMER_SORT_DEFAULTS);
  res.json(await customerService.getCustomersPage(filters, listQuery));
});

/** GET /customers/export?format=csv|xlsx */
export const exportList = asyncHandler(async (req: Request, res: Response) => {
  const format = parseFormat(req.query.format);
  const filters = customerFiltersFrom(req);
  const listQuery = parseListQuery(req.query, customerService.CUSTOMER_SORTS, customerService.CUSTOMER_SORT_DEFAULTS);
  await sendExport(res, format, 'customers', [exportService.customerExport(filters, listQuery)]);
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json(await customerService.getCustomerById(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid customer payload', parsed.error.flatten());
  const customer = await audited(
    { entityType: 'customer', action: 'create', actor: actorFrom(req.user), entityId: null, idOf: (c) => c.id },
    () => customerService.createCustomer(parsed.data),
  );
  res.status(201).json(customer);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid customer payload', parsed.error.flatten());
  res.json(
    await audited({ entityType: 'customer', action: 'update', actor: actorFrom(req.user), entityId: req.params.id }, () =>
      customerService.updateCustomer(req.params.id, parsed.data),
    ),
  );
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await audited({ entityType: 'customer', action: 'delete', actor: actorFrom(req.user), entityId: req.params.id }, () =>
    customerService.deleteCustomer(req.params.id),
  );
  res.status(204).end();
});
