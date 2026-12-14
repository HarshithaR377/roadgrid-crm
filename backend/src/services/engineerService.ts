import { pool } from '../config/db';
import { ApiError } from '../utils/ApiError';
import type { Engineer } from '../types';

const ENGINEER_SELECT = `
  SELECT
    e.id, e.name, e.emp_id, e.location, e.specialization, e.status, e.phone,
    COALESCE(t.open_tickets, 0)::int AS open_tickets,
    COALESCE(t.total_tickets, 0)::int AS total_tickets
  FROM engineers e
  LEFT JOIN (
    SELECT
      assigned_engineer_id,
      count(*) FILTER (WHERE status NOT IN ('Resolved', 'Closed')) AS open_tickets,
      count(*) AS total_tickets
    FROM tickets WHERE assigned_engineer_id IS NOT NULL GROUP BY assigned_engineer_id
  ) t ON t.assigned_engineer_id = e.id
`;

function mapRow(row: any): Engineer {
  return {
    id: row.id,
    name: row.name,
    empId: row.emp_id,
    location: row.location,
    specialization: row.specialization,
    status: row.status,
    phone: row.phone,
    openTicketsCount: row.open_tickets,
    totalTickets: row.total_tickets,
  };
}

export async function getEngineers(): Promise<Engineer[]> {
  const { rows } = await pool.query(`${ENGINEER_SELECT} ORDER BY e.name`);
  return rows.map(mapRow);
}

export async function getEngineerById(id: string): Promise<Engineer> {
  const { rows } = await pool.query(`${ENGINEER_SELECT} WHERE e.id = $1`, [id]);
  if (!rows[0]) throw ApiError.notFound(`Engineer ${id} not found`);
  return mapRow(rows[0]);
}

export interface CreateEngineerInput {
  id?: string;
  name: string;
  empId: string;
  location: string;
  specialization?: Engineer['specialization'];
  status?: Engineer['status'];
  phone: string;
}

async function nextEngineerId(): Promise<string> {
  const { rows } = await pool.query(
    `SELECT COALESCE(max(substring(id FROM '^ENG-([0-9]+)$')::int), 0) + 1 AS n FROM engineers`,
  );
  return `ENG-${String(rows[0].n).padStart(3, '0')}`;
}

async function assertEmpIdFree(empId: string, exceptId?: string) {
  const { rows } = await pool.query(`SELECT id FROM engineers WHERE emp_id = $1 AND id IS DISTINCT FROM $2`, [empId, exceptId ?? null]);
  if (rows[0]) throw ApiError.conflict(`Employee ID ${empId} is already used by engineer ${rows[0].id}`);
}

export async function createEngineer(input: CreateEngineerInput): Promise<Engineer> {
  const id = input.id ?? (await nextEngineerId());
  const dup = await pool.query(`SELECT 1 FROM engineers WHERE id = $1`, [id]);
  if (dup.rows[0]) throw ApiError.conflict(`An engineer with id ${id} already exists`);
  await assertEmpIdFree(input.empId);
  await pool.query(
    `INSERT INTO engineers (id, name, emp_id, location, specialization, status, phone)
     VALUES ($1,$2,$3,$4,$5,COALESCE($6::engineer_availability,'Available'),$7)`,
    [id, input.name, input.empId, input.location, input.specialization ?? null, input.status ?? null, input.phone],
  );
  return getEngineerById(id);
}

export async function updateEngineer(id: string, patch: Partial<Omit<CreateEngineerInput, 'id'>>): Promise<Engineer> {
  await getEngineerById(id); // 404 if missing
  if (patch.empId) await assertEmpIdFree(patch.empId, id);
  const colMap: Record<string, string> = {
    name: 'name', empId: 'emp_id', location: 'location', specialization: 'specialization', status: 'status', phone: 'phone',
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
    await pool.query(`UPDATE engineers SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
  }
  return getEngineerById(id);
}

export async function updateEngineerStatus(id: string, status: Engineer['status']): Promise<Engineer> {
  await getEngineerById(id);
  await pool.query(`UPDATE engineers SET status = $1 WHERE id = $2`, [status, id]);
  return getEngineerById(id);
}

/**
 * Deletes an engineer only when no ticket, assignment, service record or login points at them.
 * Those links are ON DELETE SET NULL / CASCADE, so deleting would silently lose who did the work.
 */
export async function deleteEngineer(id: string): Promise<void> {
  await getEngineerById(id); // 404 if missing
  const { rows } = await pool.query(
    `SELECT
       (SELECT count(*) FROM tickets WHERE assigned_engineer_id = $1)::int AS tickets,
       (SELECT count(*) FROM ticket_assignments WHERE engineer_id = $1)::int AS assignments,
       (SELECT count(*) FROM service_history WHERE engineer_id = $1)::int AS services,
       (SELECT count(*) FROM users WHERE engineer_id = $1)::int AS logins`,
    [id],
  );
  const { tickets, assignments, services, logins } = rows[0];
  if (tickets || assignments || services || logins) {
    const parts = [
      tickets ? `${tickets} assigned ticket(s)` : null,
      !tickets && assignments ? 'past ticket assignments' : null,
      services ? `${services} service record(s)` : null,
      logins ? 'a linked user login (unlink or deactivate it in Settings → Users first)' : null,
    ].filter(Boolean);
    throw ApiError.conflict(`Cannot delete engineer ${id}: they have ${parts.join(', ')}. Set them to Busy instead.`);
  }
  await pool.query(`DELETE FROM engineers WHERE id = $1`, [id]);
}
