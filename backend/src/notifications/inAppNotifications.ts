import { pool } from '../config/db';

/**
 * In-app notifications: the bell in the top bar. Each ticket event creates a short note for the
 * people it concerns (never for the person who did it). Written in the background after the
 * request: a failure here is logged and never breaks the action that triggered it.
 */

export type InAppKind =
  | 'TICKET_CREATED'
  | 'TICKET_ASSIGNED'
  | 'TICKET_REASSIGNED'
  | 'TICKET_STATUS'
  | 'TICKET_RESOLVED'
  | 'TICKET_PRIORITY'
  | 'TICKET_ESCALATED'
  | 'TICKET_COMMENT'
  | 'TICKET_ATTACHMENT'
  | 'SLA_AT_RISK'
  | 'SLA_OVERDUE'
  | 'PASSWORD_RESET_REQUEST';

export interface Actor {
  id?: string;
  name?: string;
}

export type TicketActivity =
  | { type: 'created'; ticketId: string }
  | { type: 'assigned'; ticketId: string; previousEngineerId: string | null }
  | { type: 'status'; ticketId: string; status: string }
  | { type: 'resolved'; ticketId: string }
  | { type: 'priority'; ticketId: string; priority: string }
  | { type: 'escalated'; ticketId: string; level: string; reason: string }
  | { type: 'comment'; ticketId: string; text: string }
  | { type: 'attachment'; ticketId: string; fileName: string };

interface TicketInfo {
  id: string;
  category: string;
  priority: string;
  customer_name: string | null;
  engineer_id: string | null;
  engineer_name: string | null;
}

async function ticketInfo(ticketId: string): Promise<TicketInfo | null> {
  const { rows } = await pool.query(
    `SELECT t.id, t.category, t.priority, c.name AS customer_name,
            t.assigned_engineer_id AS engineer_id, e.name AS engineer_name
     FROM tickets t
     LEFT JOIN customers c ON c.id = t.customer_id
     LEFT JOIN engineers e ON e.id = t.assigned_engineer_id
     WHERE t.id = $1`,
    [ticketId],
  );
  return rows[0] ?? null;
}

/** The login(s) of an engineer (users.engineer_id). */
async function engineerUsers(engineerId: string | null): Promise<string[]> {
  if (!engineerId) return [];
  const { rows } = await pool.query(`SELECT id FROM users WHERE engineer_id = $1 AND is_active`, [engineerId]);
  return rows.map((r) => r.id);
}

async function usersWithRoles(roles: string[]): Promise<string[]> {
  const { rows } = await pool.query(`SELECT id FROM users WHERE role::text = ANY($1) AND is_active`, [roles]);
  return rows.map((r) => r.id);
}

/** Whoever assigned the current engineer: they follow the ticket on the desk side. */
async function lastAssigner(ticketId: string): Promise<string[]> {
  const { rows } = await pool.query(
    `SELECT assigned_by FROM ticket_assignments WHERE ticket_id = $1 AND assigned_by IS NOT NULL
     ORDER BY assigned_at DESC, id DESC LIMIT 1`,
    [ticketId],
  );
  return rows.map((r) => r.assigned_by);
}

/** The people following a ticket: its engineer and the person who assigned them. */
async function watchers(t: TicketInfo): Promise<string[]> {
  return [...(await engineerUsers(t.engineer_id)), ...(await lastAssigner(t.id))];
}

async function insert(
  userIds: string[],
  n: { ticketId: string | null; kind: InAppKind; title: string; body: string },
  excludeUserId?: string,
): Promise<void> {
  const ids = [...new Set(userIds)].filter((id) => id && id !== excludeUserId);
  if (!ids.length) return;
  await pool.query(
    `INSERT INTO user_notifications (user_id, ticket_id, kind, title, body)
     SELECT u.id, $2, $3, $4, $5 FROM users u WHERE u.id = ANY($1::uuid[]) AND u.is_active`,
    [ids, n.ticketId, n.kind, n.title.slice(0, 200), n.body.slice(0, 500)],
  );
}

function clip(text: string, max = 140): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

