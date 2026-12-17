import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as ticketService from '../services/ticketService';
import { parseSingleUpload } from '../middleware/upload';
import { SLA_FILTERS } from '../utils/sla';
import { getTicketNotificationLog } from '../notifications/notificationService';
import { parseListQuery } from '../utils/listQuery';
import { parseFormat, sendExport } from '../utils/exportWriter';
import * as exportService from '../services/exportService';
import { actorFrom, audited } from '../services/auditService';
import { notifyTicketActivity, type Actor } from '../notifications/inAppNotifications';

const who = (req: Request): Actor => ({ id: req.user?.id, name: req.user?.name });

/** Bell notifications for a status change made through the status or edit endpoints. */
function notifyStatusChange(req: Request, ticketId: string, before: string, after: string) {
  if (before === after) return;
  notifyTicketActivity(after === 'Resolved' ? { type: 'resolved', ticketId } : { type: 'status', ticketId, status: after }, who(req));
}

const SLA_FILTER = z.enum(SLA_FILTERS);

const CATEGORY = z.enum([
  'Charger Not Working', 'Charging Failure', 'App Not Working', 'RFID Issue', 'Display Issue',
  'Payment Issue', 'Connectivity Issue', 'Installation Issue', 'Physical Damage', 'Overheating', 'Other',
]);
const PRIORITY = z.enum(['Low', 'Medium', 'High', 'Critical']);
const SOURCE = z.enum(['Phone Call', 'WhatsApp', 'Email', 'Website', 'Mobile App', 'Engineer', 'Customer Portal']);
const STATUS = z.enum(['New', 'Assigned', 'In Progress', 'Resolved']);
const coord = (min: number, max: number) =>
  z.preprocess((v) => (v === '' || v === undefined ? undefined : Number(v)), z.number().min(min).max(max).optional());
/** Multipart fields sent with a field-service photo. */
const evidenceSchema = z.object({
  purpose: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['selfie', 'frs', 'working']).optional()),
  latitude: coord(-90, 90),
  longitude: coord(-180, 180),
  accuracyM: coord(0, 100000),
});

const createSchema = z.object({
  customerId: z.string().min(1),
  chargerId: z.string().nullable(),
  category: CATEGORY,
  subCategory: z.string().optional(),
  description: z.string().min(1),
  priority: PRIORITY,
  source: SOURCE,
  attachments: z.array(z.object({ name: z.string(), type: z.enum(['photo', 'video', 'doc', 'image']) })).optional(),
});
const updateSchema = z.object({
  status: STATUS.optional(),
  priority: PRIORITY.optional(),
  diagnosis: z.string().optional(),
  rootCause: z.string().optional(),
  actionTaken: z.string().optional(),
  // Ticket details editable from the "Edit Details" action.
  description: z.string().trim().min(1).max(5000).optional(),
  category: CATEGORY.optional(),
  subCategory: z.string().trim().min(1).max(120).optional(),
  source: SOURCE.optional(),
});
// Only the desk roles may rewrite what the complaint is about; engineers keep their diagnosis fields.
const DETAIL_FIELDS = ['description', 'category', 'subCategory', 'source'] as const;

/** Engineers may only see/act on tickets assigned to them; every other role sees everything. */
export async function assertAccessible(req: Request, ticketId: string) {
  if (req.user?.role !== 'ENGINEER') return;
  const ticket = await ticketService.getTicketById(ticketId);
  if (ticket.assignedEngineerId !== req.user.engineerId) {
    throw ApiError.forbidden('You can only act on tickets assigned to you');
  }
}

/** List filters from the query string (shared by the list and the export). */
function ticketFiltersFrom(req: Request): ticketService.TicketFilters {
  const filters: ticketService.TicketFilters = {
    query: typeof req.query.q === 'string' ? req.query.q : undefined,
    status: req.query.status as any,
    priority: req.query.priority as any,
    category: req.query.category as any,
    engineerId: req.query.engineerId as any,
    customerId: typeof req.query.customerId === 'string' ? req.query.customerId : undefined,
    chargerId: typeof req.query.chargerId === 'string' ? req.query.chargerId : undefined,
    open: req.query.open === 'true',
    assigned: req.query.assigned === 'true',
    createdToday: req.query.created === 'today',
    fromAisensy: req.query.channel === 'aisensy',
  };
  // priority=High,Critical → several priorities at once (the dashboard's High Priority card).
  if (typeof req.query.priority === 'string' && req.query.priority.includes(',')) {
    const list = z.array(PRIORITY).safeParse(req.query.priority.split(','));
    if (!list.success) throw ApiError.badRequest('priority must be Low, Medium, High or Critical');
    filters.priorities = list.data;
    filters.priority = undefined;
  }
  if (req.query.sla !== undefined) {
    const sla = SLA_FILTER.safeParse(req.query.sla);
    if (!sla.success) throw ApiError.badRequest(`sla must be one of: ${SLA_FILTERS.join(', ')}`);
    filters.sla = sla.data;
  }
  // Engineers only ever see their own assigned tickets, regardless of query params.
  if (req.user?.role === 'ENGINEER') filters.engineerId = req.user.engineerId ?? '__none__';
  return filters;
}

