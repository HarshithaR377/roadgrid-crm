import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as engineerService from '../services/engineerService';

const baseSchema = z.object({
  // Optional on create: when omitted the next ENG-### id is generated.
  id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{1,40}$/, 'Id may only contain letters, digits, dot, dash and underscore')
    .optional(),
  name: z.string().trim().min(1).max(120),
  empId: z.string().trim().min(1).max(40),
  location: z.string().trim().min(1).max(80),
  // Optional: an engineer may cover AC, DC or both, or not be specialised.
  specialization: z.enum(['AC Chargers', 'DC Chargers', 'AC & DC Chargers']).nullable().optional(),
  status: z.enum(['Available', 'Busy']).optional(),
  phone: z
    .string()
    .trim()
    .min(5)
    .max(30)
    .regex(/^[0-9+()\-\s]+$/, 'Phone may only contain digits, spaces, +, - and ()'),
});
const createSchema = baseSchema;
const updateSchema = baseSchema.omit({ id: true }).partial();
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

export const update = asyncHandler(async (req: Request, res: Response) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid engineer payload', parsed.error.flatten());
  res.json(await engineerService.updateEngineer(req.params.id, parsed.data));
});

export const updateStatus = asyncHandler(async (req: Request, res: Response) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid status payload', parsed.error.flatten());
  // Engineers may only change their own availability.
  if (req.user?.role === 'ENGINEER' && req.user.engineerId !== req.params.id) {
    throw ApiError.forbidden('You can only change your own availability');
  }
  res.json(await engineerService.updateEngineerStatus(req.params.id, parsed.data.status));
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await engineerService.deleteEngineer(req.params.id);
  res.status(204).end();
});
