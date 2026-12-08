import { pool } from '../config/db';
import type { NotificationChannel, OutgoingMessage } from './channel';
import { emailChannel } from './emailChannel';

export type NotificationType =
  | 'SLA_AT_RISK'
  | 'SLA_OVERDUE'
  | 'TICKET_CREATED'
  | 'TICKET_ASSIGNED'
  | 'TICKET_RESOLVED'
  | 'TICKET_UPDATE'
  | 'PASSWORD_RESET';

export type DeliveryStatus = 'SENT' | 'FAILED' | 'SKIPPED';

export interface DeliveryResult {
  status: DeliveryStatus;
  /** Why it failed or was skipped. */
  error?: string;
}

export interface Recipient {
  /** Email address, or a description such as "engineer (no email on file)" when there is none. */
  address: string | null;
  label: string;
}

const channels: Record<string, NotificationChannel> = { email: emailChannel };

async function log(ticketId: string | null, channel: string, recipient: string, type: NotificationType, status: 'SENT' | 'FAILED' | 'SKIPPED', error?: string) {
  try {
    await pool.query(
      `INSERT INTO notification_log (ticket_id, channel, recipient, type, status, error) VALUES ($1,$2,$3,$4,$5,$6)`,
      [ticketId, channel, recipient, type, status, error ? error.slice(0, 500) : null],
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[notifications] could not write notification_log:', (err as Error).message);
  }
}

/**
 * Sends one message per recipient and records every attempt in notification_log.
 * Never throws: a mail problem must not break the request or job that triggered it.
 * Returns one result per recipient, in order, for callers that need to report delivery.
 */
export async function notify(params: {
  ticketId: string | null;
  type: NotificationType;
  recipients: Recipient[];
  render: (recipient: Recipient) => Omit<OutgoingMessage, 'to'>;
  channel?: 'email';
}): Promise<DeliveryResult[]> {
  const channel = channels[params.channel ?? 'email'];
  const results: DeliveryResult[] = [];
  for (const r of params.recipients) {
    if (!r.address) {
      const error = 'No email address on file';
      await log(params.ticketId, channel.name, r.label, params.type, 'SKIPPED', error);
      results.push({ status: 'SKIPPED', error });
      continue;
    }
    if (!channel.isConfigured()) {
      const error = 'SMTP is not configured';
      await log(params.ticketId, channel.name, r.address, params.type, 'SKIPPED', error);
      results.push({ status: 'SKIPPED', error });
      continue;
    }
    try {
      await channel.send({ to: r.address, ...params.render(r) });
      await log(params.ticketId, channel.name, r.address, params.type, 'SENT');
      results.push({ status: 'SENT' });
    } catch (err) {
      const error = (err as Error).message;
      await log(params.ticketId, channel.name, r.address, params.type, 'FAILED', error);
      results.push({ status: 'FAILED', error });
    }
  }
  return results;
}

export function isChannelConfigured(name: 'email' = 'email'): boolean {
  return channels[name].isConfigured();
}

export interface NotificationLogEntry {
  id: string;
  channel: string;
  recipient: string;
  type: NotificationType;
  status: DeliveryStatus;
  error: string | null;
  createdAt: string;
}

/** Most recent notification attempts for one ticket, newest first. */
export async function getTicketNotificationLog(ticketId: string, limit = 50): Promise<NotificationLogEntry[]> {
  const { rows } = await pool.query(
    `SELECT id::text AS id, channel, recipient, type, status, error, created_at
     FROM notification_log WHERE ticket_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
    [ticketId, limit],
  );
  return rows.map((r) => ({
    id: r.id,
    channel: r.channel,
    recipient: r.recipient,
    type: r.type,
    status: r.status,
    error: r.error,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}
