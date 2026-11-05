import type { BadgeTone, Priority, SlaFilter, SlaState, Ticket, TicketStatus } from '@/types';
import { addMinutes } from './date';

/** Same 20% threshold as backend/src/utils/sla.ts. */
const AT_RISK_FRACTION = 0.2;

/**
 * SLA state of a ticket against the real current time. Uses the API's slaDueAt when present,
 * so screens agree with the server; recomputing locally keeps badges fresh between refreshes.
 */
export function slaStatus(ticket: Pick<Ticket, 'status' | 'createdDate' | 'slaHours' | 'slaDueAt'>, now: Date = new Date()): SlaState {
  const dueAt = ticket.slaDueAt ? new Date(ticket.slaDueAt) : addMinutes(ticket.createdDate, ticket.slaHours * 60);
  if (ticket.status === 'Resolved' || ticket.status === 'Closed') {
    return { label: 'Completed', tone: 'done', dueAt: dueAt.toISOString() };
  }
  const minutesLeft = (dueAt.getTime() - now.getTime()) / 60000;
  const base = { dueAt: dueAt.toISOString(), minutesLeft };
  if (minutesLeft < 0) return { label: 'Overdue', tone: 'bad', ...base };
  if (minutesLeft < ticket.slaHours * 60 * AT_RISK_FRACTION) return { label: 'At Risk', tone: 'warn', ...base };
  return { label: 'On Track', tone: 'good', ...base };
}

export function slaBadgeTone(sla: SlaState): BadgeTone {
  return { good: 'green', warn: 'amber', bad: 'red', done: 'grey' }[sla.tone] as BadgeTone;
}

export const SLA_FILTER_LABELS: Record<SlaFilter, SlaState['label']> = {
  on_track: 'On Track',
  at_risk: 'At Risk',
  overdue: 'Overdue',
  completed: 'Completed',
};

/** "2h 15m left" / "3h 40m overdue" for the SLA panel. */
export function fmtSlaRemaining(minutesLeft: number): string {
  const m = Math.abs(Math.round(minutesLeft));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  const text = d ? `${d}d ${h}h` : h ? `${h}h ${mins}m` : `${mins}m`;
  return minutesLeft < 0 ? `${text} overdue` : `${text} left`;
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
