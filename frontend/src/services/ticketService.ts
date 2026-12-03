import type {
  CommunicationChannel,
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
import { del, downloadFile, get, post, put, uploadForm } from './apiClient';
import { listParamsQuery, toQueryString } from './listParams';

export interface TicketFilters {
  query?: string;
  status?: TicketStatus | 'All';
  priority?: Priority | 'All';
  category?: string | 'All';
  engineerId?: string | 'All';
  customerId?: string;
  chargerId?: string;
  sla?: SlaFilter | 'All';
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
export async function uploadAttachment(ticketId: string, file: File, onProgress?: (percent: number) => void): Promise<Ticket> {
  const form = new FormData();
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

export async function closeTicket(ticketId: string): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/close`, {});
}

export async function sendCommunication(
  ticketId: string,
  channel: CommunicationChannel,
  message: string,
): Promise<Ticket> {
  return post<Ticket>(`/tickets/${encodeURIComponent(ticketId)}/communications`, { channel, message });
}
