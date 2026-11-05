import React from 'react';
import type { Ticket } from '@/types/ticket';
import { Badge } from '@/components/common/Badge';
import { fmtSlaRemaining, priorityTone, slaBadgeTone, slaStatus } from '@/utils/ticketHelpers';
import { fmtDateTime } from '@/utils/date';

export function SlaBox({ ticket }: { ticket: Ticket }) {
  const sla = slaStatus(ticket);
  return (
    <div className={'card card-pad' + (sla.label === 'Overdue' ? ' sla-box-overdue' : '')}>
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
        <Badge tone={slaBadgeTone(sla)} dot>
          {sla.label}
        </Badge>
        {sla.minutesLeft !== undefined && (
          <span className="cell-sub" style={{ marginLeft: 8, fontWeight: 600 }}>
            {fmtSlaRemaining(sla.minutesLeft)}
          </span>
        )}
        {sla.dueAt && (
          <div className="cell-sub" style={{ marginTop: 6 }}>
            {sla.label === 'On Track' || sla.label === 'At Risk' ? 'Due by' : 'Was due'} {fmtDateTime(sla.dueAt)}
          </div>
        )}
      </div>
    </div>
  );
}