export const list = asyncHandler(async (req: Request, res: Response) => {
  const filters = ticketFiltersFrom(req);
  const listQuery = parseListQuery(req.query, ticketService.TICKET_SORTS, ticketService.TICKET_SORT_DEFAULTS);
  res.json(await ticketService.getTicketsPage(filters, listQuery));
});

/** GET /tickets/export?format=csv|xlsx — every ticket matching the list filters, in the list's sort order. */
export const exportList = asyncHandler(async (req: Request, res: Response) => {
  const format = parseFormat(req.query.format);
  const filters = ticketFiltersFrom(req);
  const listQuery = parseListQuery(req.query, ticketService.TICKET_SORTS, ticketService.TICKET_SORT_DEFAULTS);
  await sendExport(res, format, 'tickets', [exportService.ticketExport(filters, listQuery)]);
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  res.json(await ticketService.getTicketById(req.params.id));
});

/** Recent email notification attempts for the ticket (sent, failed or skipped). */
export const notifications = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  if (req.user?.role !== 'ENGINEER') await ticketService.getTicketById(req.params.id); // 404 if missing
  res.json(await getTicketNotificationLog(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid ticket payload', parsed.error.flatten());
  const ticket = await audited(
    { entityType: 'ticket', action: 'create', actor: actorFrom(req.user), entityId: null, idOf: (t) => t.id },
    () => ticketService.createTicket(parsed.data),
  );
  notifyTicketActivity({ type: 'created', ticketId: ticket.id }, who(req));
  res.status(201).json(ticket);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid ticket payload', parsed.error.flatten());
  const touchesDetails = DETAIL_FIELDS.some((f) => parsed.data[f] !== undefined);
  if (touchesDetails && !['ADMIN', 'SUPPORT_AGENT', 'MANAGER'].includes(req.user!.role)) {
    throw ApiError.forbidden('Only admins, support agents and managers can edit ticket details');
  }
  const before = await ticketService.getTicketById(req.params.id);
  const updated = await audited({ entityType: 'ticket', action: 'update', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.updateTicket(req.params.id, parsed.data, req.user?.name));
  notifyStatusChange(req, updated.id, before.status, updated.status);
  if (parsed.data.priority && parsed.data.priority !== before.priority) {
    notifyTicketActivity({ type: 'priority', ticketId: updated.id, priority: parsed.data.priority }, who(req));
  }
  res.json(updated);
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await audited({ entityType: 'ticket', action: 'delete', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.deleteTicket(req.params.id));
  res.status(204).end();
});

export const assign = asyncHandler(async (req: Request, res: Response) => {
  const schema = z.object({ engineerId: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('engineerId is required', parsed.error.flatten());
  const before = await ticketService.getTicketById(req.params.id);
  const updated = await audited({ entityType: 'ticket', action: 'assign', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.assignEngineer(req.params.id, parsed.data.engineerId, req.user?.id));
  notifyTicketActivity({ type: 'assigned', ticketId: updated.id, previousEngineerId: before.assignedEngineerId ?? null }, who(req));
  res.json(updated);
});

export const comment = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ text: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('text is required', parsed.error.flatten());
  const updated = await ticketService.addComment(req.params.id, parsed.data.text, req.user?.name ?? 'CS Agent');
  notifyTicketActivity({ type: 'comment', ticketId: updated.id, text: parsed.data.text }, who(req));
  res.json(updated);
});

export const attachment = asyncHandler(async (req: Request, res: Response) => {
  // Checked before the multipart body is read, so nobody can push a file onto a ticket they can't access.
  await assertAccessible(req, req.params.id);
  const upload = await parseSingleUpload(req, res);
  const uploader = { id: req.user!.id, name: req.user!.name };
  // Optional form fields next to the file: purpose (field-service evidence) and where the photo was taken.
  const ev = evidenceSchema.safeParse(req.body ?? {});
  if (!ev.success) throw ApiError.badRequest('Invalid photo details', ev.error.flatten());
  const evidence = ev.data;
  if (evidence.purpose && upload.attachmentType !== 'image') {
    throw ApiError.badRequest('Upload a photo (JPG, PNG or WEBP) for the field service report');
  }
  if (evidence.purpose === 'selfie' && (evidence.latitude === undefined || evidence.longitude === undefined)) {
    throw ApiError.badRequest('The selfie needs the GPS location. Allow location access on the device and try again.');
  }
  const updated = await ticketService.uploadAttachment(req.params.id, upload, uploader, evidence);
  notifyTicketActivity({ type: 'attachment', ticketId: updated.id, fileName: upload.originalName }, who(req));
  res.json(updated);
});

const reading = z.number().min(-100000).max(100000).nullable().optional();
const serviceReportSchema = z.object({
  neVoltage: reading,
  npVoltage: reading,
  inputVoltage: reading,
  outputVoltage: reading,
  outputCurrent: reading,
  outputPowerKw: reading,
  earthResistance: reading,
  temperatureC: reading,
  otherReadings: z.string().trim().max(2000).optional(),
});

/** PUT /tickets/:id/service-report — the engineer's readings (NE/NP voltage, operating parameters). */
export const serviceReport = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const parsed = serviceReportSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid service report', parsed.error.flatten());
  res.json(
    await audited({ entityType: 'ticket', action: 'update', actor: actorFrom(req.user), entityId: req.params.id }, () =>
      ticketService.saveServiceReport(req.params.id, parsed.data, req.user?.name ?? 'Engineer'),
    ),
  );
});

export const troubleshootingStep = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ stepIndex: z.number().int().min(0), result: z.enum(['Passed', 'Failed', 'Not Applicable', 'Pending']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid troubleshooting payload', parsed.error.flatten());
  res.json(await ticketService.updateTroubleshootingStep(req.params.id, parsed.data.stepIndex, parsed.data.result));
});

