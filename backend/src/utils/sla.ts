import type { TicketStatus } from '../types';

/**
 * SLA rules (SLA hours per priority live in utils/domain.ts):
 * - due at = created date + SLA hours
 * - Overdue:   open and past the due time
 * - At Risk:   open and less than 20% of the SLA window left
 * - On Track:  open with 20% or more left
 * - Completed: Resolved or Closed — these are never Overdue, whenever they were finished.
 */
export type SlaState = 'On Track' | 'At Risk' | 'Overdue' | 'Completed';

/** Query-string values for GET /tickets?sla=… */
export const SLA_FILTERS = ['on_track', 'at_risk', 'overdue', 'completed'] as const;
export type SlaFilter = (typeof SLA_FILTERS)[number];

export const AT_RISK_FRACTION = 0.2;

const CLOSED_STATUSES: TicketStatus[] = ['Resolved', 'Closed'];

export function computeSla(
  ticket: { status: TicketStatus; createdDate: string | Date; slaHours: number },
  now: Date = new Date(),
): { dueAt: string; state: SlaState } {
  const created = new Date(ticket.createdDate).getTime();
  const windowMs = ticket.slaHours * 3600_000;
  const due = created + windowMs;
  const dueAt = new Date(due).toISOString();
  if (CLOSED_STATUSES.includes(ticket.status)) return { dueAt, state: 'Completed' };
  const left = due - now.getTime();
  if (left < 0) return { dueAt, state: 'Overdue' };
  if (left < windowMs * AT_RISK_FRACTION) return { dueAt, state: 'At Risk' };
  return { dueAt, state: 'On Track' };
}

// SQL equivalents, for filtering and counting in the database. They expect the tickets table aliased as `t`.
const DUE = `(t.created_date + t.sla_hours * interval '1 hour')`;
const OPEN = `t.status NOT IN ('Resolved', 'Closed')`;

export const SLA_SQL: Record<SlaFilter, string> = {
  overdue: `(${OPEN} AND now() > ${DUE})`,
  at_risk: `(${OPEN} AND now() <= ${DUE} AND ${DUE} - now() < t.sla_hours * interval '1 hour' * ${AT_RISK_FRACTION})`,
  on_track: `(${OPEN} AND ${DUE} - now() >= t.sla_hours * interval '1 hour' * ${AT_RISK_FRACTION})`,
  completed: `(t.status IN ('Resolved', 'Closed'))`,
};

export const SLA_DUE_SQL = DUE;
