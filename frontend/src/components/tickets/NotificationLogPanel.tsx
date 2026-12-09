import React, { useCallback, useEffect, useState } from 'react';
import type { Ticket } from '@/types/ticket';
import type { BadgeTone } from '@/types/common';
import type { NotificationLogEntry, NotificationStatus, NotificationType } from '@/types/notification';
import { Badge } from '@/components/common/Badge';
import { Icon } from '@/components/common/Icon';
import { getTicketNotifications } from '@/services/ticketService';
import { fmtDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/permissions';

const TYPE_LABEL: Record<NotificationType, string> = {
  TICKET_CREATED: 'Ticket created',
  TICKET_ASSIGNED: 'Ticket assigned',
  TICKET_RESOLVED: 'Ticket resolved',
  TICKET_UPDATE: 'Customer update',
  SLA_AT_RISK: 'SLA at risk',
  SLA_OVERDUE: 'SLA overdue',
};

const STATUS_TONE: Record<NotificationStatus, BadgeTone> = { SENT: 'green', FAILED: 'red', SKIPPED: 'grey' };
const STATUS_LABEL: Record<NotificationStatus, string> = { SENT: 'Sent', FAILED: 'Failed', SKIPPED: 'Skipped' };

/** Emails go out in the background after an action, so the log is re-read shortly afterwards. */
const REFRESH_DELAY_MS = 1500;

export function NotificationLogPanel({ ticket }: { ticket: Ticket }) {
  const [rows, setRows] = useState<NotificationLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await getTicketNotifications(ticket.id));
      setError(null);
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong'));
    } finally {
      setLoading(false);
    }
  }, [ticket.id]);

  // Reload when the ticket changes (a new action may have queued an email), once now and once
  // after the background send has had time to finish.
  useEffect(() => {
    void load();
    const t = window.setTimeout(() => void load(), REFRESH_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [load, ticket]);

  return (
    <div className="card card-pad">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div className="panel-title" style={{ marginBottom: 0 }}>
          Email Notifications
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => void load()} disabled={loading}>
          <Icon name="clock" size={13} /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      <div className="cell-sub" style={{ marginBottom: 10 }}>
        Every email for this ticket: automatic customer emails when it is created, assigned and resolved, the engineer's assignment email, updates sent from the Communication tab, and SLA alerts.
      </div>

      {error && <div className="empty-state" style={{ padding: 16, color: 'var(--red)' }}>Could not load notifications: {error}</div>}
      {!error && rows === null && <div className="empty-state" style={{ padding: 16 }}>Loading…</div>}
      {!error && rows?.length === 0 && <div className="empty-state" style={{ padding: 20 }}>No email notifications for this ticket yet.</div>}

      {!error &&
        rows?.map((n) => (
          <div className="comm-item" key={n.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Badge tone={STATUS_TONE[n.status]} dot>
                {STATUS_LABEL[n.status]}
              </Badge>
              <span style={{ fontWeight: 600, fontSize: 13 }}>{TYPE_LABEL[n.type] ?? n.type}</span>
              <span className="ch" style={{ marginLeft: 'auto' }}>
                {fmtDateTime(n.createdAt)}
              </span>
            </div>
            <div className="cell-sub" style={{ marginTop: 4, wordBreak: 'break-all' }}>
              To: {n.recipient}
            </div>
            {n.error && (
              <div className="cell-sub" style={{ marginTop: 2, color: n.status === 'FAILED' ? 'var(--red)' : undefined }}>
                {n.error}
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
