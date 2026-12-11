import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';

/**
 * Century Gothic is used when its font files are on this machine (Windows has them;
 * on Linux copy GOTHIC.TTF and GOTHICB.TTF into a folder and set PDF_FONT_DIR).
 * The font is licensed, so it is not shipped with the code; without it the PDF uses Helvetica.
 */
const FONT_DIRS = [process.env.PDF_FONT_DIR, 'C:/Windows/Fonts', '/usr/share/fonts/truetype/msttcorefonts', '/usr/local/share/fonts'];
function findFont(file: string): string | null {
  for (const dir of FONT_DIRS) {
    if (!dir) continue;
    const p = path.join(dir, file);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const GOTHIC = findFont('GOTHIC.TTF');
const GOTHIC_BOLD = findFont('GOTHICB.TTF');
const HAS_GOTHIC = !!(GOTHIC && GOTHIC_BOLD);
const REGULAR = HAS_GOTHIC ? 'CenturyGothic' : 'Helvetica';
const BOLD = HAS_GOTHIC ? 'CenturyGothic-Bold' : 'Helvetica-Bold';

/** What the customer may see about their ticket. Nothing internal (priority, SLA, remarks). */
export interface TicketPdfDetails {
  ticketId: string;
  status: string;
  category: string;
  subCategory: string | null;
  description: string;
  createdDate: Date;
  customerName: string;
  chargerId: string | null;
  chargerModel: string | null;
  chargerLocation: string | null;
  engineerName: string | null;
  /** Shown once the ticket is resolved. */
  actionTaken: string | null;
  /** Messages already sent to the customer, oldest first. */
  updates: { time: Date; message: string }[];
  /** A new message going out with this email, shown at the top. */
  latestMessage?: string;
}

const GREEN = '#0B6E4F';
const DARK = '#16221F';
const MUTED = '#5B6B68';
const LINE = '#E4E9E7';

function fmt(d: Date): string {
  return `${d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} IST`;
}

/** Strips the "Automatic email: " prefix used in the communication history. */
function plain(message: string): string {
  return message.replace(/^Automatic email:\s*/i, '');
}

/** Builds a one-to-two page PDF summary of a ticket for the customer. */
export function buildTicketPdf(d: TicketPdfDetails): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `ROADGRID ticket ${d.ticketId}`, Author: 'ROADGRID India Private Limited' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    if (HAS_GOTHIC) {
      doc.registerFont(REGULAR, GOTHIC as string);
      doc.registerFont(BOLD, GOTHIC_BOLD as string);
    }

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;

    // Header band
    doc.rect(0, 0, doc.page.width, 90).fill(GREEN);
    doc.fillColor('#FFFFFF').font(BOLD).fontSize(20).text('ROADGRID Support', left, 28);
    doc.font(REGULAR).fontSize(10).text('Service ticket summary', left, 54);
    doc.font(BOLD).fontSize(12).text(d.ticketId, left, 34, { width, align: 'right' });
    doc.font(REGULAR).fontSize(10).text(`Status: ${d.status}`, left, 54, { width, align: 'right' });

    doc.fillColor(DARK).moveDown(0);
    doc.y = 115;

    const section = (title: string) => {
      doc.moveDown(0.8);
      doc.font(BOLD).fontSize(11).fillColor(GREEN).text(title.toUpperCase(), left, doc.y, { characterSpacing: 0.5 });
      const y = doc.y + 3;
      doc.moveTo(left, y).lineTo(left + width, y).lineWidth(1).strokeColor(LINE).stroke();
      doc.y = y + 8;
      doc.fillColor(DARK);
    };

    const row = (label: string, value: string | null | undefined) => {
      if (!value) return;
      const y = doc.y;
      doc.font(REGULAR).fontSize(10).fillColor(MUTED).text(label, left, y, { width: 140 });
      doc.font(BOLD).fontSize(10).fillColor(DARK).text(value, left + 150, y, { width: width - 150 });
      doc.y = Math.max(doc.y, y + 14) + 4;
    };

    const paragraph = (text: string) => {
      doc.font(REGULAR).fontSize(10).fillColor(DARK).text(text, left, doc.y, { width, lineGap: 2 });
    };

    doc.font(REGULAR).fontSize(11).fillColor(DARK).text(`Dear ${d.customerName},`, left, doc.y);
    doc.moveDown(0.4);
    paragraph('Here are the latest details of your service ticket with ROADGRID. Please quote the ticket number when you contact us.');

    if (d.latestMessage) {
      section('Latest update');
      paragraph(d.latestMessage);
    }

    section('Ticket details');
    row('Ticket number', d.ticketId);
    row('Status', d.status);
    row('Raised on', fmt(d.createdDate));
    row('Category', d.subCategory && d.subCategory !== 'General' ? `${d.category} - ${d.subCategory}` : d.category);
    row('Service engineer', d.engineerName ?? 'Not assigned yet');

    if (d.chargerId) {
      section('Charger');
      row('Charger ID', d.chargerId);
      row('Model', d.chargerModel);
      row('Location', d.chargerLocation);
    }

    section('Your complaint');
    paragraph(d.description);

    if (d.status === 'Resolved' && d.actionTaken) {
      section('Resolution');
      paragraph(d.actionTaken);
    }

    if (d.updates.length) {
      section('Updates sent to you');
      for (const u of d.updates) {
        doc.font(REGULAR).fontSize(9).fillColor(MUTED).text(fmt(u.time), left, doc.y);
        doc.font(REGULAR).fontSize(10).fillColor(DARK).text(plain(u.message), left, doc.y + 1, { width, lineGap: 1 });
        doc.moveDown(0.5);
      }
    }

    doc.moveDown(1.5);
    doc.font(REGULAR).fontSize(9).fillColor(MUTED).text(
      `Generated on ${fmt(new Date())}. This document was produced automatically by ROADGRID India Private Limited. ` +
        'If the problem continues, please reply to the email or call our support team.',
      left,
      doc.y,
      { width },
    );

    doc.end();
  });
}