export const serviceNote = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ diagnosis: z.string(), rootCause: z.string(), actionTaken: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid service note payload', parsed.error.flatten());
  res.json(await audited({ entityType: 'ticket', action: 'update', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.saveServiceNote(req.params.id, parsed.data)));
});

export const escalate = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({
    level: z.enum(['Level 1 – Support Engineer', 'Level 2 – Senior Engineer', 'Level 3 – Technical Team', 'Level 4 – Management']),
    reason: z.string().min(1),
    comments: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid escalation payload', parsed.error.flatten());
  const updated = await audited({ entityType: 'ticket', action: 'escalate', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.escalateTicket(req.params.id, parsed.data));
  notifyTicketActivity({ type: 'escalated', ticketId: updated.id, level: parsed.data.level, reason: parsed.data.reason }, who(req));
  res.json(updated);
});

export const resolve = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const before = await ticketService.getTicketById(req.params.id);
  const updated = await audited({ entityType: 'ticket', action: 'resolve', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.resolveTicket(req.params.id));
  notifyStatusChange(req, updated.id, before.status, updated.status);
  res.json(updated);
});

export const status = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ status: STATUS });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid status payload', parsed.error.flatten());
  const before = await ticketService.getTicketById(req.params.id);
  const updated = await audited({ entityType: 'ticket', action: 'status_change', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.changeTicketStatus(req.params.id, parsed.data.status));
  notifyStatusChange(req, updated.id, before.status, updated.status);
  res.json(updated);
});

export const priority = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ priority: PRIORITY });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid priority payload', parsed.error.flatten());
  const before = await ticketService.getTicketById(req.params.id);
  const updated = await audited({ entityType: 'ticket', action: 'priority_change', actor: actorFrom(req.user), entityId: req.params.id }, () => ticketService.changeTicketPriority(req.params.id, parsed.data.priority));
  if (before.priority !== updated.priority) notifyTicketActivity({ type: 'priority', ticketId: updated.id, priority: updated.priority }, who(req));
  res.json(updated);
});

/**
 * POST /tickets/:id/communications — emails a written update to the customer. Email is the only
 * channel; only Assigned and In Progress tickets take manual updates (the customer is emailed
 * automatically when the ticket is created, assigned and resolved).
 */
export const communicate = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({
    channel: z.literal('Email', { errorMap: () => ({ message: 'Customer updates are sent by Email only' }) }).optional(),
    message: z.string().trim().min(1, 'Message is required').max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid communication payload', parsed.error.flatten());
  res.json(await ticketService.sendCustomerUpdate(req.params.id, parsed.data.message, req.user?.name ?? 'CS Agent'));
});
