import cron from 'node-cron';
import { pool } from '../config/db';
import { SLA_DUE_SQL, SLA_SQL } from '../utils/sla';
import { isChannelConfigured, notify, type Recipient } from '../notifications/notificationService';
import { slaAlertEmail } from '../notifications/templates';
import { notifySlaInApp } from '../notifications/inAppNotifications';

const SCHEDULE = '*/10 * * * *'; // every 10 minutes
let running = false;

interface AlertCandidate {
  id: string;
  level: 'AT_RISK' | 'OVERDUE';
  due_at: Date;
  status: string;
  priority: string;
  category: string;
  customer_name: string;
  engineer_id: string | null;
  engineer_name: string | null;
}

async function recipientsFor(t: AlertCandidate): Promise<Recipient[]> {
  const out: Recipient[] = [];
  if (t.engineer_id) {
    // Engineers have no email column; their login (users.engineer_id) carries it.
    const eng = await pool.query(`SELECT name, email FROM users WHERE engineer_id = $1 AND is_active LIMIT 1`, [t.engineer_id]);
    out.push(
      eng.rows[0]
        ? { address: eng.rows[0].email, label: eng.rows[0].name }
        : { address: null, label: `engineer ${t.engineer_id} (no active login with an email)` },
    );
  }
  const managers = await pool.query(`SELECT name, email FROM users WHERE role = 'MANAGER' AND is_active ORDER BY name`);
  for (const m of managers.rows) out.push({ address: m.email, label: m.name });
  return out;
}

/**
 * Finds open tickets that are At Risk or Overdue and alerts the assigned engineer and the
 * managers — once per ticket, level and deadline. The sla_alerts row is claimed *before*
 * sending, so two overlapping runs or two server instances can never both send.
 */
export async function runSlaCheck(): Promise<{ checked: number; alerted: number }> {
  if (!isChannelConfigured('email')) {
    // Don't claim alerts while email is off, so they still go out once SMTP is configured.
    return { checked: 0, alerted: 0 };
  }

  const { rows } = await pool.query<AlertCandidate>(
    `SELECT t.id, ${SLA_DUE_SQL} AS due_at, t.status, t.priority, t.category,
            c.name AS customer_name, t.assigned_engineer_id AS engineer_id, e.name AS engineer_name,
            CASE WHEN ${SLA_SQL.overdue} THEN 'OVERDUE' ELSE 'AT_RISK' END AS level
     FROM tickets t
     JOIN customers c ON c.id = t.customer_id
     LEFT JOIN engineers e ON e.id = t.assigned_engineer_id
     WHERE ${SLA_SQL.overdue} OR ${SLA_SQL.at_risk}`,
  );

  let alerted = 0;
  for (const t of rows) {
    const claim = await pool.query(
      `INSERT INTO sla_alerts (ticket_id, level, due_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING ticket_id`,
      [t.id, t.level, t.due_at],
    );
    if (!claim.rowCount) continue; // already alerted for this level and deadline
    alerted++;

    const details = {
      ticketId: t.id,
      level: t.level,
      status: t.status,
      priority: t.priority,
      category: t.category,
      customerName: t.customer_name,
      engineerName: t.engineer_name,
      dueAt: new Date(t.due_at),
    };
    await notify({
      ticketId: t.id,
      type: t.level === 'OVERDUE' ? 'SLA_OVERDUE' : 'SLA_AT_RISK',
      recipients: await recipientsFor(t),
      render: (r) => slaAlertEmail(details, r.label),
    });
    await notifySlaInApp({ id: t.id, level: t.level, engineerId: t.engineer_id, customerName: t.customer_name, priority: t.priority }).catch((err) => {
      // eslint-disable-next-line no-console
      console.error(`[sla-monitor] in-app alert for ${t.id} failed:`, (err as Error).message);
    });
  }
  return { checked: rows.length, alerted };
}

async function tick() {
  if (running) return; // a slow run is still going; skip this one rather than overlap
  running = true;
  try {
    const { checked, alerted } = await runSlaCheck();
    if (alerted) {
      // eslint-disable-next-line no-console
      console.log(`[sla-monitor] ${checked} ticket(s) at risk/overdue, ${alerted} new alert(s) sent`);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[sla-monitor] check failed:', (err as Error).message);
  } finally {
    running = false;
  }
}

/** Starts the 10-minute schedule (and one check shortly after boot). Disable with SLA_MONITOR_ENABLED=false. */
export function startSlaMonitor(): void {
  if (process.env.SLA_MONITOR_ENABLED === 'false') {
    // eslint-disable-next-line no-console
    console.log('[sla-monitor] disabled by SLA_MONITOR_ENABLED=false');
    return;
  }
  cron.schedule(SCHEDULE, tick);
  setTimeout(tick, 15_000);
  // eslint-disable-next-line no-console
  console.log('[sla-monitor] scheduled every 10 minutes');
}
