import React from 'react';
import type { Ticket } from '@/types/ticket';
import { Badge } from '@/components/common/Badge';
import { priorityTone } from '@/utils/ticketHelpers';
import { slaStatus } from '@/utils/ticketHelpers';
import { fmtDateTime } from '@/utils/date';

export function SlaBox({ ticket }: { ticket: Ticket }) {
  const sla = slaStatus(ticket);
  return (
    <div className="card card-pad">
      <div className="panel-title">SLA Tracking</div>
      <div className="kv-grid">
        <div className="kv">
          <div className="k">Priority</div>
          <div className="v">
            <Badge tone={priorityTone(ticket.priority)}>{ticket.priority}</Badge>
          </div>
        </div>
        <div className="kv">
          <div className="k">Response SLA</div>
          <div className="v">{ticket.slaHours} hour(s)</div>
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <Badge tone={sla.tone === 'good' ? 'green' : sla.tone === 'warn' ? 'amber' : 'red'} dot>
          {sla.label}
        </Badge>
        {sla.dueAt && <div className="cell-sub" style={{ marginTop: 6 }}>Due by {fmtDateTime(sla.dueAt)}</div>}
      </div>
    </div>
  );
}
