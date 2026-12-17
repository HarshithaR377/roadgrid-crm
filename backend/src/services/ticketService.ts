import { pool, withTransaction } from '../config/db';
import { ApiError } from '../utils/ApiError';
import { SLA_HOURS, TROUBLESHOOTING_STEPS, nextTicketNumber } from '../utils/domain';
import { fileStorage } from '../storage/fileStorage';
import { SLA_SQL, computeSla, type SlaFilter } from '../utils/sla';
import type { ValidatedUpload } from '../middleware/upload';
import { queueTicketNotification, sendCustomerUpdateEmail } from '../notifications/ticketNotifications';
import { paged, type ListQuery, type Paged } from '../utils/listQuery';
import type {
  Ticket, CreateTicketInput, UpdateTicketInput, TicketStatus, Priority,
  EscalationLevel, TroubleshootResult, ServiceReport, AttachmentPurpose,
} from '../types';

export interface TicketFilters {
  query?: string;
  status?: TicketStatus | 'All';
  priority?: Priority | 'All';
  category?: string | 'All';
  engineerId?: string | 'All';
  customerId?: string;
  chargerId?: string;
  /** SLA state, already validated against SLA_FILTERS by the controller. */
  sla?: SlaFilter;
  /** Several priorities at once (e.g. High + Critical); overrides `priority`. */
  priorities?: Priority[];
  /** open = not Resolved. */
  open?: boolean;
  /** true = has an engineer and is not Resolved. */
  assigned?: boolean;
  /** Raised today (server's calendar day, the same day the dashboard counts). */
  createdToday?: boolean;
  /** Raised by the AiSensy WhatsApp chatbot (integrations/aisensy.ts sets this source and sub-category). */
  fromAisensy?: boolean;
}

async function assembleTicket(id: string): Promise<Ticket> {
  const [ticketRes, attRes, tsRes, commentRes, commRes, timelineRes, reportRes] = await Promise.all([
    pool.query(`SELECT * FROM tickets WHERE id = $1`, [id]),
    pool.query(
      `SELECT a.id::text AS id, a.name, a.type, a.mime_type, a.size_bytes, a.created_at,
              a.purpose, a.latitude, a.longitude, a.gps_accuracy_m,
              a.stored_name IS NOT NULL AS downloadable, u.name AS uploaded_by_name
       FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by
       WHERE a.ticket_id = $1 ORDER BY a.id`,
      [id],
    ),
    pool.query(`SELECT step, result FROM ticket_troubleshooting_steps WHERE ticket_id = $1 ORDER BY step_index`, [id]),
    pool.query(`SELECT author, text, created_at FROM ticket_comments WHERE ticket_id = $1 ORDER BY created_at`, [id]),
    pool.query(`SELECT channel, message, created_at FROM ticket_communications WHERE ticket_id = $1 ORDER BY created_at`, [id]),
    pool.query(`SELECT actor, text, created_at FROM ticket_activities WHERE ticket_id = $1 ORDER BY created_at`, [id]),
    pool.query(`SELECT * FROM ticket_service_reports WHERE ticket_id = $1`, [id]),
  ]);

  const row = ticketRes.rows[0];
  if (!row) throw ApiError.notFound(`Ticket ${id} not found`);
  const sla = computeSla({ status: row.status, createdDate: row.created_date, slaHours: row.sla_hours });

  const ticket: Ticket = {
    id: row.id,
    customerId: row.customer_id,
    chargerId: row.charger_id,
    category: row.category,
    subCategory: row.sub_category,
    description: row.description,
    priority: row.priority,
    source: row.source,
    status: row.status,
    assignedEngineerId: row.assigned_engineer_id,
    createdDate: new Date(row.created_date).toISOString(),
    slaHours: row.sla_hours,
    slaDueAt: sla.dueAt,
    slaState: sla.state,
    attachments: attRes.rows.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      mimeType: a.mime_type,
      sizeBytes: a.size_bytes,
      uploadedBy: a.uploaded_by_name,
      createdAt: new Date(a.created_at).toISOString(),
      downloadable: a.downloadable,
      purpose: a.purpose,
      latitude: a.latitude,
      longitude: a.longitude,
      gpsAccuracyM: a.gps_accuracy_m,
    })),
    troubleshooting: tsRes.rows,
    comments: commentRes.rows.map((c) => ({ time: new Date(c.created_at).toISOString(), author: c.author, text: c.text })),
    communications: commRes.rows.map((c) => ({ channel: c.channel, time: new Date(c.created_at).toISOString(), message: c.message })),
    escalation: row.escalation_level
      ? {
          level: row.escalation_level,
          reason: row.escalation_reason,
          comments: row.escalation_comments,
          raisedAt: new Date(row.escalation_raised_at).toISOString(),
        }
      : null,
    diagnosis: row.diagnosis,
    rootCause: row.root_cause,
    actionTaken: row.action_taken,
    timeline: timelineRes.rows.map((t) => ({ time: new Date(t.created_at).toISOString(), actor: t.actor, text: t.text })),
    serviceReport: buildServiceReport(reportRes.rows[0], attRes.rows, !!row.assigned_engineer_id),
  };
  return ticket;
}

