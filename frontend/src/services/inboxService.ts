import { get, post } from './apiClient';

/** Kinds of bell notification, as created by the backend (notifications/inAppNotifications.ts). */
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

export interface InAppNotification {
  id: string;
  ticketId: string | null;
  kind: InAppKind;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
}

/** The signed-in user's latest notifications and how many are unread. */
export function listMyNotifications(limit = 30): Promise<{ items: InAppNotification[]; unreadCount: number }> {
  return get(`/notifications?limit=${limit}`);
}

export function getUnreadCount(): Promise<{ unreadCount: number }> {
  return get('/notifications/unread-count');
}

export function markNotificationRead(id: string): Promise<{ unreadCount: number }> {
  return post(`/notifications/${encodeURIComponent(id)}/read`);
}

export function markAllNotificationsRead(): Promise<{ unreadCount: number }> {
  return post('/notifications/read-all');
}
