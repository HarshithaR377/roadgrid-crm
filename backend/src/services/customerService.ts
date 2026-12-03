import { pool } from '../config/db';
import { ApiError } from '../utils/ApiError';
import { warrantyInfo } from '../utils/domain';
import type { Customer } from '../types';
import { paged, type ListQuery, type Paged } from '../utils/listQuery';

// One query computes every denormalized field (chargerIds, activeTickets,
// warrantyStatus, lastServiceDate) the frontend expects on a Customer —
// equivalent to what recomputeDerivedFields() did in the mock db.
const CUSTOMER_SELECT = `
  SELECT
    c.id, c.name, c.company, c.phone, c.email, c.location,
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
    where: `WHERE (c.name ILIKE $1 OR c.company ILIKE $1 OR c.location ILIKE $1 OR c.phone ILIKE $1 OR c.email ILIKE $1 OR c.id ILIKE $1)`,
    values: [`%${q}%`],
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

export async function createCustomer(input: CreateCustomerInput): Promise<Customer> {
  const id = input.id ?? (await nextCustomerId());
  await pool.query(
    `INSERT INTO customers (id, name, company, phone, email, location) VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, input.name, input.company, input.phone, input.email, input.location],
  );
  return getCustomerById(id);
}

export async function updateCustomer(id: string, patch: Partial<CreateCustomerInput>): Promise<Customer> {
  await getCustomerById(id); // 404 if missing
  const fields = ['name', 'company', 'phone', 'email', 'location'] as const;
  const sets: string[] = [];
  const values: any[] = [];
  fields.forEach((f) => {
    if (patch[f] !== undefined) {
      values.push(patch[f]);
      sets.push(`${f} = $${values.length}`);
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