async function record(a: TicketActivity, actor: Actor): Promise<void> {
  const t = await ticketInfo(a.ticketId);
  if (!t) return;
  const by = actor.name ?? 'Someone';
  const customer = t.customer_name ?? 'Customer';
  const summary = `${customer} · ${t.category} · ${t.priority} priority`;
  const base = { ticketId: t.id };

  switch (a.type) {
    case 'created':
      await insert(await usersWithRoles(['ADMIN', 'SUPPORT_AGENT', 'MANAGER']), {
        ...base, kind: 'TICKET_CREATED', title: `New complaint ${t.id}`, body: `${summary}. Raised by ${by}.`,
      }, actor.id);
      return;

    case 'assigned':
      await insert(await engineerUsers(t.engineer_id), {
        ...base, kind: 'TICKET_ASSIGNED', title: `Ticket ${t.id} assigned to you`, body: `${summary}. Assigned by ${by}.`,
      }, actor.id);
      if (a.previousEngineerId && a.previousEngineerId !== t.engineer_id) {
        await insert(await engineerUsers(a.previousEngineerId), {
          ...base, kind: 'TICKET_REASSIGNED', title: `Ticket ${t.id} reassigned`,
          body: `${by} reassigned it to ${t.engineer_name ?? 'another engineer'}. You no longer need to work on it.`,
        }, actor.id);
      }
      return;

    case 'status':
      await insert(await watchers(t), {
        ...base, kind: 'TICKET_STATUS', title: `Ticket ${t.id} is now ${a.status}`, body: `${summary}. Changed by ${by}.`,
      }, actor.id);
      return;

    case 'resolved':
      await insert([...(await watchers(t)), ...(await usersWithRoles(['MANAGER']))], {
        ...base, kind: 'TICKET_RESOLVED', title: `Ticket ${t.id} resolved`, body: `${summary}. Resolved by ${by}.`,
      }, actor.id);
      return;

    case 'priority':
      await insert(await engineerUsers(t.engineer_id), {
        ...base, kind: 'TICKET_PRIORITY', title: `Ticket ${t.id} priority is now ${a.priority}`, body: `${customer} · ${t.category}. Changed by ${by}.`,
      }, actor.id);
      return;

    case 'escalated':
      await insert([...(await usersWithRoles(['ADMIN', 'MANAGER'])), ...(await engineerUsers(t.engineer_id))], {
        ...base, kind: 'TICKET_ESCALATED', title: `Ticket ${t.id} escalated`, body: `${a.level}: ${clip(a.reason)} (by ${by})`,
      }, actor.id);
      return;

    case 'comment':
      await insert(await watchers(t), {
        ...base, kind: 'TICKET_COMMENT', title: `New remark on ${t.id}`, body: `${by}: ${clip(a.text)}`,
      }, actor.id);
      return;

    case 'attachment':
      await insert(await watchers(t), {
        ...base, kind: 'TICKET_ATTACHMENT', title: `File added to ${t.id}`, body: `${by} uploaded ${a.fileName}.`,
      }, actor.id);
      return;
  }
}

/** Records the in-app notifications for a ticket event, in the background. Never throws. */
export function notifyTicketActivity(activity: TicketActivity, actor: Actor = {}): void {
  setImmediate(() => {
    record(activity, actor).catch((err) => {
      // eslint-disable-next-line no-console
      console.error(`[in-app] ${activity.type} notification for ${activity.ticketId} failed:`, (err as Error).message);
    });
  });
}

/** SLA alert for the ticket's engineer and the managers (called by the SLA monitor). */
export async function notifySlaInApp(t: { id: string; level: 'AT_RISK' | 'OVERDUE'; engineerId: string | null; customerName: string; priority: string }): Promise<void> {
  const overdue = t.level === 'OVERDUE';
  await insert([...(await engineerUsers(t.engineerId)), ...(await usersWithRoles(['MANAGER']))], {
    ticketId: t.id,
    kind: overdue ? 'SLA_OVERDUE' : 'SLA_AT_RISK',
    title: overdue ? `SLA overdue: ${t.id}` : `SLA at risk: ${t.id}`,
    body: overdue
      ? `${t.customerName} · ${t.priority} priority. The deadline has passed and the ticket is still open.`
      : `${t.customerName} · ${t.priority} priority. Less than 20% of the SLA time is left.`,
  });
}

/** Tells every active admin (except the requester) that a login is waiting for password approval. */
export async function notifyPasswordResetRequest(u: { id: string; name: string; email: string }): Promise<void> {
  await insert(await usersWithRoles(['ADMIN']), {
    ticketId: null,
    kind: 'PASSWORD_RESET_REQUEST',
    title: `Password reset request: ${u.name}`,
    body: `${u.name} (${u.email}) chose a new password on the Forgot password page. Approve or reject it in Settings → User Management.`,
  }, u.id);
}

// ===================== The bell's API (current user only) =====================

export interface InAppNotification {
  id: string;
  ticketId: string | null;
  kind: InAppKind;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
}

export async function listForUser(userId: string, limit = 30): Promise<{ items: InAppNotification[]; unreadCount: number }> {
  const [list, count] = await Promise.all([
    pool.query(
      `SELECT id::text AS id, ticket_id, kind, title, body, created_at, read_at
       FROM user_notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
      [userId, limit],
    ),
    pool.query(`SELECT count(*)::int AS n FROM user_notifications WHERE user_id = $1 AND read_at IS NULL`, [userId]),
  ]);
  return {
    items: list.rows.map((r) => ({
      id: r.id,
      ticketId: r.ticket_id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      createdAt: new Date(r.created_at).toISOString(),
      read: r.read_at !== null,
    })),
    unreadCount: count.rows[0].n,
  };
}

export async function unreadCount(userId: string): Promise<number> {
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM user_notifications WHERE user_id = $1 AND read_at IS NULL`, [userId]);
  return rows[0].n;
}

/** Marks one of the user's notifications read; false if it isn't theirs. */
export async function markRead(userId: string, id: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    `UPDATE user_notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  return !!rowCount;
}

export async function markAllRead(userId: string): Promise<void> {
  await pool.query(`UPDATE user_notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, [userId]);
}
