import React, { useState } from 'react';
import type { Ticket } from '@/types/ticket';
import { MANUAL_UPDATE_STATUSES } from '@/types/common';
import { Icon } from '@/components/common/Icon';
import { fmtDateTime } from '@/utils/date';

interface CommunicationPanelProps {
  ticket: Ticket;
  customerEmail?: string;
  /** The user's role may send customer updates. */
  canSend: boolean;
  /** Emails the message; resolves true when it went out. */
  onSend: (message: string) => Promise<boolean>;
}

/**
 * Customer updates go by email only, with the ticket PDF attached. The customer is emailed
 * automatically when the ticket is created, assigned and resolved; further updates on Assigned and
 * In Progress tickets go out only when an agent sends one here.
 */
export function CommunicationPanel({ ticket, customerEmail, canSend, onSend }: CommunicationPanelProps) {
  const manual = MANUAL_UPDATE_STATUSES.includes(ticket.status);
  const [message, setMessage] = useState(
    `Your RoadGrid support ticket ${ticket.id} is currently ${ticket.status}. We will update you shortly.`,
  );
  const [sending, setSending] = useState(false);
  const email = customerEmail?.trim();

  async function send() {
    if (!message.trim() || sending) return;
    setSending(true);
    try {
      await onSend(message.trim());
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card card-pad">
      <div className="panel-title">Send Update to Customer (Email)</div>
      <div className="cell-sub" style={{ marginBottom: 10 }}>
        To: <b>{email || 'no email on file for this customer'}</b>
      </div>

      {!manual ? (
        <div className="empty-state" style={{ padding: 16, textAlign: 'left' }}>
          {ticket.status === 'New'
            ? 'New tickets: the customer is emailed automatically when the ticket is created.'
            : 'Resolved tickets: the customer is emailed automatically when the ticket is resolved.'}{' '}
          Send Update is available while the ticket is Assigned or In Progress.
        </div>
      ) : !canSend ? (
        <div className="empty-state" style={{ padding: 16, textAlign: 'left' }}>
          Only admins, support agents and managers can send customer updates.
        </div>
      ) : (
        <>
          <div className="cell-sub" style={{ marginBottom: 8 }}>
            The customer was emailed automatically when the engineer was assigned. Use this to send any further update.
          </div>
          <div className="field">
            <label>Message</label>
            <textarea className="text-input" rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <button
            className="btn btn-accent btn-sm"
            style={{ marginTop: 10 }}
            onClick={send}
            disabled={sending || !message.trim() || !email}
            title={email ? undefined : 'Add an email address to the customer first'}
          >
            <Icon name="send" size={13} /> {sending ? 'Sending…' : 'Send Update by Email'}
          </button>
        </>
      )}

      <div className="divider" />
      <div className="panel-title">Communication History</div>
      {ticket.communications.length === 0 && <div className="empty-state" style={{ padding: 20 }}>No communication sent yet.</div>}
      {[...ticket.communications].reverse().map((c, i) => (
        <div className="comm-item" key={i}>
          <div className="ch">
            {c.channel} · {fmtDateTime(c.time)}
          </div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{c.message}</div>
        </div>
      ))}
    </div>
  );
}
