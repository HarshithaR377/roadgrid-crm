import { pool } from '../config/db';
import { warrantyInfo } from '../utils/domain';
import type { WarrantyRecord } from '../types';

export async function getWarrantyRecords(): Promise<WarrantyRecord[]> {
  const { rows } = await pool.query(`SELECT id, customer_id, model, warranty_start, warranty_end FROM chargers ORDER BY warranty_end`);
  return rows.map((ch) => {
    const w = warrantyInfo(ch.warranty_end);
    return {
      chargerId: ch.id,
      customerId: ch.customer_id,
      model: ch.model,
      warrantyStart: new Date(ch.warranty_start).toISOString(),
      warrantyEnd: new Date(ch.warranty_end).toISOString(),
      status: w.status,
      daysLeft: w.daysLeft,
    };
  });
}
