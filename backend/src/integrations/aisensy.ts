import { Router, type Request, type Response, type NextFunction, urlencoded, text } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../config/db';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as ticketService from '../services/ticketService';
import * as customerService from '../services/customerService';
import { audited } from '../services/auditService';
import { notifyTicketActivity } from '../notifications/inAppNotifications';
import { fileStorage } from '../storage/fileStorage';
import type { ComplaintCategory, Priority } from '../types';

/**
 * AiSensy WhatsApp chatbot → CRM.
 *
 * The chatbot's Flow Builder "API Request" block calls these endpoints with the answers it
 * collected. Every request must carry the shared secret from AISENSY_INBOUND_KEY (backend/.env)
 * in the `X-Integration-Key` header. That secret is ours; it is not the AiSensy API key.
 *
 *   POST /api/integrations/aisensy/complaints   → creates (or reuses) the customer and raises a ticket
 *        body: {"customer_name":"$customername","customer_mobile":"$customermobile",
 *               "customer_location":"$customerlocation","issue_media":"$issuemedia","issue_type":"$issuetype"}
 *        (the older names phone/name/location/category/description/chargerId/email are accepted too)
 *   GET  /api/integrations/aisensy/tickets?phone=…[&ticketId=…] → ticket status for the chatbot to read back
 */

const BOT_NAME = 'WhatsApp chatbot (AiSensy)';

const CATEGORIES: ComplaintCategory[] = [
  'Charger Not Working', 'Charging Failure', 'App Not Working', 'RFID Issue', 'Display Issue',
  'Payment Issue', 'Connectivity Issue', 'Installation Issue', 'Physical Damage', 'Overheating', 'Other',
];

/** Words a customer might type or a chatbot button might send, mapped to a CRM category. */
// Checked in order: specific parts (display, RFID, app, connector…) before the general "not working".
const CATEGORY_KEYWORDS: [RegExp, ComplaintCategory][] = [
  [/display|screen|blank/i, 'Display Issue'],
  [/rfid|card/i, 'RFID Issue'],
  [/\bapp\b|application|login|otp/i, 'App Not Working'],
  [/pay|refund|amount|deduct|upi|bill/i, 'Payment Issue'],
  [/install/i, 'Installation Issue'],
  [/overheat|hot|heat|smoke/i, 'Overheating'],
  [/damage|broken|crack|burn|accident/i, 'Physical Damage'],
  [/offline|network|wifi|wi-fi|internet|connectivity/i, 'Connectivity Issue'],
  [/connector|gun|plug|cable|lock/i, 'Charging Failure'],
  [/not\s*charg|charging\s*(fail|stop|issue|problem)|stops?\s*charg|session/i, 'Charging Failure'],
  [/emergency|e-?stop/i, 'Charger Not Working'],
  [/not\s*work|dead|no\s*power|won'?t\s*(start|turn)|switch(ed)?\s*off/i, 'Charger Not Working'],
];

function toCategory(...texts: (string | undefined)[]): ComplaintCategory {
  for (const t of texts) {
    if (!t) continue;
    const exact = CATEGORIES.find((c) => c.toLowerCase() === t.trim().toLowerCase());
    if (exact) return exact;
  }
  for (const t of texts) {
    if (!t) continue;
    const hit = CATEGORY_KEYWORDS.find(([re]) => re.test(t));
    if (hit) return hit[1];
  }
  return 'Other';
}

function toPriority(p?: string): Priority {
  const v = (p ?? '').trim().toLowerCase();
  if (v === 'low') return 'Low';
  if (v === 'high' || v === 'urgent') return 'High';
  if (v === 'critical') return 'Critical';
  return 'Medium';
}

/** The last 10 digits: matches +91 98450 11223, 919845011223 and 9845011223 to the same customer. */
function phoneKey(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

/**
 * AiSensy sends "" or the variable name itself ("$issuemedia", "{{issuemedia}}") for answers the
 * customer skipped; treat all of those as missing.
 */
function isPlaceholder(v: string): boolean {
  const t = v.trim();
  return t === '' || /^\{\{.*\}\}$/.test(t) || /^\$[A-Za-z_][\w.]*$/.test(t) || /^(null|undefined|none|na|n\/a)$/i.test(t);
}
/** An optional answer: placeholders count as missing, and an over-long answer is shortened rather than rejected. */
const answer = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? (isPlaceholder(v) ? undefined : v.trim().slice(0, max)) : v),
    z.string().optional(),
  );

