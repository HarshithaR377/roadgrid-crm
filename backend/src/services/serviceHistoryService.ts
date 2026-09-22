import { pool } from '../config/db';
import type { ServiceHistoryRecord } from '../types';

export async function getServiceHistory(): Promise<ServiceHistoryRecord[]> {
  const { rows } = await pool.query(
    `SELECT ticket_id, customer_id, charger_id, category, engineer_id, diagnosis, action_taken, service_date
     FROM service_history ORDER BY service_date DESC`,
  );
  return rows.map((r) => ({
    ticketId: r.ticket_id,
    customerId: r.customer_id,
    chargerId: r.charger_id,
    category: r.category,
    engineerId: r.engineer_id,
    diagnosis: r.diagnosis,
    actionTaken: r.action_taken,
    date: new Date(r.service_date).toISOString(),
  }));
}
