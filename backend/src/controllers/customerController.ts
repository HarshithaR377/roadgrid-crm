import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as customerService from '../services/customerService';

const createSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  company: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email(),
  location: z.string().min(1),
});
const updateSchema = createSchema.partial();

export const list = asyncHandler(async (req: Request, res: Response) => {
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    return res.json(await customerService.searchCustomers(req.query.q));
  }
  res.json(await customerService.getCustomers());
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json(await customerService.getCustomerById(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid customer payload', parsed.error.flatten());
  res.status(201).json(await customerService.createCustomer(parsed.data));
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid customer payload', parsed.error.flatten());
  res.json(await customerService.updateCustomer(req.params.id, parsed.data));
});