const pick = (o: Record<string, unknown>, keys: string[]): string | undefined => {
  for (const k of keys) {
    const v = o[k];
    if ((typeof v === 'string' && v.trim() && !isPlaceholder(v)) || typeof v === 'number') return String(v).trim();
  }
  return undefined;
};

/**
 * AiSensy sends some answers as objects rather than text: a shared WhatsApp location
 * ({name, address, latitude, longitude}), or a media object ({url, ...}). Turn them into text.
 * A string holding such an object as JSON is handled too.
 */
/**
 * A WhatsApp address or location, as AiSensy's Address block sends it, e.g.
 * {"saved_address_id":"AD-…","values":{"name":"Priya","address":"12 MG Road","landmark_area":"Near Metro",
 *  "city":"Bengaluru","state":"Karnataka","in_pin_code":"560001","phone_number":"…"}}
 * or a shared pin {name, address, latitude, longitude}. Returns the full address and a short one
 * (the city) for the customer record; undefined when the object is not an address.
 */
function addressFromObject(v: unknown): { full: string; short: string } | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  let o = v as Record<string, unknown>;
  if (o.values && typeof o.values === 'object' && !Array.isArray(o.values)) o = { ...o, ...(o.values as Record<string, unknown>) };
  const street = pick(o, ['address', 'formatted_address', 'formattedAddress', 'address_line', 'street']);
  const landmark = pick(o, ['landmark_area', 'landmark', 'area', 'locality']);
  const city = pick(o, ['city', 'town', 'district']);
  const state = pick(o, ['state', 'region']);
  const pin = pick(o, ['in_pin_code', 'pin_code', 'pincode', 'pin', 'postal_code', 'zip']);
  const lat = pick(o, ['latitude', 'lat']);
  const lng = pick(o, ['longitude', 'lng', 'long', 'lon']);
  const placeName = street || city ? undefined : pick(o, ['name', 'label', 'title']); // for a shared pin only; in an address "name" is the person
  const lines = [placeName, street, landmark, city, state].filter((x, i, all): x is string => !!x && all.indexOf(x) === i);
  let full = lines.join(', ');
  if (pin) full = full ? `${full} - ${pin}` : pin;
  if (lat && lng) {
    const map = `https://maps.google.com/?q=${encodeURIComponent(lat)},${encodeURIComponent(lng)}`;
    full = full ? `${full} (map: ${map})` : `${lat}, ${lng} (map: ${map})`;
  }
  if (!full) return undefined;
  const short = [city, state].filter(Boolean).join(', ') || placeName || street || full;
  return { full, short: short.slice(0, 120) };
}

