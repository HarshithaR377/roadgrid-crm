import { pool, withTransaction } from '../config/db';
import { ApiError } from '../utils/ApiError';
import type { Charger, WarrantyBasis } from '../types';
import { computeWarranty, toYmd } from '../utils/warranty';
import { paged, type ListQuery, type Paged } from '../utils/listQuery';

function mapRow(row: any): Charger {
  return {
    id: row.id,
    model: row.model,
    type: row.type,
    power: row.power,
    installDate: new Date(row.install_date).toISOString(),
    warrantyStart: new Date(row.warranty_start).toISOString(),
    warrantyEnd: new Date(row.warranty_end).toISOString(),
    invoiceDate: row.invoice_date ? new Date(row.invoice_date).toISOString() : null,
    warrantyBasis: row.warranty_basis ?? 'installation',
    warrantyYears: row.warranty_years ?? null,
    firmware: row.firmware ?? '',
    status: row.status,
    lastMaintenance: row.last_maintenance ? new Date(row.last_maintenance).toISOString() : '',
    customerId: row.customer_id,
    location: row.location,
    address: row.address ?? row.location,
    replacedFromSerial: row.replaced_from_serial,
    replacedBySerial: row.replaced_by_serial ?? null,
  };
}

/** The unit that replaced `ch` (newest, in case of a chain of corrections). */
const REPLACED_BY_SQL = `(SELECT r.id FROM chargers r WHERE r.replaced_from_serial = ch.id ORDER BY r.created_at DESC LIMIT 1) AS replaced_by_serial`;

/** Public sortBy names for GET /chargers → fixed SQL expressions. */
export const CHARGER_SORTS: Record<string, string> = {
  id: 'ch.id',
  model: 'ch.model',
  type: 'ch.type',
  status: 'ch.status',
  customer: 'c.name',
  location: 'ch.location',
  firmware: 'ch.firmware',
  installDate: 'ch.install_date',
  warrantyEnd: 'ch.warranty_end',
  lastMaintenance: 'ch.last_maintenance',
};
export const CHARGER_SORT_DEFAULTS = { sortBy: 'id', sortDir: 'asc' as const, tieBreaker: 'ch.id' };

export interface ChargerFilters {
  q?: string;
  status?: Charger['status'];
  customerId?: string;
}

/** Filtered, sorted page of chargers. `q` matches serial, model, location, address or customer name. */
export async function getChargersPage(filters: ChargerFilters, list: ListQuery): Promise<Paged<Charger>> {
  const { where, values } = chargerWhere(filters);
  const from = `FROM chargers ch LEFT JOIN customers c ON c.id = ch.customer_id ${where}`;
  const [count, rows] = await Promise.all([
    pool.query(`SELECT count(*)::int AS n ${from}`, values),
    pool.query(`SELECT ch.*, ${REPLACED_BY_SQL} ${from} ORDER BY ${list.orderSql} ${list.limitSql}`, values),
  ]);
  return paged(rows.rows.map(mapRow), count.rows[0].n, list);
}

