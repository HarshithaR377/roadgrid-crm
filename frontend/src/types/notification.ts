export type NotificationType =
  | 'SLA_AT_RISK'
  | 'SLA_OVERDUE'
  | 'TICKET_CREATED'
  | 'TICKET_ASSIGNED'
  | 'TICKET_RESOLVED'
  | 'TICKET_UPDATE';

export type NotificationStatus = 'SENT' | 'FAILED' | 'SKIPPED';

/** One row of the backend's notification_log, as returned by GET /tickets/:id/notifications. */
export interface NotificationLogEntry {
  id: string;
  channel: string;
  recipient: string;
  type: NotificationType;
  status: NotificationStatus;
  error: string | null;
  createdAt: string;
}
