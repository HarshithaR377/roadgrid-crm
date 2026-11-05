import { pool } from '../config/db';
import type { NotificationChannel, OutgoingMessage } from './channel';
import { emailChannel } from './emailChannel';

export type NotificationType = 'SLA_AT_RISK' | 'SLA_OVERDUE';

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
 */
export async function notify(params: {
  ticketId: string | null;
  type: NotificationType;
  recipients: Recipient[];
  render: (recipient: Recipient) => Omit<OutgoingMessage, 'to'>;
  channel?: 'email';
}): Promise<void> {
  const channel = channels[params.channel ?? 'email'];
  for (const r of params.recipients) {
    if (!r.address) {
      await log(params.ticketId, channel.name, r.label, params.type, 'SKIPPED', 'No email address on file');
      continue;
    }
    if (!channel.isConfigured()) {
      await log(params.ticketId, channel.name, r.address, params.type, 'SKIPPED', 'SMTP is not configured');
      continue;
    }
    try {
      await channel.send({ to: r.address, ...params.render(r) });
      await log(params.ticketId, channel.name, r.address, params.type, 'SENT');
    } catch (err) {
      await log(params.ticketId, channel.name, r.address, params.type, 'FAILED', (err as Error).message);
    }
  }
}

export function isChannelConfigured(name: 'email' = 'email'): boolean {
  return channels[name].isConfigured();
}
