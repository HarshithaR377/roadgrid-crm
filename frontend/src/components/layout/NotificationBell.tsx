import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '@/components/common/Icon';
import {
  getUnreadCount,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type InAppKind,
  type InAppNotification,
} from '@/services/inboxService';

const POLL_MS = 30_000;

const KIND_ICON: Record<InAppKind, { icon: IconName; tone: 'brand' | 'amber' | 'red' | 'grey' }> = {
  TICKET_CREATED: { icon: 'tickets', tone: 'brand' },
  TICKET_ASSIGNED: { icon: 'engineers', tone: 'brand' },
  TICKET_REASSIGNED: { icon: 'engineers', tone: 'grey' },
  TICKET_STATUS: { icon: 'clock', tone: 'grey' },
  TICKET_RESOLVED: { icon: 'checkCircle', tone: 'brand' },
  TICKET_PRIORITY: { icon: 'flag', tone: 'amber' },
  TICKET_ESCALATED: { icon: 'alert', tone: 'red' },
  TICKET_COMMENT: { icon: 'edit', tone: 'grey' },
  TICKET_ATTACHMENT: { icon: 'paperclip', tone: 'grey' },
  SLA_AT_RISK: { icon: 'clock', tone: 'amber' },
  SLA_OVERDUE: { icon: 'alert', tone: 'red' },
  PASSWORD_RESET_REQUEST: { icon: 'settings', tone: 'amber' },
};

/** "just now", "5 min ago", "3 h ago", "2 d ago", then the date. */
function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** The bell in the top bar: unread count, and a list of the user's recent notifications. */
export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<InAppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      setUnread((await getUnreadCount()).unreadCount);
    } catch {
      /* offline or signed out — keep the last count */
    }
  }, []);

  const loadList = useCallback(async () => {
    try {
      const res = await listMyNotifications();
      setItems(res.items);
      setUnread(res.unreadCount);
      setError(null);
    } catch {
      setError('Could not load notifications');
    }
  }, []);

  // Poll the unread count while the tab is visible, and refresh when it comes back into view.
  useEffect(() => {
    refreshCount();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshCount();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && refreshCount();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshCount]);

  // Reload the list whenever the panel opens, and whenever the count changes while it is open.
  useEffect(() => {
    if (open) loadList();
  }, [open, unread, loadList]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function openItem(n: InAppNotification) {
    setOpen(false);
    if (!n.read) {
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
      markNotificationRead(n.id)
        .then((r) => setUnread(r.unreadCount))
        .catch(() => undefined);
    }
    if (n.ticketId) navigate(`/tickets/${encodeURIComponent(n.ticketId)}`);
    else if (n.kind === 'PASSWORD_RESET_REQUEST') navigate('/settings');
  }

  async function markAll() {
    setItems((list) => list?.map((x) => ({ ...x, read: true })) ?? null);
    setUnread(0);
    await markAllNotificationsRead().catch(() => refreshCount());
  }

  const badge = unread > 99 ? '99+' : String(unread);

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        className="icon-btn"
        title="Notifications"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={16} />
        {unread > 0 && <span className="notif-count">{badge}</span>}
      </button>

      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <span>Notifications</span>
            {unread > 0 && (
              <button className="notif-link" onClick={markAll}>
                Mark all as read
              </button>
            )}
          </div>
          <div className="notif-list">
            {error && <div className="notif-empty">{error}</div>}
            {!error && items === null && <div className="notif-empty">Loading…</div>}
            {!error && items?.length === 0 && (
              <div className="notif-empty">
                <Icon name="bell" size={20} />
                <div>You're all caught up.</div>
                <div className="cell-sub">Ticket assignments, remarks, escalations and SLA alerts will show up here.</div>
              </div>
            )}
            {items?.map((n) => {
              const k = KIND_ICON[n.kind] ?? { icon: 'bell' as IconName, tone: 'grey' as const };
              return (
                <button key={n.id} className={`notif-item${n.read ? '' : ' unread'}`} onClick={() => openItem(n)}>
                  <span className={`notif-ic tone-${k.tone}`}>
                    <Icon name={k.icon} size={14} />
                  </span>
                  <span className="notif-text">
                    <span className="notif-title">{n.title}</span>
                    {n.body && <span className="notif-body">{n.body}</span>}
                    <span className="notif-time">{timeAgo(n.createdAt)}</span>
                  </span>
                  {!n.read && <span className="notif-unread-dot" aria-label="Unread" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