// ===================== Field service report (ticket closure) =====================

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** Readings the engineer must record, with the label shown when one is missing. */
const REQUIRED_READINGS: [keyof ServiceReport, string][] = [
  ['neVoltage', 'NE voltage'],
  ['npVoltage', 'NP voltage'],
  ['inputVoltage', 'Input voltage'],
  ['outputVoltage', 'Output voltage'],
  ['outputCurrent', 'Output current'],
  ['outputPowerKw', 'Output power (kW)'],
  ['earthResistance', 'Earth resistance'],
];

/** Photos the engineer must upload, with the label shown when one is missing. */
const REQUIRED_PHOTOS: [AttachmentPurpose, string][] = [
  ['selfie', 'Selfie with the charger (with GPS location)'],
  ['frs', 'FRS report photo'],
  ['working', 'Photo of the charger installed and working'],
];

function buildServiceReport(r: any, attachments: any[], hasEngineer: boolean): ServiceReport {
  const report: ServiceReport = {
    neVoltage: num(r?.ne_voltage),
    npVoltage: num(r?.np_voltage),
    inputVoltage: num(r?.input_voltage),
    outputVoltage: num(r?.output_voltage),
    outputCurrent: num(r?.output_current),
    outputPowerKw: num(r?.output_power_kw),
    earthResistance: num(r?.earth_resistance),
    temperatureC: num(r?.temperature_c),
    otherReadings: r?.other_readings ?? '',
    updatedBy: r?.updated_by ?? '',
    updatedAt: r?.updated_at ? new Date(r.updated_at).toISOString() : null,
    missing: [],
    required: hasEngineer,
  };
  for (const [key, label] of REQUIRED_READINGS) if (report[key] === null) report.missing.push(label);
  for (const [purpose, label] of REQUIRED_PHOTOS) {
    const ok = attachments.some(
      (a) => a.purpose === purpose && a.downloadable && (purpose !== 'selfie' || (a.latitude != null && a.longitude != null)),
    );
    if (!ok) report.missing.push(label);
  }
  return report;
}

/**
 * A ticket with an engineer can only be resolved once the engineer's field service report is complete:
 * the readings above plus the selfie (with GPS), the FRS report photo and an installed-and-working photo.
 * Tickets nobody was sent to (no engineer) can be resolved without one.
 */
