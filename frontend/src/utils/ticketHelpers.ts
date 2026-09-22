import type { BadgeTone, Priority, SlaState, Ticket, TicketStatus } from '@/types';
import { addMinutes, NOW } from './date';

export function slaStatus(ticket: Pick<Ticket, 'status' | 'createdDate' | 'slaHours'>): SlaState {
  if (ticket.status === 'Resolved' || ticket.status === 'Closed') {
    return { label: 'Met', tone: 'good' };
  }
  const dueAt = addMinutes(ticket.createdDate, ticket.slaHours * 60);
  const minsLeft = (dueAt.getTime() - NOW.getTime()) / 60000;
  if (minsLeft < 0) return { label: 'Breached', tone: 'bad', dueAt: dueAt.toISOString() };
  if (minsLeft < ticket.slaHours * 60 * 0.25) return { label: 'Due Soon', tone: 'warn', dueAt: dueAt.toISOString() };
  return { label: 'On Track', tone: 'good', dueAt: dueAt.toISOString() };
}

export function statusTone(status: TicketStatus): BadgeTone {
  const map: Record<TicketStatus, BadgeTone> = {
    New: 'blue',
    Assigned: 'purple',
    'In Progress': 'amber',
    'Waiting for Customer': 'grey',
    Escalated: 'red',
    Resolved: 'green',
    Closed: 'darkgrey',
  };
  return map[status] ?? 'grey';
}

export function priorityTone(priority: Priority): BadgeTone {
  const map: Record<Priority, BadgeTone> = {
    Low: 'grey',
    Medium: 'blue',
    High: 'amber',
    Critical: 'red',
  };
  return map[priority] ?? 'grey';
}
