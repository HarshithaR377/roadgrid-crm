import { pool } from '../config/db';
import { notify, type NotificationType, type Recipient } from './notificationService';
import { ticketEmail, type TicketEvent, type TicketEmailDetails } from './templates';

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
  customer_name: string | null;
  customer_email: string | null;
  engineer_id: string | null;
  engineer_name: string | null;
}

async function loadTicket(ticketId: string): Promise<TicketRow | null> {
  const { rows } = await pool.query(
    `SELECT t.id, t.status, t.priority, t.category,
            c.name AS customer_name, NULLIF(TRIM(c.email), '') AS customer_email,
            t.assigned_engineer_id AS engineer_id, e.name AS engineer_name
     FROM tickets t
     LEFT JOIN customers c ON c.id = t.customer_id
     LEFT JOIN engineers e ON e.id = t.assigned_engineer_id
     WHERE t.id = $1`,
    [ticketId],
  );
  return rows[0] ?? null;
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

  // Customer: on every event.
  await notify({
    ticketId: t.id,
    type: TYPE[event],
    recipients: [{ address: t.customer_email, label: t.customer_email ? customerName : `${customerName} (no email on file)` }],
    render: () => ticketEmail(event, 'customer', details, customerName),
  });

  // Assigned engineer: on assignment only.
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