async function assertCanResolve(client: import('pg').PoolClient, ticketId: string) {
  const [t, r, a] = await Promise.all([
    client.query(`SELECT assigned_engineer_id FROM tickets WHERE id = $1`, [ticketId]),
    client.query(`SELECT * FROM ticket_service_reports WHERE ticket_id = $1`, [ticketId]),
    client.query(
      `SELECT purpose, latitude, longitude, stored_name IS NOT NULL AS downloadable FROM attachments WHERE ticket_id = $1 AND purpose IS NOT NULL`,
      [ticketId],
    ),
  ]);
  if (!t.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
  const report = buildServiceReport(r.rows[0], a.rows, !!t.rows[0].assigned_engineer_id);
  if (report.required && report.missing.length) {
    throw new ApiError(
      `The ticket can't be closed until the engineer's field service report is complete. Missing: ${report.missing.join(', ')}.`,
      409,
      { missing: report.missing },
    );
  }
}

export interface ServiceReportInput {
  neVoltage?: number | null;
  npVoltage?: number | null;
  inputVoltage?: number | null;
  outputVoltage?: number | null;
  outputCurrent?: number | null;
  outputPowerKw?: number | null;
  earthResistance?: number | null;
  temperatureC?: number | null;
  otherReadings?: string;
}

export async function saveServiceReport(ticketId: string, input: ServiceReportInput, actor: string): Promise<Ticket> {
  await withTransaction(async (client) => {
    const t = await client.query(`SELECT status FROM tickets WHERE id = $1 FOR UPDATE`, [ticketId]);
    if (!t.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
    if (t.rows[0].status === 'Resolved') throw ApiError.conflict('This ticket is resolved; its service report can no longer be changed');
    const cols: [keyof ServiceReportInput, string][] = [
      ['neVoltage', 'ne_voltage'], ['npVoltage', 'np_voltage'], ['inputVoltage', 'input_voltage'],
      ['outputVoltage', 'output_voltage'], ['outputCurrent', 'output_current'], ['outputPowerKw', 'output_power_kw'],
      ['earthResistance', 'earth_resistance'], ['temperatureC', 'temperature_c'], ['otherReadings', 'other_readings'],
    ];
    await client.query(`INSERT INTO ticket_service_reports (ticket_id) VALUES ($1) ON CONFLICT (ticket_id) DO NOTHING`, [ticketId]);
    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, col] of cols) {
      if (input[key] !== undefined) { values.push(input[key]); sets.push(`${col} = $${values.length}`); }
    }
    values.push(actor);
    sets.push(`updated_by = $${values.length}`, 'updated_at = now()');
    values.push(ticketId);
    await client.query(`UPDATE ticket_service_reports SET ${sets.join(', ')} WHERE ticket_id = $${values.length}`, values);
    await pushTimeline(client, ticketId, 'Field service readings recorded.', actor);
  });
  return assembleTicket(ticketId);
}

async function pushTimeline(client: import('pg').PoolClient, ticketId: string, text: string, actor = 'CS Agent') {
  await client.query(`INSERT INTO ticket_activities (ticket_id, actor, text) VALUES ($1,$2,$3)`, [ticketId, actor, text]);
}

// ===================== Reads =====================

/** Public sortBy names for GET /tickets → fixed SQL expressions (the only values that reach ORDER BY). */
export const TICKET_SORTS: Record<string, string> = {
  id: 't.id',
  createdDate: 't.created_date',
  // Business order rather than alphabetical: Critical is the "highest".
  priority: `CASE t.priority WHEN 'Low' THEN 1 WHEN 'Medium' THEN 2 WHEN 'High' THEN 3 WHEN 'Critical' THEN 4 END`,
  status: 't.status',
  category: 't.category::text',
  customer: 'c.name',
  slaDue: `(t.created_date + t.sla_hours * interval '1 hour')`,
};
export const TICKET_SORT_DEFAULTS = { sortBy: 'createdDate', sortDir: 'desc' as const, tieBreaker: 't.id' };

