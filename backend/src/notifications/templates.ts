import dotenv from 'dotenv';

dotenv.config();

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Link to the ticket in the web app (the frontend uses a hash router). */
export function ticketLink(ticketId: string): string {
  const base = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${base}/#/tickets/${encodeURIComponent(ticketId)}`;
}

export interface SlaAlertDetails {
  ticketId: string;
  level: 'AT_RISK' | 'OVERDUE';
  status: string;
  priority: string;
  category: string;
  customerName: string;
  engineerName: string | null;
  dueAt: Date;
}

export function slaAlertEmail(d: SlaAlertDetails, recipientName: string): { subject: string; text: string; html: string } {
  const overdue = d.level === 'OVERDUE';
  const headline = overdue ? 'SLA overdue' : 'SLA at risk';
  const due = d.dueAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  const link = ticketLink(d.ticketId);
  const subject = `[RoadGrid] ${headline}: ${d.ticketId} (${d.priority})`;
  const rows: [string, string][] = [
    ['Ticket', d.ticketId],
    ['Status', d.status],
    ['Priority', d.priority],
    ['Category', d.category],
    ['Customer', d.customerName],
    ['Engineer', d.engineerName ?? 'Unassigned'],
    [overdue ? 'Was due' : 'Due by', `${due} IST`],
  ];

  const text = [
    `Hi ${recipientName},`,
    '',
    overdue
      ? `Ticket ${d.ticketId} has passed its SLA deadline and is still open.`
      : `Ticket ${d.ticketId} has less than 20% of its SLA time left.`,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    `Open the ticket: ${link}`,
    '',
    '— RoadGrid CRM',
  ].join('\n');

  const accent = overdue ? '#C4302B' : '#B7791F';
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F4F6F5;font-family:Arial,Helvetica,sans-serif;color:#16221F">
  <table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#fff;border-radius:10px;border:1px solid #E4E9E7">
    <tr><td style="padding:20px 24px;border-bottom:3px solid ${accent}">
      <div style="font-size:12px;letter-spacing:.04em;color:${accent};font-weight:700;text-transform:uppercase">${escapeHtml(headline)}</div>
      <div style="font-size:18px;font-weight:700;margin-top:4px">${escapeHtml(d.ticketId)}</div>
    </td></tr>
    <tr><td style="padding:20px 24px;font-size:14px;line-height:1.5">
      <p style="margin:0 0 14px">Hi ${escapeHtml(recipientName)},</p>
      <p style="margin:0 0 16px">${
        overdue
          ? 'This ticket has passed its SLA deadline and is still open.'
          : 'This ticket has less than 20% of its SLA time left.'
      }</p>
      <table role="presentation" style="border-collapse:collapse;font-size:13px">
        ${rows
          .map(
            ([k, v]) =>
              `<tr><td style="padding:4px 16px 4px 0;color:#5B6B68">${escapeHtml(k)}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(v)}</td></tr>`,
          )
          .join('')}
      </table>
      <p style="margin:20px 0 0"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0B3B36;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600">Open ticket</a></p>
    </td></tr>
  </table>
</body></html>`;

  return { subject, text, html };
}
