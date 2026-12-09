import { pool } from '../config/db';
import { notify, type DeliveryResult, type NotificationType, type Recipient } from './notificationService';
import { customerUpdateEmail, ticketEmail, type TicketEvent, type TicketEmailDetails } from './templates';
import { buildTicketPdf } from './ticketPdf';
import type { OutgoingMessage } from './channel';

/**
 * Events that email the customer automatically: a ticket being created, an engineer being
 * assigned, and the ticket being resolved. Any other update (e.g. while In Progress) goes to the
 * customer only when an agent sends one from the Communication tab (sendCustomerUpdateEmail below).
 *
 * Customers have no CRM login, so their emails carry no link: the ticket details travel as an
 * attached PDF. The assigned engineer's email keeps its link into the CRM.
 */
const CUSTOMER_AUTO_EVENTS: TicketEvent[] = ['created', 'assigned', 'resolved'];

const TYPE: Record<TicketEvent, NotificationType> = {
  created: 'TICKET_CREATED',
  assigned: 'TICKET_ASSIGNED',
  resolved: 'TICKET_RESOLVED',
};

interface TicketRow {
  id: string;
  status: string;
  priority: string;
  category: string;
  sub_category: string | null;
  description: string;
  created_date: Date;
  action_taken: string | null;
  customer_name: string | null;
  customer_email: string | null;
  charger_id: string | null;
  charger_model: string | null;
  charger_location: string | null;
  engineer_id: string | null;
  engineer_name: string | null;
}

async function loadTicket(ticketId: string): Promise<TicketRow | null> {
  const { rows } = await pool.query(
    `SELECT t.id, t.status, t.priority, t.category, t.sub_category, t.description, t.created_date, t.action_taken,
            c.name AS customer_name, NULLIF(TRIM(c.email), '') AS customer_email,
            t.charger_id, ch.model AS charger_model, ch.location AS charger_location,
            t.assigned_engineer_id AS engineer_id, e.name AS engineer_name
     FROM tickets t
     LEFT JOIN customers c ON c.id = t.customer_id
     LEFT JOIN chargers ch ON ch.id = t.charger_id
     LEFT JOIN engineers e ON e.id = t.assigned_engineer_id
     WHERE t.id = $1`,
    [ticketId],
  );
  return rows[0] ?? null;
}

function customerRecipient(t: TicketRow): Recipient {
  const name = t.customer_name ?? 'Customer';
  return { address: t.customer_email, label: t.customer_email ? name : `${name} (no email on file)` };
}

/**
 * The ticket summary PDF for the customer. `status` is the status the email reports;
 * `latestMessage` is a manual update going out with this email (not yet in the history).
 */
async function customerPdf(t: TicketRow, status: string, latestMessage?: string): Promise<NonNullable<OutgoingMessage['attachments']>> {
  const { rows } = await pool.query(
    `SELECT message, created_at FROM ticket_communications WHERE ticket_id = $1 AND channel = 'Email' ORDER BY created_at, id`,
    [t.id],
  );
  const content = await buildTicketPdf({
    ticketId: t.id,
    status,
    category: t.category,
    subCategory: t.sub_category,
    description: t.description,
    createdDate: new Date(t.created_date),
    customerName: t.customer_name ?? 'Customer',
    chargerId: t.charger_id,
    chargerModel: t.charger_model,
    chargerLocation: t.charger_location,
    engineerName: t.engineer_name,
    actionTaken: t.action_taken,
    updates: rows.map((r) => ({ time: new Date(r.created_at), message: r.message })),
    latestMessage,
  });
  return [{ filename: `RoadGrid-${t.id}.pdf`, content, contentType: 'application/pdf' }];
}

/**
 * Emails a written update to the ticket's customer right away and reports whether it went out
 * (the attempt is also recorded in notification_log). Used by the Communication tab.
 */
export async function sendCustomerUpdateEmail(ticketId: string, message: string): Promise<DeliveryResult> {
  const t = await loadTicket(ticketId);
  if (!t) return { status: 'SKIPPED', error: 'Ticket not found' };
  const details: TicketEmailDetails = {
    ticketId: t.id,
    status: t.status,
    priority: t.priority,
    category: t.category,
    engineerName: t.engineer_name,
  };
  const customerName = t.customer_name ?? 'Customer';
  // Only build the PDF when there is someone to send it to.
  const attachments = t.customer_email ? await customerPdf(t, t.status, message) : undefined;
  const [result] = await notify({
    ticketId: t.id,
    type: 'TICKET_UPDATE',
    recipients: [customerRecipient(t)],
    render: () => ({ ...customerUpdateEmail(details, customerName, message), attachments }),
  });
  return result;
}

/** Engineers have no email column; their active login (users.engineer_id) carries it. */
async function engineerRecipient(engineerId: string, fallbackName: string | null): Promise<Recipient> {
  const { rows } = await pool.query(
    `SELECT name, email FROM users WHERE engineer_id = $1 AND is_active LIMIT 1`,
    [engineerId],
  );
  return rows[0]
    ? { address: rows[0].email, label: rows[0].name }
    : { address: null, label: `${fallbackName ?? `engineer ${engineerId}`} (no active login with an email)` };
}

async function send(event: TicketEvent, ticketId: string, statusAtEvent: string): Promise<void> {
  const t = await loadTicket(ticketId);
  if (!t) return; // ticket deleted in the meantime — nothing to tell anyone
  const details: TicketEmailDetails = {
    ticketId: t.id,
    // The status the event produced, not whatever it is by the time the email is built
    // (a quick follow-up action would otherwise show e.g. "Resolved" in the "assigned" email).
    status: statusAtEvent,
    priority: t.priority,
    category: t.category,
    engineerName: t.engineer_name,
  };
  const customerName = t.customer_name ?? 'Customer';

  // Customer: automatically on creation, assignment and resolution, with the ticket PDF attached.
  if (CUSTOMER_AUTO_EVENTS.includes(event)) {
    const attachments = t.customer_email ? await customerPdf(t, statusAtEvent) : undefined;
    await notify({
      ticketId: t.id,
      type: TYPE[event],
      recipients: [customerRecipient(t)],
      render: () => ({ ...ticketEmail(event, 'customer', details, customerName), attachments }),
    });
  }

  // Assigned engineer: on assignment only (keeps the link into the CRM).
  if (event === 'assigned' && t.engineer_id) {
    const eng = await engineerRecipient(t.engineer_id, t.engineer_name);
    await notify({
      ticketId: t.id,
      type: TYPE[event],
      recipients: [eng],
      render: (r) => ticketEmail(event, 'engineer', details, t.engineer_name ?? r.label),
    });
  }
}

/**
 * Sends the emails for a ticket event in the background, after the HTTP response has gone.
 * Never throws and never delays the request: every attempt (sent, failed or skipped) is written
 * to notification_log by notify(), and anything unexpected here is only logged to the console.
 * Call it after the database transaction has committed, so the email shows the saved state.
 */
export function queueTicketNotification(event: TicketEvent, ticketId: string, statusAtEvent: string): void {
  setImmediate(() => {
    send(event, ticketId, statusAtEvent).catch((err) => {
      // eslint-disable-next-line no-console
      console.error(`[notifications] ${event} email for ${ticketId} failed:`, (err as Error).message);
    });
  });
}
