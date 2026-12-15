import { pool } from '../config/db';

/**
 * Read-only connection to the company's Roadgrid CMS (the OCPP server the chargers are connected to).
 *
 * The CRM logs in with its own CMS account (CMS_USERNAME / CMS_PASSWORD in .env), keeps the token, and
 * reads charger status, live charging sessions and alarms. It never sends commands and never writes to
 * the CMS. With no CMS login configured, the Charger Management page says so and nothing is called.
 */

/** Read when used (not at import time), so a value from .env is picked up. */
const baseUrl = () => (process.env.CMS_API_URL || 'https://api.roadgrid.io/roadgrid').replace(/\/+$/, '');
const CACHE_MS = 15_000; // many browsers polling the page still cost the CMS at most one fetch per 15 s
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PAGES = 20; // 20 × 100 chargers is far more than the CMS holds; stops a runaway loop

export function cmsConfigured(): boolean {
  return Boolean(process.env.CMS_USERNAME && process.env.CMS_PASSWORD);
}

// ---------------------------------------------------------------------------------------------
// Login and requests

let token: string | null = null;
let tokenExpiresAt = 0;
let loginInFlight: Promise<string> | null = null;

class CmsError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Expiry of a JWT, if it has one; otherwise assume an hour. */
function jwtExpiry(jwt: string): number {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
    if (typeof payload.exp === 'number') return payload.exp * 1000;
  } catch {
    // not a JWT we can read
  }
  return Date.now() + 60 * 60 * 1000;
}

async function fetchJson(url: string, init: RequestInit): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) throw new CmsError(`CMS responded ${res.status}`, res.status);
  return res.json();
}

