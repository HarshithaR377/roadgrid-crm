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
  id: string;
  name: string;
  empId: string;
  location: string;
  specialization: Engineer['specialization'];
  status?: Engineer['status'];
  phone: string;
}

export async function createEngineer(input: CreateEngineerInput): Promise<Engineer> {
  await pool.query(
    `INSERT INTO engineers (id, name, emp_id, location, specialization, status, phone)
     VALUES ($1,$2,$3,$4,$5,COALESCE($6,'Available'),$7)`,
    [input.id, input.name, input.empId, input.location, input.specialization, input.status ?? null, input.phone],
  );
  return getEngineerById(input.id);
}

export async function updateEngineerStatus(id: string, status: Engineer['status']): Promise<Engineer> {
  await getEngineerById(id);
  await pool.query(`UPDATE engineers SET status = $1 WHERE id = $2`, [status, id]);
  return getEngineerById(id);
}
