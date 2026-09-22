import React from 'react';
import type { TicketComment, TimelineEvent } from '@/types/ticket';
import { Icon } from '@/components/common/Icon';
import { fmtDate, fmtDateTime, fmtTime } from '@/utils/date';

interface TicketTimelineProps {
  events: TimelineEvent[];
  comments?: TicketComment[];
}

export function TicketTimeline({ events, comments = [] }: TicketTimelineProps) {
  return (
    <div className="timeline">
      {events.map((ev, i) => (
        <div className="timeline-item" key={`ev-${i}`}>
          <div className="timeline-dot">
            <Icon name="check" size={9} />
          </div>
          <div className="timeline-time">
            {fmtTime(ev.time)} · {fmtDate(ev.time)}
          </div>
          <div className="timeline-text">
            <span className="timeline-actor">{ev.actor}: </span>
            {ev.text}
          </div>
        </div>
      ))}
      {comments.map((c, i) => (
        <div className="timeline-item" key={`c-${i}`}>
          <div className="timeline-dot" style={{ background: 'var(--blue-tint)', borderColor: 'var(--blue)' }}>
            <Icon name="edit" size={9} />
          </div>
          <div className="timeline-time">
            {fmtTime(c.time)} · {fmtDate(c.time)}
          </div>
          <div className="timeline-text">
            <span className="timeline-actor">{c.author} (comment): </span>
            {c.text}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Cross-ticket activity feed, sorted by time — used on the Customer Activity tab. */
export function CrossTicketTimeline({ events }: { events: (TimelineEvent & { ticketId: string })[] }) {
  const sorted = [...events].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()).slice(0, 20);
  return (
    <div className="timeline">
      {sorted.map((ev, i) => (
        <div className="timeline-item" key={i}>
          <div className="timeline-dot">
            <Icon name="check" size={9} />
          </div>
          <div className="timeline-time">
            {fmtDateTime(ev.time)} · {ev.ticketId}
          </div>
          <div className="timeline-text">
            <span className="timeline-actor">{ev.actor}: </span>
            {ev.text}
          </div>
        </div>
      ))}
    </div>
  );
}
