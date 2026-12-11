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

export type TicketEvent = 'created' | 'assigned' | 'resolved';

export interface TicketEmailDetails {
  ticketId: string;
  status: string;
  priority: string;
  category: string;
  engineerName: string | null;
}

/**
 * Wording per event and audience. Customers get a plain update; the assigned engineer gets a
 * "new job" note. Nothing internal (SLA hours, notes, other customers) goes to the customer.
 */
const TICKET_COPY: Record<TicketEvent, { customer: { subject: string; intro: string }; engineer?: { subject: string; intro: string } }> = {
  created: {
    customer: {
      subject: 'We received your complaint',
      intro: 'Thank you for contacting ROADGRID. We have registered your complaint and our team will look into it.',
    },
  },
  assigned: {
    customer: {
      subject: 'A service engineer is on your ticket',
      intro: 'Your ticket has been assigned to one of our service engineers, who will work on it.',
    },
    engineer: {
      subject: 'New ticket assigned to you',
      intro: 'A ticket has been assigned to you. Please open it to see the details and start work.',
    },
  },
  resolved: {
    customer: {
      subject: 'Your ticket has been resolved',
      intro: 'Our engineer has resolved the issue on your ticket. If the problem continues, please reply or call our support team.',
    },
  },
};

export function ticketEmail(
  event: TicketEvent,
  audience: 'customer' | 'engineer',
  d: TicketEmailDetails,
  recipientName: string,
): { subject: string; text: string; html: string } {
  const copy = TICKET_COPY[event][audience] ?? TICKET_COPY[event].customer;
  // Customers have no CRM login: they get the details as an attached PDF instead of a link.
  const link = audience === 'engineer' ? ticketLink(d.ticketId) : null;
  const subject = `[ROADGRID] ${copy.subject}: ${d.ticketId}`;
  const rows: [string, string][] = [
    ['Ticket number', d.ticketId],
    ['Status', d.status],
    ['Category', d.category],
  ];
  if (audience === 'engineer') rows.push(['Priority', d.priority]);
  if (event !== 'created' && d.engineerName) rows.push(['Engineer', d.engineerName]);

  const text = [
    `Hi ${recipientName},`,
    '',
    copy.intro,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    link ? `View the ticket: ${link}` : PDF_NOTE,
    '',
    '— ROADGRID Support',
  ].join('\n');

  const html = emailLayout({
    accent: '#25332F',
    eyebrow: copy.subject,
    title: d.ticketId,
    greeting: recipientName,
    intro: copy.intro,
    rows,
    link,
    button: 'View ticket',
    note: link ? undefined : PDF_NOTE,
  });
  return { subject, text, html };
}

/** A written update to the customer, sent from the ticket's Communication tab. */
export function customerUpdateEmail(
  d: TicketEmailDetails,
  recipientName: string,
  message: string,
): { subject: string; text: string; html: string } {
  const subject = `[ROADGRID] Update on your ticket ${d.ticketId}`;
  const rows: [string, string][] = [
    ['Ticket number', d.ticketId],
    ['Status', d.status],
    ['Category', d.category],
  ];
  if (d.engineerName) rows.push(['Engineer', d.engineerName]);

  const text = [
    `Hi ${recipientName},`,
    '',
    message,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    PDF_NOTE,
    '',
    '— ROADGRID Support',
  ].join('\n');

  const html = emailLayout({
    accent: '#25332F',
    eyebrow: 'Ticket update',
    title: d.ticketId,
    greeting: recipientName,
    intro: message,
    rows,
    link: null,
    button: '',
    note: PDF_NOTE,
  });
  return { subject, text, html };
}

const PDF_NOTE = 'The full details of your ticket are attached to this email as a PDF.';

/** Shared HTML shell for notification emails (inline styles, table layout for mail clients). */
function emailLayout(p: {
  accent: string;
  eyebrow: string;
  title: string;
  greeting: string;
  intro: string;
  rows: [string, string][];
  /** Button target; null for emails without a link (customer emails). */
  link: string | null;
  button: string;
  /** Small line shown under the details, e.g. that a PDF is attached. */
  note?: string;
}): string {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#F4F6F5;font-family:'Century Gothic',CenturyGothic,AppleGothic,Arial,sans-serif;color:#16221F">
  <table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#fff;border-radius:10px;border:1px solid #E4E9E7">
    <tr><td style="padding:20px 24px;border-bottom:3px solid ${p.accent}">
      <div style="font-size:12px;letter-spacing:.04em;color:${p.accent};font-weight:700;text-transform:uppercase">${escapeHtml(p.eyebrow)}</div>
      <div style="font-size:18px;font-weight:700;margin-top:4px">${escapeHtml(p.title)}</div>
    </td></tr>
    <tr><td style="padding:20px 24px;font-size:14px;line-height:1.5">
      <p style="margin:0 0 14px">Hi ${escapeHtml(p.greeting)},</p>
      <p style="margin:0 0 16px">${escapeHtml(p.intro).replace(/\r?\n/g, '<br>')}</p>
      <table role="presentation" style="border-collapse:collapse;font-size:13px">
        ${p.rows
          .map(
            ([k, v]) =>
              `<tr><td style="padding:4px 16px 4px 0;color:#5B6B68">${escapeHtml(k)}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(v)}</td></tr>`,
          )
          .join('')}
      </table>
      ${p.note ? `<p style="margin:18px 0 0;font-size:13px;color:#5B6B68">&#128206; ${escapeHtml(p.note)}</p>` : ''}
      ${p.link ? `<p style="margin:20px 0 0"><a href="${escapeHtml(p.link)}" style="display:inline-block;background:#25332F;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600">${escapeHtml(p.button)}</a></p>` : ''}
    </td></tr>
    <tr><td style="padding:12px 24px;font-size:11px;color:#8A9895;border-top:1px solid #E4E9E7">ROADGRID India Private Limited — this is an automated message.</td></tr>
  </table>
</body></html>`;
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
  const subject = `[ROADGRID] ${headline}: ${d.ticketId} (${d.priority})`;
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
    '— ROADGRID CRM',
  ].join('\n');

  const accent = overdue ? '#C4302B' : '#B7791F';
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F4F6F5;font-family:'Century Gothic',CenturyGothic,AppleGothic,Arial,sans-serif;color:#16221F">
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
      <p style="margin:20px 0 0"><a href="${escapeHtml(link)}" style="display:inline-block;background:#25332F;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600">Open ticket</a></p>
    </td></tr>
  </table>
</body></html>`;

  return { subject, text, html };
}

/** Password reset email. The link carries the one-time token; it is never logged. */
export function passwordResetEmail(recipientName: string, link: string, ttlMinutes: number): { subject: string; text: string; html: string } {
  const subject = 'Reset your ROADGRID CRM password';
  const intro = `We received a request to reset the password for your ROADGRID CRM account. The link below works once and expires in ${ttlMinutes} minutes. If you did not ask for this, you can ignore this email — your password stays the same.`;
  const text = [`Hi ${recipientName},`, '', intro, '', `Reset your password: ${link}`].join('\n');
  const html = emailLayout({
    accent: '#25332F',
    eyebrow: 'Account security',
    title: 'Password reset',
    greeting: recipientName,
    intro,
    rows: [['Link valid for', `${ttlMinutes} minutes`]],
    link,
    button: 'Reset password',
  });
  return { subject, text, html };
}
