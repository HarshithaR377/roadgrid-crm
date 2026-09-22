import type { Charger } from '@/types/charger';
import type { CustomerSeed } from './customers.seed';
import type { Engineer } from '@/types/engineer';
import type {
  ComplaintCategory,
  Priority,
  TicketSource,
  TicketStatus,
} from '@/types/common';
import type { Ticket, TimelineEvent, TroubleshootingStep } from '@/types/ticket';
import { SLA_HOURS, TROUBLESHOOTING_STEPS, ESCALATION_REASONS, complaintCopy } from './constants';
import { ESCALATION_LEVELS } from '@/types/common';
import { addMinutes, daysAgo, iso } from '@/utils/date';

let ticketSeq = 100;
function nextTicketId(): string {
  ticketSeq += 1;
  return `RG-TKT-2026-${String(ticketSeq).padStart(5, '0')}`;
}

function pick<T>(arr: T[], i: number): T {
  return arr[i % arr.length];
}

function buildTimeline(ticket: Pick<Ticket, 'id' | 'source' | 'status' | 'createdDate' | 'escalation' | 'rootCause' | 'actionTaken'>, engineer: Engineer | null): TimelineEvent[] {
  const t: TimelineEvent[] = [];
  const created = new Date(ticket.createdDate);
  t.push({ time: iso(created), actor: 'System', text: `Customer complaint received via ${ticket.source}.` });
  t.push({ time: iso(addMinutes(created, 2)), actor: 'System', text: `Ticket ${ticket.id} automatically created.` });

  const order: TicketStatus[] = ['New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Escalated', 'Resolved', 'Closed'];
  const finalIdx = order.indexOf(ticket.status);

  if (finalIdx >= order.indexOf('Assigned') && engineer) {
    t.push({ time: iso(addMinutes(created, 15)), actor: 'CS Agent', text: `Ticket assigned to Engineer – ${engineer.name}.` });
  }
  if (finalIdx >= order.indexOf('In Progress')) {
    t.push({ time: iso(addMinutes(created, 40)), actor: engineer ? engineer.name : 'Engineer', text: 'Engineer started troubleshooting.' });
    t.push({ time: iso(addMinutes(created, 90)), actor: engineer ? engineer.name : 'Engineer', text: 'Engineer requested charger logs from backend.' });
  }
  if (ticket.status === 'Waiting for Customer') {
    t.push({ time: iso(addMinutes(created, 120)), actor: engineer ? engineer.name : 'Engineer', text: 'Waiting on customer to share additional photos/videos.' });
  }
  if ((ticket.status === 'Escalated' || finalIdx > order.indexOf('Escalated')) && ticket.escalation) {
    t.push({ time: iso(addMinutes(created, 150)), actor: engineer ? engineer.name : 'Engineer', text: `Ticket escalated to ${ticket.escalation.level} — ${ticket.escalation.reason}.` });
  }
  if (ticket.status === 'Resolved' || ticket.status === 'Closed') {
    t.push({ time: iso(addMinutes(created, 180)), actor: engineer ? engineer.name : 'Engineer', text: `Issue identified: ${ticket.rootCause || 'root cause diagnosed'}.` });
    t.push({ time: iso(addMinutes(created, 220)), actor: engineer ? engineer.name : 'Engineer', text: `Repair completed. ${ticket.actionTaken || 'Fault rectified on site.'}` });
    t.push({ time: iso(addMinutes(created, 230)), actor: engineer ? engineer.name : 'Engineer', text: 'Ticket marked Resolved.' });
    t.push({ time: iso(addMinutes(created, 231)), actor: 'System', text: 'Customer notified: resolution update sent via WhatsApp.' });
  }
  if (ticket.status === 'Closed') {
    t.push({ time: iso(addMinutes(created, 260)), actor: 'CS Agent', text: 'Customer confirmed resolution. Ticket closed.' });
  }
  return t;
}

/** [customerIdx, chargerIdx-in-customer, category, priority, status, engineerIdx-or-null, daysAgoCreated, source] */
type TicketSeedRow = [number, number, ComplaintCategory, Priority, TicketStatus, number | null, number, TicketSource];