function parseJsonObject(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if (!/^[{[]/.test(t)) return v;
  try {
    return JSON.parse(t);
  } catch {
    return v;
  }
}

function answerToText(v: unknown): unknown {
  if (typeof v === 'string') {
    const t = v.trim();
    if (!/^[{[]/.test(t)) return v;
    try {
      v = JSON.parse(t);
    } catch {
      return v;
    }
  }
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map((x) => answerToText(x)).filter((x) => typeof x === 'string' && x).join(', ') || undefined;
  if (!v || typeof v !== 'object') return v;
  const o = v as Record<string, unknown>;
  const url = pick(o, ['url', 'link', 'mediaUrl', 'media_url', 'fileUrl', 'file_url']);
  if (url && /^https?:\/\//i.test(url)) return url;
  const address = addressFromObject(o);
  if (address) return address.full;
  const text = pick(o, ['text', 'value', 'name', 'label', 'title']);
  if (text) return text;
  // Unknown shape: keep only the readable values, never raw JSON.
  const values = Object.values(o.values && typeof o.values === 'object' ? (o.values as Record<string, unknown>) : o)
    .filter((x): x is string | number => (typeof x === 'string' && !!x.trim() && !isPlaceholder(x)) || typeof x === 'number')
    .map(String);
  return values.length ? values.join(', ').slice(0, 500) : undefined;
}

/** AiSensy flow field names → our names. */
const FIELD_ALIASES: Record<string, string> = {
  customer_name: 'name',
  customer_mobile: 'phone',
  customer_phone: 'phone',
  customer_location: 'location',
  customer_email: 'email',
  issue_type: 'category',
  issue_description: 'description',
  issue_media: 'media',
  charger_id: 'chargerId',
};

/** Some senders wrap the fields as {"data": {...}} or send them as a JSON string; unwrap both. */
function unwrapBody(body: unknown): unknown {
  for (let i = 0; i < 3; i++) {
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
        continue;
      } catch {
        return {};
      }
    }
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const keys = Object.keys(body);
      if (keys.length === 1 && ['data', 'body', 'payload'].includes(keys[0])) {
        body = (body as Record<string, unknown>)[keys[0]];
        continue;
      }
    }
    break;
  }
  return body;
}

function normaliseBody(raw: unknown): Record<string, unknown> {
  const body = unwrapBody(raw);
  const out: Record<string, unknown> = {};
  if (body && typeof body === 'object') {
    for (const [k, v0] of Object.entries(body as Record<string, unknown>)) {
      const v = answerToText(v0);
      const key = FIELD_ALIASES[k] ?? FIELD_ALIASES[k.trim().toLowerCase()] ?? k.trim();
      if (out[key] === undefined || (typeof out[key] === 'string' && isPlaceholder(out[key] as string))) {
        out[key] = v;
        if (key === 'location') out.locationShort = addressFromObject(parseJsonObject(v0))?.short;
      }
    }
  }
  return out;
}

/** What arrived, for the server log: field names with a masked hint of each value (no full phone numbers or text). */
function describeForLog(raw: unknown): string {
  const body = unwrapBody(raw);
  if (!body || typeof body !== 'object') return `body is ${body === undefined ? 'missing' : typeof body}`;
  return Object.entries(body as Record<string, unknown>)
    .map(([k, v]) => {
      if (typeof v !== 'string') return `${k}=<${v === null ? 'null' : typeof v}>`;
      const t = v.trim();
      if (t === '') return `${k}=<empty>`;
      if (isPlaceholder(t)) return `${k}=<unfilled ${t.slice(0, 30)}>`;
      return `${k}=<${t.length} chars, starts "${t.slice(0, 2)}">`;
    })
    .join(', ');
}

const complaintSchema = z.object({
  phone: z.preprocess(
    (v) => (typeof v === 'string' && isPlaceholder(v) ? undefined : v),
    z.string({ required_error: 'customer_mobile is required' }).trim().min(5, 'customer_mobile is required').max(30),
  ),
  media: answer(2000),
  name: answer(120),
  email: answer(160),
  company: answer(160),
  location: answer(300),
  locationShort: answer(120),
  chargerId: answer(60),
  category: answer(80),
  description: answer(4000),
  priority: answer(20),
});

// ---------- security: shared secret + rate limit ----------

function sha(v: string): Buffer {
  return createHash('sha256').update(v).digest();
}

function requireIntegrationKey(req: Request, _res: Response, next: NextFunction) {
  const expected = process.env.AISENSY_INBOUND_KEY;
  if (!expected || expected.length < 24) {
    return next(new ApiError('The AiSensy integration is not set up on this server (AISENSY_INBOUND_KEY missing).', 503));
  }
  const given = req.get('x-integration-key') ?? '';
  // Compare fixed-length hashes so the check takes the same time whatever was sent.
  if (!given || !timingSafeEqual(sha(given), sha(expected))) return next(ApiError.unauthorized('Invalid integration key'));
  next();
}

const limiter = rateLimit({
  windowMs: 60_000,
  limit: Math.max(1, Number(process.env.AISENSY_RATE_LIMIT_PER_MINUTE) || 60),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res, _next, o) => res.status(o.statusCode).json({ error: 'Too many requests from the chatbot. Please slow down.' }),
});

// ---------- helpers ----------

async function findCustomerByPhone(phone: string): Promise<{ id: string; name: string } | null> {
  const key = phoneKey(phone);
  if (key.length < 7) return null;
  const { rows } = await pool.query(
    `SELECT id, name FROM customers WHERE right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1 ORDER BY created_at LIMIT 1`,
    [key],
  );
  return rows[0] ?? null;
}

/** A charger id the customer gave, if it exists (and belongs to them, when it has an owner). */
async function matchCharger(chargerId: string | undefined, customerId: string): Promise<string | null> {
  if (!chargerId) return null;
  const { rows } = await pool.query(`SELECT id, customer_id FROM chargers WHERE upper(id) = upper($1)`, [chargerId.trim()]);
  const c = rows[0];
  return c && (!c.customer_id || c.customer_id === customerId) ? c.id : null;
}

// ---------- issue_media: keep the customer's photo / video on the ticket ----------

const MEDIA_MAX_BYTES = 16 * 1024 * 1024; // WhatsApp's own limit for videos
const MEDIA_TIMEOUT_MS = 20_000;

const startsWith = (b: Buffer, bytes: number[], at = 0) => bytes.every((x, i) => b[at + i] === x);

/** Works out what the file really is from its first bytes; only these kinds are kept. */
function sniffMedia(b: Buffer): { ext: string; mime: string; type: 'image' | 'video' | 'doc' } | null {
  if (startsWith(b, [0xff, 0xd8, 0xff])) return { ext: 'jpg', mime: 'image/jpeg', type: 'image' };
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return { ext: 'png', mime: 'image/png', type: 'image' };
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return { ext: 'webp', mime: 'image/webp', type: 'image' };
  if (startsWith(b, [0x25, 0x50, 0x44, 0x46])) return { ext: 'pdf', mime: 'application/pdf', type: 'doc' };
  if (startsWith(b, [0x66, 0x74, 0x79, 0x70], 4)) {
    // ISO media ("ftyp"): mp4 / 3gp, the formats WhatsApp sends videos in
    const brand = b.subarray(8, 12).toString('latin1');
    return brand.startsWith('3g') ? { ext: '3gp', mime: 'video/3gpp', type: 'video' } : { ext: 'mp4', mime: 'video/mp4', type: 'video' };
  }
  return null;
}

async function downloadMedia(url: string): Promise<Buffer> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), MEDIA_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(`download failed (HTTP ${res.status})`);
    if (Number(res.headers.get('content-length')) > MEDIA_MAX_BYTES) throw new Error('file is larger than 16 MB');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MEDIA_MAX_BYTES) throw new Error('file is larger than 16 MB');
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  } finally {
    clearTimeout(timer);
  }
}