/** WHERE clause for the charger list filters; expects `chargers ch` joined with `customers c`. Also used by exports. */
export function chargerWhere(filters: ChargerFilters): { where: string; values: any[] } {
  const clauses: string[] = [];
  const values: any[] = [];
  if (filters.customerId) { values.push(filters.customerId); clauses.push(`ch.customer_id = $${values.length}`); }
  if (filters.status) { values.push(filters.status); clauses.push(`ch.status = $${values.length}`); }
  const q = filters.q?.trim();
  if (q) {
    values.push(`%${q}%`);
    const i = values.length;
    clauses.push(`(ch.id ILIKE $${i} OR ch.model ILIKE $${i} OR ch.location ILIKE $${i} OR COALESCE(ch.address,'') ILIKE $${i} OR c.name ILIKE $${i})`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export async function getChargerById(id: string): Promise<Charger> {
  const { rows } = await pool.query(`SELECT ch.*, ${REPLACED_BY_SQL} FROM chargers ch WHERE ch.id = $1`, [id]);
  if (!rows[0]) throw ApiError.notFound(`Charger ${id} not found`);
  return mapRow(rows[0]);
}

export interface CreateChargerInput {
  id: string;
  model: string;
  type: 'AC' | 'DC';
  power: string;
  installDate: string;
  /** Ignored when warrantyYears is set: the dates are then worked out from the basis and period. */
  warrantyStart?: string;
  warrantyEnd?: string;
  invoiceDate?: string | null;
  warrantyBasis?: WarrantyBasis;
  /** null = custom dates entered by hand. */
  warrantyYears?: number | null;
  /** Optional; empty when unknown. */
  firmware?: string;
  status?: Charger['status'];
  lastMaintenance?: string | null;
  customerId: string;
  location: string;
  address?: string;
  replacedFromSerial?: string | null;
}

async function assertCustomerExists(customerId: string) {
  const { rows } = await pool.query(`SELECT 1 FROM customers WHERE id = $1`, [customerId]);
  if (!rows[0]) throw ApiError.badRequest(`Customer ${customerId} does not exist`);
}

export async function createCharger(input: CreateChargerInput): Promise<Charger> {
  const dup = await pool.query(`SELECT 1 FROM chargers WHERE id = $1`, [input.id]);
  if (dup.rows[0]) throw ApiError.conflict(`A charger with serial ${input.id} already exists`);
  await assertCustomerExists(input.customerId);
  const w = resolveWarranty({
    warrantyBasis: input.warrantyBasis ?? 'installation',
    warrantyYears: input.warrantyYears ?? null,
    invoiceDate: input.invoiceDate ? toYmd(input.invoiceDate) : null,
    installDate: toYmd(input.installDate),
    warrantyStart: input.warrantyStart,
    warrantyEnd: input.warrantyEnd,
  });
  await pool.query(
    `INSERT INTO chargers
      (id, model, type, power, install_date, warranty_start, warranty_end, invoice_date, warranty_basis, warranty_years,
       firmware, status, last_maintenance, customer_id, location, address, replaced_from_serial)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::charger_status,'Online'),$13,$14,$15,$16,$17)`,
    [
      input.id, input.model, input.type, input.power, toYmd(input.installDate), w.warrantyStart, w.warrantyEnd,
      w.invoiceDate, w.warrantyBasis, w.warrantyYears, input.firmware ?? '', input.status ?? null, input.lastMaintenance ?? null,
      input.customerId, input.location, input.address ?? input.location, input.replacedFromSerial ?? null,
    ],
  );
  return getChargerById(input.id);
}

export async function updateCharger(id: string, patch: Partial<CreateChargerInput>): Promise<Charger> {
  const current = await getChargerById(id);
  // Work the warranty out again from whatever terms the row will have after this update.
  const raw = await pool.query(
    `SELECT to_char(install_date, 'YYYY-MM-DD') AS install_ymd, to_char(invoice_date, 'YYYY-MM-DD') AS invoice_ymd,
            to_char(warranty_start, 'YYYY-MM-DD') AS start_ymd, to_char(warranty_end, 'YYYY-MM-DD') AS end_ymd
     FROM chargers WHERE id = $1`,
    [id],
  );
  const r = raw.rows[0];
  const w = resolveWarranty({
    warrantyBasis: patch.warrantyBasis ?? current.warrantyBasis,
    warrantyYears: patch.warrantyYears !== undefined ? patch.warrantyYears : current.warrantyYears,
    invoiceDate: patch.invoiceDate !== undefined ? (patch.invoiceDate ? toYmd(patch.invoiceDate) : null) : r.invoice_ymd,
    installDate: patch.installDate ? toYmd(patch.installDate) : r.install_ymd,
    warrantyStart: patch.warrantyStart ?? r.start_ymd,
    warrantyEnd: patch.warrantyEnd ?? r.end_ymd,
  });
  patch = {
    ...patch,
    warrantyStart: w.warrantyStart,
    warrantyEnd: w.warrantyEnd,
    invoiceDate: w.invoiceDate,
    warrantyBasis: w.warrantyBasis,
    warrantyYears: w.warrantyYears,
  };
  if (patch.installDate) patch.installDate = toYmd(patch.installDate);
  if (patch.customerId && patch.customerId !== current.customerId) await assertCustomerExists(patch.customerId);
  // 'Replaced' is only set by POST /chargers/:id/replace, and a replaced unit stays replaced.
  if (patch.status !== undefined && patch.status !== current.status) {
    if (current.status === 'Replaced') throw ApiError.conflict(`Charger ${id} was replaced${current.replacedBySerial ? ` by ${current.replacedBySerial}` : ''}; its status can't be changed`);
    if (patch.status === 'Replaced') throw ApiError.badRequest('Use "Replace charger" to mark a charger as replaced');
  }
  const colMap: Record<string, string> = {
    model: 'model', type: 'type', power: 'power', installDate: 'install_date',
    warrantyStart: 'warranty_start', warrantyEnd: 'warranty_end', invoiceDate: 'invoice_date',
    warrantyBasis: 'warranty_basis', warrantyYears: 'warranty_years', firmware: 'firmware',
    status: 'status', lastMaintenance: 'last_maintenance', customerId: 'customer_id', location: 'location',
    address: 'address', replacedFromSerial: 'replaced_from_serial',
  };
  const sets: string[] = [];
  const values: any[] = [];
  Object.entries(colMap).forEach(([key, col]) => {
    const val = (patch as any)[key];
    if (val !== undefined) {
      values.push(val);
      sets.push(`${col} = $${values.length}`);
    }
  });
  if (sets.length) {
    values.push(id);
    await pool.query(`UPDATE chargers SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
  }
  return getChargerById(id);
}

interface WarrantyInput {
  warrantyBasis: WarrantyBasis;
  warrantyYears: number | null;
  invoiceDate: string | null;
  installDate: string;
  warrantyStart?: string;
  warrantyEnd?: string;
}

/**
 * The warranty columns to store. With a period (warrantyYears) the start is the invoice or installation
 * date and the end is start + period; without one, the hand-entered start and end are kept.
 */
function resolveWarranty(t: WarrantyInput) {
  if (t.warrantyBasis === 'invoice' && !t.invoiceDate) {
    throw ApiError.badRequest('Enter the invoice date, or start the warranty from the installation date');
  }
  const computed = computeWarranty(t);
  if (computed) return { ...computed, warrantyBasis: t.warrantyBasis, warrantyYears: t.warrantyYears, invoiceDate: t.invoiceDate };
  if (!t.warrantyStart || !t.warrantyEnd) throw ApiError.badRequest('Choose a warranty period, or enter the warranty start and end dates');
  const warrantyStart = toYmd(t.warrantyStart);
  const warrantyEnd = toYmd(t.warrantyEnd);
  if (warrantyEnd < warrantyStart) throw ApiError.badRequest('Warranty end must be on or after warranty start');
  return { warrantyStart, warrantyEnd, warrantyBasis: t.warrantyBasis, warrantyYears: null, invoiceDate: t.invoiceDate };
}

/**
 * Deletes a charger only when no ticket, service record or replacement link points at it.
 * Those references are ON DELETE SET NULL, so deleting would quietly detach the history.
 */
export async function deleteCharger(id: string): Promise<void> {
  await getChargerById(id); // 404 if missing
  const { rows } = await pool.query(
    `SELECT
       (SELECT count(*) FROM tickets WHERE charger_id = $1)::int AS tickets,
       (SELECT count(*) FROM service_history WHERE charger_id = $1)::int AS services,
       (SELECT count(*) FROM chargers WHERE replaced_from_serial = $1)::int AS replacements`,
    [id],
  );
  const { tickets, services, replacements } = rows[0];
  if (tickets || services || replacements) {
    const parts = [
      tickets ? `${tickets} ticket(s)` : null,
      services ? `${services} service record(s)` : null,
      replacements ? 'a replacement charger linked to it' : null,
    ].filter(Boolean);
    throw ApiError.conflict(`Cannot delete charger ${id}: it has ${parts.join(', ')}.`);
  }
  await pool.query(`DELETE FROM chargers WHERE id = $1`, [id]);
}

// ===================== Replacement =====================

export interface ReplaceChargerInput {
  newSerial: string;
  model?: string;
  type?: 'AC' | 'DC';
  power?: string;
  firmware?: string;
  /** YYYY-MM-DD; defaults to today. */
  installDate?: string;
  reason: string;
}

export interface ReplaceChargerResult {
  oldCharger: Charger;
  newCharger: Charger;
  /** Raw rows before/after, for the audit log. */
  rows: { oldBefore: Record<string, unknown>; oldAfter: Record<string, unknown>; created: Record<string, unknown> };
}

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Swaps a faulty unit for a new one at the same site, in one transaction:
 *  - the new charger gets the old one's customer, location and address, status Online, and
 *    replaced_from_serial = old serial; model / type / power / firmware default to the old unit's;
 *  - the old charger keeps its row and ticket history and becomes status 'Replaced'.
 *
 * Warranty: the replacement carries over the REMAINING warranty of the unit it replaces — it is
 * covered from its install date until the old unit's warranty end date (a swap does not start a new
 * warranty period). If the old warranty had already ended, the new unit starts out of warranty
 * (warranty end = install date); edit the charger afterwards if a fresh warranty was agreed.
 */
export async function replaceCharger(oldId: string, input: ReplaceChargerInput): Promise<ReplaceChargerResult> {
  const installDate = input.installDate ?? todayYmd();
  const rows = await withTransaction(async (client) => {
    const old = await client.query(`SELECT to_jsonb(ch) AS row FROM chargers ch WHERE ch.id = $1 FOR UPDATE`, [oldId]);
    const oldBefore = old.rows[0]?.row as Record<string, any> | undefined;
    if (!oldBefore) throw ApiError.notFound(`Charger ${oldId} not found`);
    if (oldBefore.status === 'Replaced') throw ApiError.conflict(`Charger ${oldId} has already been replaced`);
    if (input.newSerial === oldId) throw ApiError.badRequest('The new serial number must be different from the old one');
    const dup = await client.query(`SELECT 1 FROM chargers WHERE id = $1`, [input.newSerial]);
    if (dup.rows[0]) throw ApiError.conflict(`A charger with serial ${input.newSerial} already exists`);
    if (installDate < String(oldBefore.install_date)) {
      throw ApiError.badRequest(`Install date can't be before the old unit's install date (${oldBefore.install_date})`);
    }

    const created = await client.query(
      `INSERT INTO chargers
         (id, model, type, power, install_date, warranty_start, warranty_end, firmware, status,
          last_maintenance, customer_id, location, address, replaced_from_serial)
       VALUES ($1, $2, $3, $4, $5::date, $5::date, GREATEST($6::date, $5::date), $7, 'Online', NULL, $8, $9, $10, $11)
       RETURNING to_jsonb(chargers.*) AS row`,
      [
        input.newSerial,
        input.model ?? oldBefore.model,
        input.type ?? oldBefore.type,
        input.power ?? oldBefore.power,
        installDate,
        oldBefore.warranty_end,
        input.firmware ?? oldBefore.firmware,
        oldBefore.customer_id,
        oldBefore.location,
        oldBefore.address,
        oldId,
      ],
    );
    const oldAfter = await client.query(
      `UPDATE chargers SET status = 'Replaced', updated_at = now() WHERE id = $1 RETURNING to_jsonb(chargers.*) AS row`,
      [oldId],
    );
    return { oldBefore, oldAfter: oldAfter.rows[0].row, created: created.rows[0].row };
  });
  const [oldCharger, newCharger] = await Promise.all([getChargerById(oldId), getChargerById(input.newSerial)]);
  return { oldCharger, newCharger, rows };
}
