import type {
  CreateTicketInput,
  EscalationLevel,
  ListParams,
  NotificationLogEntry,
  Paged,
  Priority,
  SlaFilter,
  Ticket,
  TicketStatus,
  TroubleshootResult,
  UpdateTicketInput,
} from '@/types';
import type { AttachmentPurpose } from '@/types/common';
import type { ServiceReportInput } from '@/types/ticket';
import { del, downloadFile, get, post, put, uploadForm } from './apiClient';
import { listParamsQuery, toQueryString } from './listParams';

export interface TicketFilters {
  query?: string;
  status?: TicketStatus | 'All';
  /** One priority, or several joined by commas (e.g. 'High,Critical'). */
  priority?: Priority | 'All' | string;
  category?: string | 'All';
  engineerId?: string | 'All';
  customerId?: string;
  chargerId?: string;
  sla?: SlaFilter | 'All';
  /** Not Resolved. */
  open?: boolean;
  /** Has an engineer and not Resolved. */
  assigned?: boolean;
  /** 'today' = raised today. */
  created?: 'today';
  /** 'aisensy' = raised by the AiSensy WhatsApp chatbot. */
  channel?: 'aisensy';
}

function filterQuery(filters: TicketFilters) {
  return {
    q: filters.query,
    status: filters.status,
    priority: filters.priority,
    category: filters.category,
    engineerId: filters.engineerId,
    customerId: filters.customerId,
    chargerId: filters.chargerId,
    sla: filters.sla,
    open: filters.open ? 'true' : undefined,
    assigned: filters.assigned ? 'true' : undefined,
    created: filters.created,
    channel: filters.channel,
  };
}

// ===================== Reads =====================

/** Every matching ticket ("all" mode) — for the app-wide context, dashboard and reports. */
export async function getTickets(filters: TicketFilters = {}): Promise<Ticket[]> {
  return (await get<Paged<Ticket>>(`/tickets${toQueryString({ ...filterQuery(filters), all: true })}`)).data;
}

/** One page for the Tickets list screen. */
export async function getTicketsPage(filters: TicketFilters, list: ListParams = {}): Promise<Paged<Ticket>> {
  return get<Paged<Ticket>>(`/tickets${toQueryString({ ...filterQuery(filters), ...listParamsQuery(list) })}`);
}

export async function getTicketById(id: string): Promise<Ticket> {
  return get<Ticket>(`/tickets/${encodeURIComponent(id)}`);
}

/** Recent email notifications for the ticket (sent, failed or skipped), newest first. */
export async function getTicketNotifications(id: string): Promise<NotificationLogEntry[]> {
  return get<NotificationLogEntry[]>(`/tickets/${encodeURIComponent(id)}/notifications`);
}

// ===================== Writes =====================

export async function createTicket(input: CreateTicketInput): Promise<Ticket> {
  return post<Ticket>('/tickets', input);
}

export async function updateTicket(id: string, patch: UpdateTicketInput): Promise<Ticket> {
  return put<Ticket>(`/tickets/${encodeURIComponent(id)}`, patch);
}

/** Admin-only. Permanently removes the ticket and everything attached to it. */
export async function deleteTicket(id: string): Promise<void> {
  return del(`/tickets/${encodeURIComponent(id)}`);
}

export async function changeTicketStatus(id: string, status: TicketStatus): Promise<Ticket> {
  return put<Ticket>(`/tickets/${encodeURIComponent(id)}/status`, { status });
}

export async function changeTicketPriority(id: string, priority: Priority): Promise<Ticket> {
  return put<Ticket>(`/tickets/${encodeURIComponent(id)}/priority`, { priority });
}

export async function assignEngineer(ticketId: string, engineerId: string): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/assign`, { engineerId });
}

export async function addComment(ticketId: string, text: string, author = 'CS Agent'): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/comments`, { text, author });
}

/** Uploads one file to the ticket. `onProgress` receives 0–100 while the file is being sent. */
export interface EvidenceDetails {
  purpose: AttachmentPurpose;
  latitude?: number;
  longitude?: number;
  accuracyM?: number;
}

export async function uploadAttachment(
  ticketId: string,
  file: File,
  onProgress?: (percent: number) => void,
  evidence?: EvidenceDetails,
): Promise<Ticket> {
  const form = new FormData();
  // Fields before the file, so the server has them when it reads the file part.
  if (evidence) {
    form.append('purpose', evidence.purpose);
    if (evidence.latitude !== undefined) form.append('latitude', String(evidence.latitude));
    if (evidence.longitude !== undefined) form.append('longitude', String(evidence.longitude));
    if (evidence.accuracyM !== undefined) form.append('accuracyM', String(evidence.accuracyM));
  }
  form.append('file', file);
  return uploadForm<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/attachments`, form, onProgress);
}

export async function downloadAttachment(attachmentId: string, fileName: string): Promise<void> {
  return downloadFile(`/attachments/${encodeURIComponent(attachmentId)}/download`, fileName);
}

export async function updateTroubleshootingStep(
  ticketId: string,
  stepIndex: number,
  result: TroubleshootResult,
): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/troubleshooting`, { stepIndex, result });
}

/** The engineer's readings for the field service report. */
export async function saveServiceReport(ticketId: string, report: ServiceReportInput): Promise<Ticket> {
  return put<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/service-report`, report);
}

export async function saveServiceNote(
  ticketId: string,
  note: { diagnosis: string; rootCause: string; actionTaken: string },
): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/service-note`, note);
}

export async function escalateTicket(
  ticketId: string,
  payload: { level: EscalationLevel; reason: string; comments: string },
): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/escalate`, payload);
}

export async function resolveTicket(ticketId: string): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/resolve`, {});
}

/** Emails a written update to the ticket's customer (Assigned / In Progress tickets only). */
export async function sendCommunication(ticketId: string, message: string): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/communications`, { channel: 'Email', message });
}