async function saveMedia(ticketId: string, url: string): Promise<void> {
  const data = await downloadMedia(url);
  const kind = sniffMedia(data);
  if (!kind) throw new Error('not a photo, video or PDF');
  const storedName = await fileStorage.save(data, kind.ext);
  const name = `whatsapp-${kind.type === 'video' ? 'video' : kind.type === 'doc' ? 'document' : 'photo'}.${kind.ext}`;
  try {
    await pool.query(
      `INSERT INTO attachments (ticket_id, name, type, url, stored_name, mime_type, size_bytes, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NULL)`,
      [ticketId, name, kind.type, url, storedName, kind.mime, data.length],
    );
    await pool.query(`INSERT INTO ticket_activities (ticket_id, actor, text) VALUES ($1,$2,$3)`, [
      ticketId, BOT_NAME, `Attachment received on WhatsApp: ${name}.`,
    ]);
  } catch (err) {
    await fileStorage.delete(storedName).catch(() => undefined);
    throw err;
  }
}

/** Downloads issue_media after the reply has gone, so the chatbot is never kept waiting. */
function saveMediaInBackground(ticketId: string, url: string): void {
  setImmediate(() => {
    saveMedia(ticketId, url).catch(async (err) => {
      // eslint-disable-next-line no-console
      console.error(`[aisensy] media for ${ticketId} not saved:`, (err as Error).message);
      await pool
        .query(`INSERT INTO ticket_activities (ticket_id, actor, text) VALUES ($1,$2,$3)`, [
          ticketId, BOT_NAME, `The photo/video sent on WhatsApp could not be saved (${(err as Error).message}). Link is in the description.`,
        ])
        .catch(() => undefined);
    });
  });
}