/** WHERE clause for the ticket list filters; expects `tickets t` joined with `customers c`. Also used by exports. */
export function ticketWhere(filters: TicketFilters): { where: string; values: any[] } {
  const clauses: string[] = [];
  const values: any[] = [];

  if (filters.customerId) { values.push(filters.customerId); clauses.push(`t.customer_id = $${values.length}`); }
  if (filters.chargerId) { values.push(filters.chargerId); clauses.push(`t.charger_id = $${values.length}`); }
  if (filters.status && filters.status !== 'All') { values.push(filters.status); clauses.push(`t.status = $${values.length}`); }
  if (filters.priorities?.length) { values.push(filters.priorities); clauses.push(`t.priority = ANY($${values.length}::priority[])`); }
  else if (filters.priority && filters.priority !== 'All') { values.push(filters.priority); clauses.push(`t.priority = $${values.length}`); }
  if (filters.open) clauses.push(`t.status <> 'Resolved'`);
  if (filters.assigned) clauses.push(`t.assigned_engineer_id IS NOT NULL AND t.status <> 'Resolved'`);
  if (filters.createdToday) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    values.push(start.toISOString(), end.toISOString());
    clauses.push(`t.created_date >= $${values.length - 1} AND t.created_date < $${values.length}`);
  }
  if (filters.fromAisensy) clauses.push(`(t.source = 'WhatsApp' AND t.sub_category = 'WhatsApp chatbot')`);
  if (filters.category && filters.category !== 'All') { values.push(filters.category); clauses.push(`t.category = $${values.length}`); }
  if (filters.engineerId && filters.engineerId !== 'All') { values.push(filters.engineerId); clauses.push(`t.assigned_engineer_id = $${values.length}`); }
  // Fixed SQL fragments chosen by a whitelisted key — user input never reaches the SQL text.
  if (filters.sla) clauses.push(SLA_SQL[filters.sla]);
  // Every word must match somewhere (ticket id, charger, customer, phone, category, description, engineer);
  // a phone number matches with or without spaces and +91.
  const words = (filters.query ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 8);
  for (const word of words) {
    values.push(`%${word}%`);
    const i = values.length;
    const digits = word.replace(/\D/g, '');
    let phoneDigits = '';
    if (digits.length >= 4 && digits.length === word.replace(/[\s+\-()]/g, '').length) {
      values.push(`%${digits.slice(-10)}%`);
      phoneDigits = ` OR regexp_replace(c.phone, '\\D', '', 'g') LIKE $${values.length}`;
    }
    clauses.push(
      `(t.id ILIKE $${i} OR COALESCE(t.charger_id,'') ILIKE $${i} OR c.name ILIKE $${i} OR c.company ILIKE $${i} OR c.phone ILIKE $${i}` +
        ` OR t.category::text ILIKE $${i} OR t.description ILIKE $${i}` +
        ` OR EXISTS (SELECT 1 FROM engineers e WHERE e.id = t.assigned_engineer_id AND e.name ILIKE $${i})${phoneDigits})`,
    );
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

/** Filtered, sorted page of tickets (or every match when list.all). */
export async function getTicketsPage(filters: TicketFilters, list: ListQuery): Promise<Paged<Ticket>> {
  const { where, values } = ticketWhere(filters);
  const from = `FROM tickets t LEFT JOIN customers c ON c.id = t.customer_id ${where}`;
  const [count, ids] = await Promise.all([
    pool.query(`SELECT count(*)::int AS n ${from}`, values),
    pool.query(`SELECT t.id ${from} ORDER BY ${list.orderSql} ${list.limitSql}`, values),
  ]);
  const data = await Promise.all(ids.rows.map((r) => assembleTicket(r.id)));
  return paged(data, count.rows[0].n, list);
}

export async function getTicketById(id: string): Promise<Ticket> {
  return assembleTicket(id);
}

// ===================== Writes =====================

export async function createTicket(input: CreateTicketInput): Promise<Ticket> {
  const id = await nextTicketNumber();
  const slaHours = SLA_HOURS[input.priority];
  const steps = TROUBLESHOOTING_STEPS[input.category] ?? TROUBLESHOOTING_STEPS.Other;

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO tickets (id, customer_id, charger_id, category, sub_category, description, priority, source, status, sla_hours)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'New',$9)`,
      [id, input.customerId, input.chargerId, input.category, input.subCategory ?? 'General', input.description, input.priority, input.source, slaHours],
    );

    for (const [i, step] of steps.entries()) {
      await client.query(
        `INSERT INTO ticket_troubleshooting_steps (ticket_id, step_index, step, result) VALUES ($1,$2,$3,'Pending')`,
        [id, i, step],
      );
    }

    for (const att of input.attachments ?? []) {
      await client.query(`INSERT INTO attachments (ticket_id, name, type) VALUES ($1,$2,$3)`, [id, att.name, att.type]);
    }

    await pushTimeline(client, id, `Customer complaint received via ${input.source}.`, 'System');
    await pushTimeline(client, id, `Ticket ${id} automatically created.`, 'System');
    await logAutoEmail(client, id, `We have received your complaint. Your ROADGRID support ticket ${id} is registered with status New.`);
  });

  queueTicketNotification('created', id, 'New');
  return assembleTicket(id);
}

export async function updateTicket(id: string, patch: UpdateTicketInput, actor = 'CS Agent'): Promise<Ticket> {
  await assembleTicket(id); // 404 if missing
  const colMap: Record<string, string> = {
    status: 'status', priority: 'priority', diagnosis: 'diagnosis', rootCause: 'root_cause', actionTaken: 'action_taken',
    description: 'description', category: 'category', subCategory: 'sub_category', source: 'source',
  };
  const sets: string[] = [];
  const values: any[] = [];
  Object.entries(colMap).forEach(([key, col]) => {
    const val = (patch as any)[key];
    if (val !== undefined) {
      values.push(val);
      sets.push(`${col} = $${values.length}`);
    }
  });
  // Keep the SLA window in step with the priority, as changeTicketPriority does.
  if (patch.priority) {
    values.push(SLA_HOURS[patch.priority]);
    sets.push(`sla_hours = $${values.length}`);
  }
  let becameResolved = false;
  if (sets.length) {
    values.push(id);
    const detailsEdited = ['description', 'category', 'subCategory', 'source'].some((k) => (patch as any)[k] !== undefined);
    await withTransaction(async (client) => {
      const before = await client.query(`SELECT status FROM tickets WHERE id = $1 FOR UPDATE`, [id]);
      if (patch.status === 'Resolved' && before.rows[0]?.status !== 'Resolved') await assertCanResolve(client, id);
      await client.query(`UPDATE tickets SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
      if (detailsEdited) await pushTimeline(client, id, 'Ticket details edited.', actor);
      becameResolved = patch.status === 'Resolved' && before.rows[0]?.status !== 'Resolved';
      if (becameResolved) await logAutoEmail(client, id, resolvedMessage(id));
    });
  }
  if (becameResolved) queueTicketNotification('resolved', id, 'Resolved');
  return assembleTicket(id);
}