const TICKET_SEED: TicketSeedRow[] = [
  [0, 0, 'Charging Failure', 'High', 'In Progress', 0, 0, 'Mobile App'],
  [1, 0, 'Charger Not Working', 'Critical', 'Escalated', 4, 1, 'Phone Call'],
  [2, 0, 'App Not Working', 'Medium', 'Resolved', 1, 3, 'WhatsApp'],
  [3, 1, 'Connectivity Issue', 'Low', 'New', null, 0, 'Website'],
  [4, 0, 'RFID Issue', 'Medium', 'Assigned', 3, 2, 'Phone Call'],
  [5, 0, 'Display Issue', 'High', 'In Progress', 4, 1, 'Email'],
  [6, 0, 'Payment Issue', 'Medium', 'Waiting for Customer', 0, 5, 'Mobile App'],
  [7, 0, 'Charger Not Working', 'Critical', 'In Progress', 2, 0, 'Phone Call'],
  [8, 0, 'Overheating', 'High', 'Resolved', 6, 7, 'WhatsApp'],
  [9, 0, 'Installation Issue', 'Medium', 'Closed', 5, 12, 'Engineer'],
  [10, 0, 'Charging Failure', 'High', 'Resolved', 2, 9, 'Website'],
  [11, 0, 'Physical Damage', 'Critical', 'Escalated', 4, 2, 'Phone Call'],
  [0, 1, 'App Not Working', 'Low', 'Closed', 1, 20, 'Customer Portal'],
  [1, 1, 'Charger Not Working', 'High', 'Resolved', 0, 15, 'Phone Call'],
  [3, 0, 'RFID Issue', 'Low', 'New', null, 0, 'Mobile App'],
  [5, 1, 'Connectivity Issue', 'Medium', 'Assigned', 6, 1, 'Website'],
  [6, 0, 'Other', 'Low', 'Resolved', 3, 6, 'Email'],
  [9, 1, 'Display Issue', 'Medium', 'In Progress', 1, 2, 'WhatsApp'],
  [2, 0, 'Payment Issue', 'High', 'Waiting for Customer', 4, 4, 'Mobile App'],
  [8, 0, 'Charger Not Working', 'Critical', 'New', null, 0, 'Phone Call'],
  [10, 0, 'Overheating', 'Medium', 'Resolved', 2, 11, 'Website'],
  [4, 0, 'Charging Failure', 'High', 'Closed', 3, 18, 'Phone Call'],
  [7, 0, 'Installation Issue', 'Low', 'Assigned', 5, 3, 'Engineer'],
  [11, 0, 'App Not Working', 'Medium', 'In Progress', 6, 1, 'Customer Portal'],
];

export function buildTickets(customers: CustomerSeed[], chargers: Charger[], engineers: Engineer[]): Ticket[] {
  return TICKET_SEED.map((row, i) => {
    const [custI, chgI, category, priority, status, engI, dAgo, source] = row;
    const customer = customers[custI % customers.length];
    const customerChargers = chargers.filter((c) => c.customerId === customer.id);
    const charger = customerChargers[chgI % customerChargers.length];
    const engineer = engI === null ? null : engineers[engI % engineers.length];
    const createdDate = daysAgo(dAgo, 9 + (i % 6), (i * 7) % 60);
    const id = nextTicketId();

    const steps = TROUBLESHOOTING_STEPS[category] ?? TROUBLESHOOTING_STEPS.Other;
    const isDone = status === 'Resolved' || status === 'Closed';
    const troubleshooting: TroubleshootingStep[] = steps.map((s, si) => ({
      step: s,
      result: isDone ? 'Passed' : status === 'In Progress' && si < 2 ? 'Passed' : 'Pending',
    }));

    const ticket: Ticket = {
      id,
      customerId: customer.id,
      chargerId: charger.id,
      category,
      subCategory: pick(['General', 'Hardware', 'Software', 'Network'], i),
      description: complaintCopy.descriptionFor(category, customer.name, charger.id),
      priority,
      source,
      status,
      assignedEngineerId: engineer ? engineer.id : null,
      createdDate: iso(createdDate),
      slaHours: SLA_HOURS[priority],
      attachments: i % 3 === 0 ? [{ name: `charger_photo_${i + 1}.jpg`, type: 'image' }] : [],
      troubleshooting,
      comments: [],
      communications: [],
      escalation: null,
      diagnosis: isDone ? complaintCopy.diagnosisFor(category) : '',
      rootCause: isDone ? complaintCopy.diagnosisFor(category) : '',
      actionTaken: isDone ? complaintCopy.actionTakenFor(category) : '',
      timeline: [],
    };

    if (status === 'Escalated') {
      ticket.escalation = {
        level: pick(ESCALATION_LEVELS, i + 1),
        reason: pick(ESCALATION_REASONS, i),
        comments: 'Please prioritise — customer is a key fleet account.',
        raisedAt: iso(addMinutes(createdDate, 150)),
      };
    }

    ticket.timeline = buildTimeline(ticket, engineer);

    if (status === 'Resolved' || status === 'Closed') {
      ticket.communications.push({
        channel: 'WhatsApp',
        time: iso(addMinutes(createdDate, 231)),
        message: `Your RoadGrid support ticket ${id} has been resolved. Status: Resolved.`,
      });
    } else if (engineer) {
      ticket.communications.push({
        channel: 'SMS',
        time: iso(addMinutes(createdDate, 15)),
        message: `Your RoadGrid support ticket ${id} has been assigned to our service engineer. Current status: ${status}.`,
      });
    }

    return ticket;
  });
}

export function getTicketSequence(): number {
  return ticketSeq;
}

export function setTicketSequence(n: number): void {
  ticketSeq = n;
}

export { buildTimeline as buildTicketTimeline };
