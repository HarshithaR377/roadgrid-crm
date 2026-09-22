import React, { useState } from 'react';
import type { Ticket } from '@/types/ticket';
import type { CommunicationChannel } from '@/types/common';
import { Icon } from '@/components/common/Icon';
import { fmtDateTime } from '@/utils/date';

interface CommunicationPanelProps {
  ticket: Ticket;
  onSend: (channel: CommunicationChannel, message: string) => void;
}

const CHANNELS: CommunicationChannel[] = ['SMS', 'Email', 'WhatsApp'];

export function CommunicationPanel({ ticket, onSend }: CommunicationPanelProps) {
  const [channel, setChannel] = useState<CommunicationChannel>('WhatsApp');
  const [message, setMessage] = useState(
    `Your RoadGrid support ticket ${ticket.id} is currently ${ticket.status}. We will update you shortly.`,
  );

  return (
    <div className="card card-pad">
      <div className="panel-title">Send Update to Customer</div>
      <div className="form-grid">
        <div className="field">
          <label>Channel</label>
          <select className="select-input" value={channel} onChange={(e) => setChannel(e.target.value as CommunicationChannel)}>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field" style={{ marginTop: 10 }}>
        <label>Message</label>
        <textarea className="text-input" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} />
      </div>
      <button className="btn btn-accent btn-sm" style={{ marginTop: 10 }} onClick={() => onSend(channel, message)}>
        <Icon name="send" size={13} /> Send Update
      </button>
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