/**
 * Permanently deletes a ticket. Timeline, comments, troubleshooting, attachments and service
 * history rows go with it (ON DELETE CASCADE); stored attachment files are removed afterwards.
 */
export async function deleteTicket(id: string): Promise<void> {
  const storedNames = await withTransaction(async (client) => {
    const files = await client.query(
      `SELECT stored_name FROM attachments WHERE ticket_id = $1 AND stored_name IS NOT NULL`,
      [id],
    );
    const { rowCount } = await client.query(`DELETE FROM tickets WHERE id = $1`, [id]);
    if (!rowCount) throw ApiError.notFound(`Ticket ${id} not found`);
    return files.rows.map((r) => r.stored_name as string);
  });
  // Only after the rows are gone; a failed file removal leaves an orphan file, never a broken row.
  await Promise.all(storedNames.map((n) => fileStorage.delete(n).catch(() => undefined)));
}

export async function changeTicketStatus(id: string, status: TicketStatus): Promise<Ticket> {
  const previous = await withTransaction(async (client) => {
    const before = await client.query(`SELECT status FROM tickets WHERE id = $1 FOR UPDATE`, [id]);
    if (!before.rows[0]) throw ApiError.notFound(`Ticket ${id} not found`);
    if (status === 'Resolved' && before.rows[0].status !== 'Resolved') await assertCanResolve(client, id);
    await client.query(`UPDATE tickets SET status = $1 WHERE id = $2`, [status, id]);
    await pushTimeline(client, id, `Status changed to ${status}.`);
    if (status === 'Resolved' && before.rows[0].status !== 'Resolved') await logAutoEmail(client, id, resolvedMessage(id));
    return before.rows[0].status as TicketStatus;
  });
  if (status === 'Resolved' && previous !== 'Resolved') queueTicketNotification('resolved', id, 'Resolved');
  return assembleTicket(id);
}

