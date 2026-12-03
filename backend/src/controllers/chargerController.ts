import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as chargerService from '../services/chargerService';
import { parseListQuery } from '../utils/listQuery';
import { parseFormat, sendExport } from '../utils/exportWriter';
import * as exportService from '../services/exportService';
import { actorFrom, audited } from '../services/auditService';

const isoDate = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Must be a valid date');

const baseSchema = z.object({
  // The serial number is the primary key and appears in URLs, so keep it to a safe character set.
  id: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Serial may only contain letters, digits, dot, dash and underscore'),
  model: z.string().trim().min(1).max(120),
  type: z.enum(['AC', 'DC']),
  power: z.string().trim().min(1).max(40),
  installDate: isoDate,
  warrantyStart: isoDate,
  warrantyEnd: isoDate,
  firmware: z.string().trim().min(1).max(40),
  status: z.enum(['Online', 'Offline', 'Fault', 'Under Maintenance']).optional(),
  lastMaintenance: isoDate.nullable().optional(),
  customerId: z.string().trim().min(1),
  location: z.string().trim().min(1).max(80),
  address: z.string().trim().max(300).optional(),
});
const createSchema = baseSchema.refine((c) => Date.parse(c.warrantyEnd) >= Date.parse(c.warrantyStart), {
  message: 'Warranty end must be on or after warranty start',
  path: ['warrantyEnd'],
});
// The serial number can't be changed by an update; the warranty window is re-checked in the service.
const updateSchema = baseSchema.omit({ id: true }).partial();

const filterSchema = z.object({
  q: z.string().max(200).optional(),
  status: z.enum(['Online', 'Offline', 'Fault', 'Under Maintenance']).optional(),
  customerId: z.string().max(40).optional(),
});

function chargerFiltersFrom(req: Request): chargerService.ChargerFilters {
  const filters = filterSchema.safeParse({ q: req.query.q, status: req.query.status, customerId: req.query.customerId });
  if (!filters.success) throw ApiError.badRequest('Invalid charger filters', filters.error.flatten());
  return filters.data;
}

export const list = asyncHandler(async (req: Request, res: Response) => {
  const filters = chargerFiltersFrom(req);
  const listQuery = parseListQuery(req.query, chargerService.CHARGER_SORTS, chargerService.CHARGER_SORT_DEFAULTS);
  res.json(await chargerService.getChargersPage(filters, listQuery));
});

/** GET /chargers/export?format=csv|xlsx */
export const exportList = asyncHandler(async (req: Request, res: Response) => {
  const format = parseFormat(req.query.format);
  const filters = chargerFiltersFrom(req);
  const listQuery = parseListQuery(req.query, chargerService.CHARGER_SORTS, chargerService.CHARGER_SORT_DEFAULTS);
  await sendExport(res, format, 'chargers', [exportService.chargerExport(filters, listQuery)]);
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  res.json(await chargerService.getChargerById(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid charger payload', parsed.error.flatten());
  const charger = await audited(
    { entityType: 'charger', action: 'create', actor: actorFrom(req.user), entityId: null, idOf: (c) => c.id },
    () => chargerService.createCharger(parsed.data),
  );
  res.status(201).json(charger);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid charger payload', parsed.error.flatten());
  res.json(
    await audited({ entityType: 'charger', action: 'update', actor: actorFrom(req.user), entityId: req.params.id }, () =>
      chargerService.updateCharger(req.params.id, parsed.data),
    ),
  );
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await audited({ entityType: 'charger', action: 'delete', actor: actorFrom(req.user), entityId: req.params.id }, () =>
    chargerService.deleteCharger(req.params.id),
  );
  res.status(204).end();
});
