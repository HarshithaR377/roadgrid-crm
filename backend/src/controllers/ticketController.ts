import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as ticketService from '../services/ticketService';

const CATEGORY = z.enum([
  'Charger Not Working', 'Charging Failure', 'App Not Working', 'RFID Issue', 'Display Issue',
  'Payment Issue', 'Connectivity Issue', 'Installation Issue', 'Physical Damage', 'Overheating', 'Other',
]);
const PRIORITY = z.enum(['Low', 'Medium', 'High', 'Critical']);
const SOURCE = z.enum(['Phone Call', 'WhatsApp', 'Email', 'Website', 'Mobile App', 'Engineer', 'Customer Portal']);
const STATUS = z.enum(['New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Escalated', 'Resolved', 'Closed']);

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
});

/** Engineers may only see/act on tickets assigned to them; every other role sees everything. */
async function assertAccessible(req: Request, ticketId: string) {
  if (req.user?.role !== 'ENGINEER') return;
  const ticket = await ticketService.getTicketById(ticketId);
  if (ticket.assignedEngineerId !== req.user.engineerId) {
    throw ApiError.forbidden('You can only act on tickets assigned to you');
  }
}

export const list = asyncHandler(async (req: Request, res: Response) => {
  const filters: ticketService.TicketFilters = {
    query: typeof req.query.q === 'string' ? req.query.q : undefined,
    status: req.query.status as any,
    priority: req.query.priority as any,
    category: req.query.category as any,
    engineerId: req.query.engineerId as any,
    customerId: typeof req.query.customerId === 'string' ? req.query.customerId : undefined,
    chargerId: typeof req.query.chargerId === 'string' ? req.query.chargerId : undefined,
  };
  // Engineers only ever see their own assigned tickets, regardless of query params.
  if (req.user?.role === 'ENGINEER') filters.engineerId = req.user.engineerId ?? '__none__';
  res.json(await ticketService.getTickets(filters));
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  res.json(await ticketService.getTicketById(req.params.id));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid ticket payload', parsed.error.flatten());
  res.status(201).json(await ticketService.createTicket(parsed.data));
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid ticket payload', parsed.error.flatten());
  res.json(await ticketService.updateTicket(req.params.id, parsed.data));
});

export const assign = asyncHandler(async (req: Request, res: Response) => {
  const schema = z.object({ engineerId: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('engineerId is required', parsed.error.flatten());
  res.json(await ticketService.assignEngineer(req.params.id, parsed.data.engineerId, req.user?.id));
});

export const comment = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ text: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('text is required', parsed.error.flatten());
  res.json(await ticketService.addComment(req.params.id, parsed.data.text, req.user?.name ?? 'CS Agent'));
});

export const attachment = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ name: z.string().optional(), type: z.enum(['photo', 'video', 'doc', 'image']).optional() });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) throw ApiError.badRequest('Invalid attachment payload', parsed.error.flatten());
  res.json(await ticketService.uploadAttachment(req.params.id, parsed.data.name, parsed.data.type));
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
  res.json(await ticketService.saveServiceNote(req.params.id, parsed.data));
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
  res.json(await ticketService.escalateTicket(req.params.id, parsed.data));
});

export const resolve = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  res.json(await ticketService.resolveTicket(req.params.id));
});

export const close = asyncHandler(async (req: Request, res: Response) => {
  res.json(await ticketService.closeTicket(req.params.id));
});

export const status = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ status: STATUS });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid status payload', parsed.error.flatten());
  res.json(await ticketService.changeTicketStatus(req.params.id, parsed.data.status));
});

export const priority = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ priority: PRIORITY });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid priority payload', parsed.error.flatten());
  res.json(await ticketService.changeTicketPriority(req.params.id, parsed.data.priority));
});

export const communicate = asyncHandler(async (req: Request, res: Response) => {
  await assertAccessible(req, req.params.id);
  const schema = z.object({ channel: z.enum(['SMS', 'Email', 'WhatsApp']), message: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('Invalid communication payload', parsed.error.flatten());
  res.json(await ticketService.sendCommunication(req.params.id, parsed.data.channel, parsed.data.message));
});