export async function changeTicketPriority(id: string, priority: Priority): Promise<Ticket> {
  await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE tickets SET priority = $1, sla_hours = $2 WHERE id = $3`,
      [priority, SLA_HOURS[priority], id],
    );
    if (!rowCount) throw ApiError.notFound(`Ticket ${id} not found`);
    await pushTimeline(client, id, `Priority changed to ${priority}.`);
  });
  return assembleTicket(id);
}

export async function assignEngineer(ticketId: string, engineerId: string, assignedBy?: string): Promise<Ticket> {
  const statusAfter = await withTransaction(async (client) => {
    const engRes = await client.query(`SELECT id, name FROM engineers WHERE id = $1`, [engineerId]);
    if (!engRes.rows[0]) throw ApiError.notFound(`Engineer ${engineerId} not found`);
    const engineer = engRes.rows[0];

    const tRes = await client.query(`SELECT status FROM tickets WHERE id = $1`, [ticketId]);
    if (!tRes.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
    const newStatus = tRes.rows[0].status === 'New' ? 'Assigned' : tRes.rows[0].status;

    await client.query(`UPDATE tickets SET assigned_engineer_id = $1, status = $2 WHERE id = $3`, [engineerId, newStatus, ticketId]);
    await client.query(`INSERT INTO ticket_assignments (ticket_id, engineer_id, assigned_by) VALUES ($1,$2,$3)`, [ticketId, engineerId, assignedBy ?? null]);
    await pushTimeline(client, ticketId, `Ticket assigned to ${engineer.name}.`);
    await logAutoEmail(client, ticketId, `Your ROADGRID support ticket ${ticketId} has been assigned to our service engineer ${engineer.name}. Status: ${newStatus}.`);
    return newStatus as string;
  });
  queueTicketNotification('assigned', ticketId, statusAfter);
  return assembleTicket(ticketId);
}

export async function addComment(ticketId: string, text: string, author = 'CS Agent'): Promise<Ticket> {
  await withTransaction(async (client) => {
    const t = await client.query(`SELECT id FROM tickets WHERE id = $1`, [ticketId]);
    if (!t.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
    await client.query(`INSERT INTO ticket_comments (ticket_id, author, text) VALUES ($1,$2,$3)`, [ticketId, author, text]);
    await pushTimeline(client, ticketId, `Comment added: "${text}"`, author);
  });
  return assembleTicket(ticketId);
}

/**
 * Stores an uploaded file and records it on the ticket. The file is written to storage first;
 * if the database insert fails, the stored file is removed again so nothing is orphaned.
 */
export async function uploadAttachment(
  ticketId: string,
  upload: ValidatedUpload,
  uploader: { id: string; name: string },
  evidence: { purpose?: AttachmentPurpose; latitude?: number; longitude?: number; accuracyM?: number } = {},
): Promise<Ticket> {
  const exists = await pool.query(`SELECT id FROM tickets WHERE id = $1`, [ticketId]);
  if (!exists.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);

  const storedName = await fileStorage.save(upload.buffer, upload.extension);
  try {
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO attachments (ticket_id, name, type, stored_name, mime_type, size_bytes, uploaded_by, purpose, latitude, longitude, gps_accuracy_m)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          ticketId, upload.originalName, upload.attachmentType, storedName, upload.mimeType, upload.sizeBytes, uploader.id,
          evidence.purpose ?? null, evidence.latitude ?? null, evidence.longitude ?? null, evidence.accuracyM ?? null,
        ],
      );
      const label = evidence.purpose ? EVIDENCE_LABEL[evidence.purpose] : 'Attachment';
      const where = evidence.latitude != null ? ` (GPS ${evidence.latitude.toFixed(5)}, ${evidence.longitude!.toFixed(5)})` : '';
      await pushTimeline(client, ticketId, `${label} uploaded: ${upload.originalName}${where}.`, uploader.name);
    });
  } catch (err) {
    await fileStorage.delete(storedName).catch(() => undefined);
    throw err;
  }
  return assembleTicket(ticketId);
}

const EVIDENCE_LABEL: Record<AttachmentPurpose, string> = {
  selfie: 'Engineer selfie with charger',
  frs: 'FRS report photo',
  working: 'Installed-and-working photo',
};

export interface StoredAttachment {
  id: string;
  ticketId: string;
  name: string;
  storedName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
}

export async function getAttachmentById(id: string): Promise<StoredAttachment> {
  const { rows } = await pool.query(
    `SELECT id::text AS id, ticket_id, name, stored_name, mime_type, size_bytes FROM attachments WHERE id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) throw ApiError.notFound(`Attachment ${id} not found`);
  return {
    id: row.id,
    ticketId: row.ticket_id,
    name: row.name,
    storedName: row.stored_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
  };
}