async function login(): Promise<string> {
  const body = await fetchJson(`${baseUrl()}/api/token/generate-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: process.env.CMS_USERNAME, password: process.env.CMS_PASSWORD }),
  }).catch((e) => {
    throw e instanceof CmsError && (e.status === 401 || e.status === 403)
      ? new CmsError('The CMS refused the CRM login. Check CMS_USERNAME and CMS_PASSWORD.', e.status)
      : e;
  });
  const t = body?.result?.token;
  if (!body?.success || typeof t !== 'string') {
    throw new CmsError(body?.message ? `CMS login failed: ${body.message}` : 'CMS login failed. Check CMS_USERNAME and CMS_PASSWORD.');
  }
  token = t;
  tokenExpiresAt = jwtExpiry(t) - 5 * 60 * 1000; // renew five minutes early
  return t;
}

async function getToken(force = false): Promise<string> {
  if (!force && token && Date.now() < tokenExpiresAt) return token;
  if (!loginInFlight) loginInFlight = login().finally(() => (loginInFlight = null));
  return loginInFlight;
}

/** GET a CMS endpoint; logs in again once if the token has expired. Only GET is ever used. */
async function cmsGet(path: string): Promise<any> {
  const call = async (t: string) =>
    fetchJson(`${baseUrl()}/api/${path}`, {
      method: 'GET',
      headers: { Authorization: `JWT-${t}`, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    });
  try {
    return await call(await getToken());
  } catch (e) {
    if (e instanceof CmsError && (e.status === 401 || e.status === 403)) return call(await getToken(true));
    throw e;
  }
}

/** The CMS wraps lists as { result: [...] } or a Spring page { result: { content, last } }. */
function rowsOf(body: any): any[] {
  const r = body?.result;
  if (Array.isArray(r)) return r;
  if (Array.isArray(r?.content)) return r.content;
  return [];
}

// ---------------------------------------------------------------------------------------------
// Shapes returned to the CRM page

export interface CmsPort {
  seq: number | null;
  connectorType: string;
  operational: string;
  busy: boolean;
  preparing: boolean;
  faultCode: string | null;
}

export interface CmsCharger {
  cmsId: number | null;
  cpIdentity: string;
  label: string;
  name: string;
  station: string;
  chargerType: string;
  outputType: string;
  capacityKw: number | null;
  ocppVersion: string;
  ocppStatus: string;
  connected: boolean;
  status: string;
  reportedAt: string | null;
  ports: CmsPort[];
  crmChargerId: string | null;
  crmCustomer: string | null;
}

export interface CmsSession {
  transactionId: number | null;
  bookingId: number | null;
  cpIdentity: string;
  connectorId: number | null;
  station: string;
  startedAt: string | null;
  lastUpdate: string | null;
  soc: number | null;
  kwh: number | null;
  crmChargerId: string | null;
}

export interface CmsAlarm {
  cpIdentity: string;
  connectorId: number | null;
  status: string;
  location: string;
  time: string | null;
  crmChargerId: string | null;
}

export interface CmsOverview {
  configured: boolean;
  source: string;
  fetchedAt: string | null;
  error: string | null;
  summary: { total: number; connected: number; disconnected: number; chargingNow: number; alarms: number };
  chargers: CmsCharger[];
  sessions: CmsSession[];
  alarms: CmsAlarm[];
}

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && !Number.isNaN(Number(v)) ? Number(v) : null);

/** IDs are compared as upper-case letters and digits; a leading "ocppws" (the CMS URL path) is ignored. */
export function idKey(v: unknown): string {
  return str(v).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^OCPPWS/, '');
}

/** "15-Dec-2026 09:30:00" — the date format the CMS expects in query strings. */
function cmsDate(d: Date): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${months[d.getMonth()]}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function mapCharger(r: any): Omit<CmsCharger, 'crmChargerId' | 'crmCustomer'> {
  const ocppStatus = str(r.ocppStatus);
  return {
    cmsId: num(r.chargerId),
    // chargerName is the real charge point ID (it matches cp_identity in sessions). cpIdentity is the
    // OCPP URL path and is shared by many chargers (e.g. "ocppws042500402R02"), so it is only a fallback.
    cpIdentity: str(r.chargerName).trim() || str(r.cpIdentity),
    label: str(r.label),
    name: str(r.label),
    station: str(r.station?.stationname),
    chargerType: str(r.chargerType),
    outputType: str(r.outputType),
    capacityKw: num(r.chargerCapacity),
    ocppVersion: str(r.ocppVersion),
    ocppStatus,
    connected: ocppStatus.toLowerCase() === 'connected',
    status: str(r.status),
    reportedAt: r.reportedTime ? str(r.reportedTime) : null,
    ports: (Array.isArray(r.chargerPort) ? r.chargerPort : []).map((p: any) => ({
      seq: num(p.seqNumber),
      connectorType: str(p.connectorType),
      operational: str(p.operational),
      busy: Boolean(p.isBusy),
      preparing: Boolean(p.preparing),
      faultCode: p.faultedErrorCode ? str(p.faultedErrorCode) : null,
    })),
  };
}

function mapSession(r: any): Omit<CmsSession, 'crmChargerId'> {
  return {
    transactionId: num(r.tranId),
    bookingId: num(r.bookingId),
    cpIdentity: str(r.cp_identity),
    connectorId: num(r.connector_id),
    station: str(r.station),
    startedAt: r.start_time ? str(r.start_time) : null,
    lastUpdate: r.last_update ? str(r.last_update) : null,
    soc: num(r.soc),
    kwh: num(r.unitConsumed),
  };
}

/** Alarm rows come as arrays: [location, chargePointId, connector, status, time]. */
function mapAlarm(r: any): Omit<CmsAlarm, 'crmChargerId'> {
  const a = Array.isArray(r) ? r : [r?.location, r?.cp_identity ?? r?.cpIdentity, r?.connector_id ?? r?.connectorId, r?.status, r?.time];
  return { location: str(a[0]), cpIdentity: str(a[1]), connectorId: num(a[2]), status: str(a[3]), time: a[4] ? str(a[4]) : null };
}

async function allChargerRows(): Promise<any[]> {
  const rows: any[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await cmsGet(`managechargerlist?page=${page}&size=100&searchText=&searchStatus=All`);
    const batch = rowsOf(body);
    rows.push(...batch);
    const r = body?.result;
    if (!batch.length || r?.last === true || !Array.isArray(r?.content)) break;
  }
  return rows;
}

async function liveSessionRows(): Promise<any[]> {
  const to = new Date(Date.now() + 60 * 60 * 1000);
  const from = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000); // a session older than 3 days is not "live"
  const q = `startTime=${encodeURIComponent(cmsDate(from))}&stopTime=${encodeURIComponent(cmsDate(to))}`;
  return rowsOf(await cmsGet(`charging-data?page=0&size=100&status=R&${q}`));
}

async function crmChargerIndex(): Promise<Map<string, { id: string; customer: string | null }>> {
  const { rows } = await pool.query(
    'SELECT ch.id, c.name AS customer FROM chargers ch LEFT JOIN customers c ON c.id = ch.customer_id',
  );
  return new Map(rows.map((r) => [idKey(r.id), { id: r.id, customer: r.customer }]));
}

async function loadOverview(): Promise<CmsOverview> {
  const [chargerRows, sessionRows, alarmBody, crm] = await Promise.all([
    allChargerRows(),
    liveSessionRows(),
    cmsGet('dashboard/getalarm'),
    crmChargerIndex(),
  ]);
  const match = (cp: string) => crm.get(idKey(cp)) ?? null;

  const chargers = chargerRows
    .map(mapCharger)
    .map((c) => {
      const m = match(c.cpIdentity);
      return { ...c, crmChargerId: m?.id ?? null, crmCustomer: m?.customer ?? null };
    })
    .sort((a, b) => Number(b.connected) - Number(a.connected) || a.cpIdentity.localeCompare(b.cpIdentity));
  const sessions = sessionRows.map(mapSession).map((s) => ({ ...s, crmChargerId: match(s.cpIdentity)?.id ?? null }));
  const alarms = rowsOf(alarmBody)
    .map(mapAlarm)
    .map((a) => ({ ...a, crmChargerId: match(a.cpIdentity)?.id ?? null }));

  const connected = chargers.filter((c) => c.connected).length;
  return {
    configured: true,
    source: baseUrl(),
    fetchedAt: new Date().toISOString(),
    error: null,
    summary: { total: chargers.length, connected, disconnected: chargers.length - connected, chargingNow: sessions.length, alarms: alarms.length },
    chargers,
    sessions,
    alarms,
  };
}

// ---------------------------------------------------------------------------------------------
// Cached entry point

const RETRY_AFTER_ERROR_MS = 60_000; // after a failure, wait before calling the CMS (or its login) again

let cached: CmsOverview | null = null;
let cachedAt = 0;
let failure: { at: number; result: CmsOverview } | null = null;
let inFlight: Promise<CmsOverview> | null = null;

const empty = (configured: boolean, error: string | null): CmsOverview => ({
  configured,
  source: baseUrl(),
  fetchedAt: null,
  error,
  summary: { total: 0, connected: 0, disconnected: 0, chargingNow: 0, alarms: 0 },
  chargers: [],
  sessions: [],
  alarms: [],
});

/**
 * Live CMS data, at most CACHE_MS old. If the CMS can't be reached, the last good data is returned
 * with `error` set, so the page keeps showing something and says it may be out of date.
 */
export async function getCmsOverview(): Promise<CmsOverview> {
  if (!cmsConfigured()) return empty(false, null);
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
  if (failure && Date.now() - failure.at < RETRY_AFTER_ERROR_MS) return failure.result;
  if (!inFlight) {
    inFlight = loadOverview()
      .then((o) => {
        cached = o;
        cachedAt = Date.now();
        failure = null;
        return o;
      })
      .catch((e) => {
        const message =
          e instanceof CmsError ? e.message : e?.name === 'TimeoutError' ? 'The CMS did not respond in time.' : 'Could not reach the CMS.';
        // eslint-disable-next-line no-console
        console.error('[cms] overview failed:', e instanceof Error ? e.message : e);
        const result = cached ? { ...cached, error: message } : empty(true, message);
        failure = { at: Date.now(), result };
        return result;
      })
      .finally(() => (inFlight = null));
  }
  return inFlight;
}
