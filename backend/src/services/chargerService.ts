import { pool } from '../config/db';
import { ApiError } from '../utils/ApiError';
import type { Charger } from '../types';

function mapRow(row: any): Charger {
  return {
    id: row.id,
    model: row.model,
    type: row.type,
    power: row.power,
    installDate: new Date(row.install_date).toISOString(),
    warrantyStart: new Date(row.warranty_start).toISOString(),
    warrantyEnd: new Date(row.warranty_end).toISOString(),
    firmware: row.firmware,
    status: row.status,
    lastMaintenance: row.last_maintenance ? new Date(row.last_maintenance).toISOString() : '',
    customerId: row.customer_id,
    location: row.location,
    address: row.address ?? row.location,
    replacedFromSerial: row.replaced_from_serial,
  };
}

export async function getChargers(): Promise<Charger[]> {
  const { rows } = await pool.query(`SELECT * FROM chargers ORDER BY id`);
  return rows.map(mapRow);
}

export async function getChargerById(id: string): Promise<Charger> {
  const { rows } = await pool.query(`SELECT * FROM chargers WHERE id = $1`, [id]);
  if (!rows[0]) throw ApiError.notFound(`Charger ${id} not found`);
  return mapRow(rows[0]);
}

export async function getChargersByCustomer(customerId: string): Promise<Charger[]> {
  const { rows } = await pool.query(`SELECT * FROM chargers WHERE customer_id = $1 ORDER BY id`, [customerId]);
  return rows.map(mapRow);
}

export interface CreateChargerInput {
  id: string;
  model: string;
  type: 'AC' | 'DC';
  power: string;
  installDate: string;
  warrantyStart: string;
  warrantyEnd: string;
  firmware: string;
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
  await pool.query(
    `INSERT INTO chargers
      (id, model, type, power, install_date, warranty_start, warranty_end, firmware, status, last_maintenance, customer_id, location, address, replaced_from_serial)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::charger_status,'Online'),$10,$11,$12,$13,$14)`,
    [
      input.id, input.model, input.type, input.power, input.installDate, input.warrantyStart,
      input.warrantyEnd, input.firmware, input.status ?? null, input.lastMaintenance ?? null,
      input.customerId, input.location, input.address ?? input.location, input.replacedFromSerial ?? null,
    ],
  );
  return getChargerById(input.id);
}

export async function updateCharger(id: string, patch: Partial<CreateChargerInput>): Promise<Charger> {
  const current = await getChargerById(id);
  // Check the warranty window using whichever dates the row will have after this update.
  const start = patch.warrantyStart ?? current.warrantyStart;
  const end = patch.warrantyEnd ?? current.warrantyEnd;
  if (Date.parse(end) < Date.parse(start)) throw ApiError.badRequest('Warranty end must be on or after warranty start');
  if (patch.customerId && patch.customerId !== current.customerId) await assertCustomerExists(patch.customerId);
  const colMap: Record<string, string> = {
    model: 'model', type: 'type', power: 'power', installDate: 'install_date',
    warrantyStart: 'warranty_start', warrantyEnd: 'warranty_end', firmware: 'firmware',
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