export async function updateTroubleshootingStep(ticketId: string, stepIndex: number, result: TroubleshootResult): Promise<Ticket> {
  const { rowCount } = await pool.query(
    `UPDATE ticket_troubleshooting_steps SET result = $1 WHERE ticket_id = $2 AND step_index = $3`,
    [result, ticketId, stepIndex],
  );
  if (!rowCount) throw ApiError.badRequest('Invalid troubleshooting step index');
  return assembleTicket(ticketId);
}

export async function saveServiceNote(
  ticketId: string,
  note: { diagnosis: string; rootCause: string; actionTaken: string },
): Promise<Ticket> {
  await withTransaction(async (client) => {
    const t = await client.query(
      `UPDATE tickets SET diagnosis = $1, root_cause = $2, action_taken = $3 WHERE id = $4 RETURNING assigned_engineer_id`,
      [note.diagnosis, note.rootCause, note.actionTaken, ticketId],
    );
    if (!t.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
    let actorName = 'Engineer';
    if (t.rows[0].assigned_engineer_id) {
      const e = await client.query(`SELECT name FROM engineers WHERE id = $1`, [t.rows[0].assigned_engineer_id]);
      if (e.rows[0]) actorName = e.rows[0].name;
    }
    await pushTimeline(client, ticketId, 'Service note updated — diagnosis and action taken recorded.', actorName);
  });
  return assembleTicket(ticketId);
}

export async function escalateTicket(
  ticketId: string,
  payload: { level: EscalationLevel; reason: string; comments: string },
): Promise<Ticket> {
  await withTransaction(async (client) => {
    const t = await client.query(
      `UPDATE tickets
       SET escalation_level = $1, escalation_reason = $2, escalation_comments = $3, escalation_raised_at = now()
       WHERE id = $4 RETURNING assigned_engineer_id`,
      [payload.level, payload.reason, payload.comments, ticketId],
    );
    if (!t.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
    let actorName = 'CS Agent';
    if (t.rows[0].assigned_engineer_id) {
      const e = await client.query(`SELECT name FROM engineers WHERE id = $1`, [t.rows[0].assigned_engineer_id]);
      if (e.rows[0]) actorName = e.rows[0].name;
    }
    await pushTimeline(client, ticketId, `Ticket escalated to ${payload.level} — ${payload.reason}.`, actorName);
  });
  return assembleTicket(ticketId);
}

export async function resolveTicket(ticketId: string): Promise<Ticket> {
  const wasResolved = await withTransaction(async (client) => {
    const before = await client.query(`SELECT status FROM tickets WHERE id = $1 FOR UPDATE`, [ticketId]);
    if (before.rows[0] && before.rows[0].status !== 'Resolved') await assertCanResolve(client, ticketId);
    const t = await client.query(
      `UPDATE tickets SET status = 'Resolved' WHERE id = $1 RETURNING assigned_engineer_id, root_cause, action_taken`,
      [ticketId],
    );
    if (!t.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
    let actorName = 'Engineer';
    if (t.rows[0].assigned_engineer_id) {
      const e = await client.query(`SELECT name FROM engineers WHERE id = $1`, [t.rows[0].assigned_engineer_id]);
      if (e.rows[0]) actorName = e.rows[0].name;
    }
    await pushTimeline(client, ticketId, `Issue identified: ${t.rows[0].root_cause || 'diagnosed on site'}.`, actorName);
    await pushTimeline(client, ticketId, `Repair completed. ${t.rows[0].action_taken || 'Fault rectified.'}`, actorName);
    await pushTimeline(client, ticketId, 'Ticket marked Resolved.', actorName);
    if (before.rows[0]?.status !== 'Resolved') await logAutoEmail(client, ticketId, resolvedMessage(ticketId));

    // Record in service_history now that it's resolved.
    const details = await client.query(
      `SELECT customer_id, charger_id, category, assigned_engineer_id, diagnosis, action_taken, created_date FROM tickets WHERE id = $1`,
      [ticketId],
    );
    const d = details.rows[0];
    await client.query(
      `INSERT INTO service_history (ticket_id, customer_id, charger_id, category, engineer_id, diagnosis, action_taken, service_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now())`,
      [ticketId, d.customer_id, d.charger_id, d.category, d.assigned_engineer_id, d.diagnosis, d.action_taken],
    );
    return before.rows[0]?.status === 'Resolved';
  });
  if (!wasResolved) queueTicketNotification('resolved', ticketId, 'Resolved');
  return assembleTicket(ticketId);
}

/**
 * Emails a written update to the customer from the Communication tab. Only Assigned and
 * In Progress tickets take manual updates: the customer is emailed automatically when a ticket
 * is created, assigned and resolved. The update is recorded only if the email actually went out.
 */
export async function sendCustomerUpdate(ticketId: string, message: string, actor = 'CS Agent'): Promise<Ticket> {
  const t = await pool.query(`SELECT status FROM tickets WHERE id = $1`, [ticketId]);
  if (!t.rows[0]) throw ApiError.notFound(`Ticket ${ticketId} not found`);
  const status = t.rows[0].status as TicketStatus;
  if (!MANUAL_UPDATE_STATUSES.includes(status)) {
    throw ApiError.conflict(
      `Updates for ${status} tickets are emailed to the customer automatically; Send Update works on Assigned and In Progress tickets.`,
    );
  }

  const result = await sendCustomerUpdateEmail(ticketId, message);
  if (result.status !== 'SENT') {
    const reason = result.error ?? 'unknown error';
    if (result.status === 'FAILED') throw new ApiError(`The email could not be sent: ${reason}`, 502);
    throw ApiError.badRequest(`The email was not sent: ${reason}`);
  }

  await withTransaction(async (client) => {
    await client.query(`INSERT INTO ticket_communications (ticket_id, channel, message) VALUES ($1,'Email',$2)`, [ticketId, message]);
    await client.query(`INSERT INTO notifications (ticket_id, channel, message) VALUES ($1,'Email',$2)`, [ticketId, message]);
    await pushTimeline(client, ticketId, 'Customer update emailed.', actor);
  });
  return assembleTicket(ticketId);
}

/** Statuses where an agent sends customer updates by hand (the others are emailed automatically). */
const MANUAL_UPDATE_STATUSES: TicketStatus[] = ['Assigned', 'In Progress'];

function resolvedMessage(ticketId: string): string {
  return `Your ROADGRID support ticket ${ticketId} has been resolved. Status: Resolved.`;
}

/**
 * Records an automatic customer email in the ticket's communication history. Delivery itself
 * happens in the background after commit (queueTicketNotification); its outcome is in the
 * ticket's notification log.
 */
async function logAutoEmail(client: import('pg').PoolClient, ticketId: string, message: string) {
  await client.query(`INSERT INTO ticket_communications (ticket_id, channel, message) VALUES ($1,'Email',$2)`, [ticketId, `Automatic email: ${message}`]);
}