// ---------- routes ----------

const router = Router();
router.use(urlencoded({ extended: false })); // AiSensy can post JSON or form fields
// A body sent without a Content-Type (or as text/plain) is read as text and parsed as JSON here.
router.use(text({ type: (req) => !req.headers['content-type'] || /^text\//i.test(String(req.headers['content-type'])), limit: '100kb' }));
router.use((req: Request, _res: Response, next: NextFunction) => {
  if (typeof req.body === 'string') {
    try {
      req.body = JSON.parse(req.body);
    } catch {
      req.body = {};
    }
  }
  next();
});
router.use(limiter, requireIntegrationKey);

router.post(
  '/complaints',
  asyncHandler(async (req: Request, res: Response) => {
    const body = normaliseBody(req.body);
    // AiSensy's "Test" button sends the variable names themselves ("$customermobile") because no
    // customer is chatting. Answer with the normal reply shape so the flow can be tested and its
    // response fields mapped, but create nothing.
    if (typeof body.phone === 'string' && /^(\$[A-Za-z_][\w.]*|\{\{.*\}\})$/.test(body.phone.trim())) {
      // eslint-disable-next-line no-console
      console.warn(`[aisensy] test request (customer_mobile not filled in) - no ticket created. received: ${describeForLog(req.body)}`);
      res.status(200).json({
        ok: true,
        test: true,
        ticketId: 'TEST-NO-TICKET',
        status: 'New',
        customerId: null,
        customerName: 'Test',
        customerCreated: false,
        duplicate: false,
        message:
          'TEST ONLY: customer_mobile was not filled in, so no ticket was created. In a real chat this message shows the ticket number.',
      });
      return;
    }
    const parsed = complaintSchema.safeParse(body);
    if (!parsed.success) {
      // eslint-disable-next-line no-console
      console.warn(
        `[aisensy] complaint rejected. content-type: ${req.headers['content-type'] ?? 'none'}. received: ${describeForLog(req.body)}. problems: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`,
      );
      throw ApiError.badRequest('Invalid complaint payload', parsed.error.flatten());
    }
    const d = parsed.data;
    const description = d.description ?? d.category ?? 'Complaint raised on WhatsApp (no details given).';
    const mediaUrl = d.media && /^https?:\/\//i.test(d.media) ? d.media : undefined;

    // 1. Customer: match on phone number, otherwise create one from what the chatbot collected.
    let customer = await findCustomerByPhone(d.phone);
    let customerCreated = false;
    if (!customer) {
      const name = d.name ?? `WhatsApp customer ${phoneKey(d.phone)}`;
      const created = await audited(
        { entityType: 'customer', action: 'create', actor: null, entityId: null, idOf: (c) => c.id },
        () =>
          customerService.createCustomer({
            name,
            company: d.company ?? name,
            phone: d.phone,
            email: d.email && /^\S+@\S+\.\S+$/.test(d.email) ? d.email : '',
            location: d.locationShort ?? d.location?.slice(0, 120) ?? 'Not provided',
            customerType: d.company && d.company !== name ? 'Corporate' : 'Individual',
          }, { checkDuplicates: false }), // matched on phone above; a chatbot complaint is never refused
      );
      customer = { id: created.id, name: created.name };
      customerCreated = true;
    }

    // 2. The same message delivered twice (chatbot retry) must not raise two tickets.
    const dup = await pool.query(
      `SELECT id, status FROM tickets
       WHERE customer_id = $1 AND created_date > now() - interval '10 minutes'
         -- the customer's own words, ignoring the details we append below them
         AND (description = $2 OR left(description, length($2) + 2) = $2 || E'\\n\\n')
       ORDER BY created_date DESC LIMIT 1`,
      [customer.id, description],
    );
    if (dup.rows[0]) {
      const t = dup.rows[0];
      res.json(reply(t.id, t.status, customer, customerCreated, true));
      return;
    }

    // 3. Ticket.
    const extra = [
      d.chargerId && !(await matchCharger(d.chargerId, customer.id)) ? `Charger ID given on WhatsApp: ${d.chargerId}` : null,
      d.location ? `Location given on WhatsApp: ${d.location}` : null,
      mediaUrl ? `Photo/video sent on WhatsApp: ${mediaUrl}` : null,
    ].filter(Boolean);
    const ticket = await audited(
      { entityType: 'ticket', action: 'create', actor: null, entityId: null, idOf: (t) => t.id },
      async () =>
        ticketService.createTicket({
          customerId: customer!.id,
          chargerId: await matchCharger(d.chargerId, customer!.id),
          category: toCategory(d.category, d.description),
          subCategory: 'WhatsApp chatbot',
          description: extra.length ? `${description}\n\n${extra.join('\n')}` : description,
          priority: toPriority(d.priority),
          source: 'WhatsApp',
        }),
    );
    notifyTicketActivity({ type: 'created', ticketId: ticket.id }, { name: BOT_NAME });
    if (mediaUrl) saveMediaInBackground(ticket.id, mediaUrl);
    res.status(201).json(reply(ticket.id, ticket.status, customer, customerCreated, false));
  }),
);

function reply(ticketId: string, status: string, customer: { id: string; name: string }, customerCreated: boolean, duplicate: boolean) {
  // Flat fields, so the chatbot can map them straight to variables.
  return {
    ok: true,
    ticketId,
    status,
    customerId: customer.id,
    customerName: customer.name,
    customerCreated,
    duplicate,
    message: `Thank you${customer.name ? `, ${customer.name}` : ''}. Your complaint is registered. Ticket number: ${ticketId}. Status: ${status}. Our team will contact you soon.`,
  };
}

router.get(
  '/tickets',
  asyncHandler(async (req: Request, res: Response) => {
    const phone = typeof req.query.phone === 'string' ? req.query.phone : '';
    const ticketId = typeof req.query.ticketId === 'string' ? req.query.ticketId.trim().toUpperCase() : '';
    if (phoneKey(phone).length < 7) throw ApiError.badRequest('phone is required');
    // Only tickets of the customer with this phone number, so nobody can look up someone else's ticket.
    const { rows } = await pool.query(
      `SELECT t.id, t.status, t.category, t.created_date, e.name AS engineer_name
       FROM tickets t
       JOIN customers c ON c.id = t.customer_id
       LEFT JOIN engineers e ON e.id = t.assigned_engineer_id
       WHERE right(regexp_replace(c.phone, '\\D', '', 'g'), 10) = $1 AND ($2 = '' OR t.id = $2)
       ORDER BY t.created_date DESC LIMIT 5`,
      [phoneKey(phone), ticketId],
    );
    const tickets = rows.map((r) => ({
      ticketId: r.id,
      status: r.status,
      category: r.category,
      engineer: r.engineer_name ?? 'Not assigned yet',
      raisedOn: new Date(r.created_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    }));
    const latest = tickets[0];
    res.json({
      ok: true,
      found: tickets.length > 0,
      count: tickets.length,
      // The most recent (or requested) ticket as flat fields, for the chatbot's variables.
      ticketId: latest?.ticketId ?? '',
      status: latest?.status ?? '',
      engineer: latest?.engineer ?? '',
      message: latest
        ? tickets.map((t) => `${t.ticketId} (${t.category}, raised ${t.raisedOn}): ${t.status}. Engineer: ${t.engineer}.`).join('\n')
        : ticketId
          ? `We could not find ticket ${ticketId} for this phone number.`
          : 'We could not find any complaint for this phone number.',
      tickets,
    });
  }),
);

export default router;
