import { pool } from '../config/db';
import { ApiError } from '../utils/ApiError';
import { warrantyInfo } from '../utils/domain';
import type { Customer, CustomerType } from '../types';
import { paged, type ListQuery, type Paged } from '../utils/listQuery';

// One query computes every denormalized field (chargerIds, activeTickets,
// warrantyStatus, lastServiceDate) the frontend expects on a Customer —
// equivalent to what recomputeDerivedFields() did in the mock db.
const CUSTOMER_SELECT = `
  SELECT
    c.id, c.name, c.company, c.phone, c.email, c.location, c.customer_type, c.vehicle_make, c.vehicle_model,
    COALESCE(ch.charger_ids, '{}') AS charger_ids,
    COALESCE(ch.warranty_ends, '{}') AS warranty_ends,
    COALESCE(t.active_tickets, 0)::int AS active_tickets,
    t.last_service_date
  FROM customers c
  LEFT JOIN (
    SELECT customer_id, array_agg(id ORDER BY id) AS charger_ids, array_agg(warranty_end) AS warranty_ends
    FROM chargers GROUP BY customer_id
  ) ch ON ch.customer_id = c.id
  LEFT JOIN (
    SELECT
      customer_id,
      count(*) FILTER (WHERE status NOT IN ('Resolved', 'Closed')) AS active_tickets,
      max(created_date) FILTER (WHERE status IN ('Resolved', 'Closed')) AS last_service_date
    FROM tickets GROUP BY customer_id
  ) t ON t.customer_id = c.id
`;

function mapRow(row: any): Customer {
  const warrantyEnds: string[] = row.warranty_ends ?? [];
  let worst: Customer['warrantyStatus'] = warrantyEnds.length ? 'Active' : 'N/A';
  for (const end of warrantyEnds) {
    const w = warrantyInfo(end);
    if (w.status === 'Expired') { worst = 'Expired'; break; }
    if (w.status === 'Expiring Soon' && (worst as string) !== 'Expired') worst = 'Expiring Soon';
  }
  return {
    id: row.id,
    name: row.name,
    company: row.company,
    phone: row.phone,
    email: row.email,
    location: row.location,
    customerType: row.customer_type ?? 'Individual',
    vehicleMake: row.vehicle_make ?? '',
    vehicleModel: row.vehicle_model ?? '',
    chargerIds: row.charger_ids ?? [],
    activeTickets: row.active_tickets ?? 0,
    warrantyStatus: worst,
    lastServiceDate: row.last_service_date ? new Date(row.last_service_date).toISOString() : null,
  };
}

/** Public sortBy names for GET /customers → fixed SQL (output-column names of CUSTOMER_SELECT or c.* columns). */
export const CUSTOMER_SORTS: Record<string, string> = {
  id: 'c.id',
  name: 'c.name',
  company: 'c.company',
  location: 'c.location',
  activeTickets: 'active_tickets',
  lastService: 'last_service_date',
};
export const CUSTOMER_SORT_DEFAULTS = { sortBy: 'name', sortDir: 'asc' as const, tieBreaker: 'c.id' };

/** WHERE clause for the customer search; expects `customers c`. Also used by exports. */
export function customerWhere(filters: { q?: string }): { where: string; values: any[] } {
  const q = filters.q?.trim();
  if (!q) return { where: '', values: [] };
  return {
    where: `WHERE (c.name ILIKE $1 OR c.company ILIKE $1 OR c.location ILIKE $1 OR c.phone ILIKE $1 OR c.email ILIKE $1 OR c.id ILIKE $1
              OR c.vehicle_make ILIKE $1 OR c.vehicle_model ILIKE $1
              OR ($2 <> '' AND regexp_replace(c.phone, '\\D', '', 'g') LIKE '%' || $2 || '%'))`,
    // Digits-only match too, so "98450 11223", "+919845011223" and "9845011223" all find the same customer.
    values: [`%${q}%`, q.replace(/\D/g, '').length >= 4 ? q.replace(/\D/g, '').slice(-10) : ''],
  };
}

/** Filtered, sorted page of customers. `q` matches name, company, location, phone, email or id. */
export async function getCustomersPage(filters: { q?: string }, list: ListQuery): Promise<Paged<Customer>> {
  const { where, values } = customerWhere(filters);
  const [count, rows] = await Promise.all([
    pool.query(`SELECT count(*)::int AS n FROM customers c ${where}`, values),
    pool.query(`${CUSTOMER_SELECT} ${where} ORDER BY ${list.orderSql} ${list.limitSql}`, values),
  ]);
  return paged(rows.rows.map(mapRow), count.rows[0].n, list);
}

/** Rows of the customer list query (with derived fields), for exports. */
export async function getCustomerRows(where: string, values: any[], orderSql: string, limitSql: string): Promise<Customer[]> {
  const { rows } = await pool.query(`${CUSTOMER_SELECT} ${where} ORDER BY ${orderSql} ${limitSql}`, values);
  return rows.map(mapRow);
}

export async function getCustomerById(id: string): Promise<Customer> {
  const { rows } = await pool.query(`${CUSTOMER_SELECT} WHERE c.id = $1`, [id]);
  if (!rows[0]) throw ApiError.notFound(`Customer ${id} not found`);
  return mapRow(rows[0]);
}

export interface CreateCustomerInput {
  id?: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
  customerType?: CustomerType;
  vehicleMake?: string;
  vehicleModel?: string;
}

