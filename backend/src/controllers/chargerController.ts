import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as chargerService from '../services/chargerService';
import { parseListQuery } from '../utils/listQuery';
import { parseFormat, sendExport } from '../utils/exportWriter';
import * as exportService from '../services/exportService';
import { actorFrom, audited, diffRows, recordAudit } from '../services/auditService';

const isoDate = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Must be a valid date');

/** Length of every new ROADGRID serial number, e.g. 042500402R02005. */
export const SERIAL_LENGTH = 15;
/**
 * Serial numbers of NEW chargers: exactly 15 letters and digits, stored in capitals.
 * Chargers registered before this rule keep their serials; only new registrations and replacements are checked.
 */
const serialSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => /^[A-Z0-9]+$/.test(v), 'Serial number may only contain letters and digits')
  .refine((v) => v.length === SERIAL_LENGTH, `Serial number must be exactly ${SERIAL_LENGTH} characters`);

const baseSchema = z.object({
  id: serialSchema,
  model: z.string().trim().min(1).max(120),
  type: z.enum(['AC', 'DC']),
  power: z.string().trim().min(1).max(40),
  installDate: isoDate,
  // With warrantyYears the dates are worked out on the server (from the invoice or installation date);
  // without it, warrantyStart and warrantyEnd must be given.
  invoiceDate: isoDate.nullable().optional(),
  warrantyBasis: z.enum(['invoice', 'installation']).optional(),
  warrantyYears: z.number().int().min(1).max(10).nullable().optional(),
  warrantyStart: isoDate.optional(),
  warrantyEnd: isoDate.optional(),
  firmware: z.string().trim().max(40).optional(),
  status: z.enum(['Online', 'Offline', 'Fault', 'Under Maintenance']).optional(),
  lastMaintenance: isoDate.nullable().optional(),
  customerId: z.string().trim().min(1),
  location: z.string().trim().min(1).max(80),
  address: z.string().trim().max(300).optional(),
});
// The warranty window is checked (or worked out) in the service.
const createSchema = baseSchema;
// The serial number can't be changed by an update; the warranty window is re-checked in the service.
// 'Replaced' is accepted only so an edit form can send a replaced unit's status back unchanged;
// the service refuses any actual change to or from 'Replaced'.
const updateSchema = baseSchema
  .omit({ id: true })
  .extend({ status: z.enum(['Online', 'Offline', 'Fault', 'Under Maintenance', 'Replaced']).optional() })
  .partial();

const replaceSchema = z.object({
  newSerial: baseSchema.shape.id,
  model: z.string().trim().min(1).max(120).optional(),
  type: z.enum(['AC', 'DC']).optional(),
  power: z.string().trim().min(1).max(40).optional(),
  firmware: z.string().trim().max(40).optional(),
  installDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((v) => !Number.isNaN(Date.parse(v)), 'Must be a valid date').optional(),
  reason: z.string().trim().min(3, 'Give a short reason').max(500),
});

const filterSchema = z.object({
  q: z.string().max(200).optional(),
  status: z.enum(['Online', 'Offline', 'Fault', 'Under Maintenance', 'Replaced']).optional(),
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

/**
 * POST /chargers/:id/replace (ADMIN, SUPPORT_AGENT) — creates the replacement unit and marks this one
 * Replaced in one transaction, then writes an audit entry for each.
 */
export const replace = asyncHandler(async (req: Request, res: Response) => {
  const parsed = replaceSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid replacement', parsed.error.flatten());
  const result = await chargerService.replaceCharger(req.params.id, parsed.data);
  const actor = actorFrom(req.user);
  await recordAudit({
    entityType: 'charger',
    entityId: result.newCharger.id,
    action: 'create',
    actor,
    changes: { ...diffRows(null, result.rows.created), reason: { from: null, to: parsed.data.reason } },
  });
  await recordAudit({
    entityType: 'charger',
    entityId: result.oldCharger.id,
    action: 'replace',
    actor,
    changes: {
      ...diffRows(result.rows.oldBefore, result.rows.oldAfter),
      replaced_by: { from: null, to: result.newCharger.id },
      reason: { from: null, to: parsed.data.reason },
    },
  });
  res.status(201).json({ oldCharger: result.oldCharger, newCharger: result.newCharger });
});
