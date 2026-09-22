import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as engineerService from '../services/engineerService';

const createSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  empId: z.string().min(1),
  location: z.string().min(1),
  specialization: z.enum(['AC Chargers', 'DC Chargers']),
  status: z.enum(['Available', 'Busy']).optional(),
  phone: z.string().min(1),
});
const statusSchema = z.object({ status: z.enum(['Available', 'Busy']) });

export const list = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await engineerService.getEngineers());
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json(await engineerService.getEngineerById(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid engineer payload', parsed.error.flatten());
  res.status(201).json(await engineerService.createEngineer(parsed.data));
});

export const updateStatus = asyncHandler(async (req: Request, res: Response) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid status payload', parsed.error.flatten());
  res.json(await engineerService.updateEngineerStatus(req.params.id, parsed.data.status));
});