/** Last 10 digits of a phone number, so +91 / 0 prefixes and spaces don't hide a duplicate. */
export function phoneKey(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

const PHONE_KEY_SQL = `right(regexp_replace(phone, '\\D', '', 'g'), 10)`;

/**
 * An existing customer with the same phone number (last 10 digits) or email, if any.
 * Used to stop the same customer being added twice; add more chargers to the existing customer instead.
 */
export async function findDuplicateCustomer(
  input: { phone?: string; email?: string },
  exceptId?: string,
): Promise<{ id: string; name: string; field: 'phone' | 'email' } | null> {
  const key = input.phone ? phoneKey(input.phone) : '';
  const email = input.email?.trim().toLowerCase() ?? '';
  const phoneParam = key.length >= 6 ? key : '';
  if (!phoneParam && !email) return null;
  const { rows } = await pool.query(
    `SELECT id, name, CASE WHEN $1 <> '' AND ${PHONE_KEY_SQL} = $1 THEN 'phone' ELSE 'email' END AS field
     FROM customers
     WHERE id IS DISTINCT FROM $3
       AND (($1 <> '' AND ${PHONE_KEY_SQL} = $1) OR ($2 <> '' AND lower(email) = $2))
     ORDER BY CASE WHEN $1 <> '' AND ${PHONE_KEY_SQL} = $1 THEN 0 ELSE 1 END, created_at
     LIMIT 1`,
    [phoneParam, email, exceptId ?? null],
  );
  return rows[0] ?? null;
}

async function assertNotDuplicate(input: { phone?: string; email?: string }, exceptId?: string) {
  const dup = await findDuplicateCustomer(input, exceptId);
  if (!dup) return;
  throw new ApiError(
    `A customer with this ${dup.field === 'phone' ? 'phone number' : 'email'} already exists: ${dup.name} (${dup.id}). Add the charger to that customer instead.`,
    409,
    { duplicateOf: dup },
  );
}

async function nextCustomerId(): Promise<string> {
  // Ids of deleted customers are never handed out again (they are still in the audit log), so a new
  // customer can't inherit an old customer's history.
  const { rows } = await pool.query(
    `SELECT COALESCE(max(substring(id FROM '^RG-CUS-([0-9]+)$')::int), 0) + 1 AS n FROM (
       SELECT id FROM customers
       UNION ALL
       SELECT entity_id FROM audit_logs WHERE entity_type = 'customer'
     ) ids`,
  );
  return `RG-CUS-${String(rows[0].n).padStart(4, '0')}`;
}

export async function createCustomer(
  input: CreateCustomerInput,
  opts: { checkDuplicates?: boolean } = {},
): Promise<Customer> {
  if (opts.checkDuplicates !== false) await assertNotDuplicate(input);
  const id = input.id ?? (await nextCustomerId());
  await pool.query(
    `INSERT INTO customers (id, name, company, phone, email, location, customer_type, vehicle_make, vehicle_model)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      id, input.name, input.company ?? '', input.phone, input.email, input.location,
      input.customerType ?? 'Individual', input.vehicleMake ?? '', input.vehicleModel ?? '',
    ],
  );
  return getCustomerById(id);
}

export async function updateCustomer(id: string, patch: Partial<CreateCustomerInput>): Promise<Customer> {
  await getCustomerById(id); // 404 if missing
  if (patch.phone !== undefined || patch.email !== undefined) {
    await assertNotDuplicate({ phone: patch.phone, email: patch.email }, id);
  }
  const fields = ['name', 'company', 'phone', 'email', 'location', 'customerType', 'vehicleMake', 'vehicleModel'] as const;
  const columns: Record<(typeof fields)[number], string> = {
    name: 'name', company: 'company', phone: 'phone', email: 'email', location: 'location',
    customerType: 'customer_type', vehicleMake: 'vehicle_make', vehicleModel: 'vehicle_model',
  };
  const sets: string[] = [];
  const values: any[] = [];
  fields.forEach((f) => {
    if (patch[f] !== undefined) {
      values.push(patch[f]);
      sets.push(`${columns[f]} = $${values.length}`);
    }
  });
  if (sets.length) {
    values.push(id);
    await pool.query(`UPDATE customers SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
  }
  return getCustomerById(id);
}

/**
 * Deletes a customer only when nothing references it. The schema cascades customer deletes to
 * chargers, tickets and service history, so a plain DELETE would silently wipe that history —
 * instead we refuse with a 409 and say what has to be moved or removed first.
 */
export async function deleteCustomer(id: string): Promise<void> {
  await getCustomerById(id); // 404 if missing
  const { rows } = await pool.query(
    `SELECT
       (SELECT count(*) FROM chargers WHERE customer_id = $1)::int AS chargers,
       (SELECT count(*) FROM tickets WHERE customer_id = $1)::int AS tickets`,
    [id],
  );
  const { chargers, tickets } = rows[0];
  if (chargers || tickets) {
    const parts = [chargers ? `${chargers} charger(s)` : null, tickets ? `${tickets} ticket(s)` : null].filter(Boolean);
    throw ApiError.conflict(`Cannot delete customer ${id}: it still has ${parts.join(' and ')}. Delete or move those first.`);
  }
  await pool.query(`DELETE FROM customers WHERE id = $1`, [id]);
}
