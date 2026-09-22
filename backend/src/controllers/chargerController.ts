import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as chargerService from '../services/chargerService';

const createSchema = z.object({
  id: z.string().min(1),
  model: z.string().min(1),
  type: z.enum(['AC', 'DC']),
  power: z.string().min(1),
  installDate: z.string().min(1),
  warrantyStart: z.string().min(1),
  warrantyEnd: z.string().min(1),
  firmware: z.string().min(1),
  status: z.enum(['Online', 'Offline', 'Fault', 'Under Maintenance']).optional(),
  lastMaintenance: z.string().nullable().optional(),
  customerId: z.string().min(1),
  location: z.string().min(1),
});
const updateSchema = createSchema.partial();

export const list = asyncHandler(async (req: Request, res: Response) => {
  if (typeof req.query.customerId === 'string') {
    return res.json(await chargerService.getChargersByCustomer(req.query.customerId));
  }
  res.json(await chargerService.getChargers());
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json(await chargerService.getChargerById(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid charger payload', parsed.error.flatten());
  res.status(201).json(await chargerService.createCharger(parsed.data));
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid charger payload', parsed.error.flatten());
  res.json(await chargerService.updateCharger(req.params.id, parsed.data));
});
