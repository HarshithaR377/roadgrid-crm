import { pool, withTransaction } from '../config/db';
import { ApiError } from '../utils/ApiError';
import { warrantyInfo } from '../utils/domain';
import { addYearsYmd } from '../utils/warranty';
import type { WarrantyPaymentStatus, WarrantyRecord, WarrantyTransaction } from '../types';

export async function getWarrantyRecords(): Promise<WarrantyRecord[]> {
  const { rows } = await pool.query(
    `SELECT id, customer_id, model, install_date, invoice_date, warranty_basis, warranty_years, warranty_start, warranty_end
     FROM chargers ORDER BY warranty_end`,
  );
  return rows.map((ch) => {
    const w = warrantyInfo(ch.warranty_end);
    return {
      chargerId: ch.id,
      customerId: ch.customer_id,
      model: ch.model,
      warrantyStart: new Date(ch.warranty_start).toISOString(),
      warrantyEnd: new Date(ch.warranty_end).toISOString(),
      invoiceDate: ch.invoice_date ? new Date(ch.invoice_date).toISOString() : null,
      installDate: new Date(ch.install_date).toISOString(),
      warrantyBasis: ch.warranty_basis,
      warrantyYears: ch.warranty_years,
      status: w.status,
      daysLeft: w.daysLeft,
    };
  });
}

// ===================== Warranty purchases (transactions) =====================

const TXN_SELECT = `
  SELECT t.id::text AS id, t.txn_number, t.charger_id, t.customer_id, t.plan_years, t.amount::float8 AS amount,
         t.payment_mode, t.payment_status, t.payment_ref, to_char(t.purchased_at, 'YYYY-MM-DD') AS purchased_at, t.notes,
         to_char(t.extended_from, 'YYYY-MM-DD') AS extended_from, to_char(t.extended_to, 'YYYY-MM-DD') AS extended_to,
         u.name AS created_by, t.created_at, t.updated_at
  FROM warranty_transactions t LEFT JOIN users u ON u.id = t.created_by`;

function mapTxn(r: any): WarrantyTransaction {
  return {
    id: r.id,
    txnNumber: r.txn_number,
    chargerId: r.charger_id,
    customerId: r.customer_id,
    planYears: r.plan_years,
    amount: r.amount,
    paymentMode: r.payment_mode,
    paymentStatus: r.payment_status,
    paymentRef: r.payment_ref,
    purchasedAt: r.purchased_at,
    notes: r.notes,
    extendedFrom: r.extended_from,
    extendedTo: r.extended_to,
    createdBy: r.created_by,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export async function listWarrantyTransactions(filters: { chargerId?: string; status?: WarrantyPaymentStatus }): Promise<WarrantyTransaction[]> {
  const clauses: string[] = [];
  const values: any[] = [];
  if (filters.chargerId) { values.push(filters.chargerId); clauses.push(`t.charger_id = $${values.length}`); }
  if (filters.status) { values.push(filters.status); clauses.push(`t.payment_status = $${values.length}`); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await pool.query(`${TXN_SELECT} ${where} ORDER BY t.created_at DESC, t.id DESC`, values);
  return rows.map(mapTxn);
}

export async function getWarrantyTransaction(id: string): Promise<WarrantyTransaction> {
  const { rows } = await pool.query(`${TXN_SELECT} WHERE t.id = $1`, [id]);
  if (!rows[0]) throw ApiError.notFound(`Warranty transaction ${id} not found`);
  return mapTxn(rows[0]);
}

export interface WarrantyTxnInput {
  chargerId: string;
  planYears: number;
  amount: number;
  paymentMode: string;
  paymentStatus: WarrantyPaymentStatus;
  paymentRef?: string;
  purchasedAt: string; // YYYY-MM-DD
  notes?: string;
}

/**
 * A Paid purchase extends the charger's warranty once: the new period starts where the current
 * warranty ends (or on the purchase date, if the warranty had already run out). Marking a purchase
 * Refunded afterwards gives back the extension, provided no later change moved the end date.
 */
async function applyExtension(client: import('pg').PoolClient, txnId: string) {
  const { rows } = await client.query(
    `SELECT t.charger_id, t.plan_years, t.payment_status, to_char(t.purchased_at, 'YYYY-MM-DD') AS purchased_at,
            to_char(t.extended_from, 'YYYY-MM-DD') AS extended_from, to_char(t.extended_to, 'YYYY-MM-DD') AS extended_to,
            to_char(ch.warranty_end, 'YYYY-MM-DD') AS warranty_end
     FROM warranty_transactions t JOIN chargers ch ON ch.id = t.charger_id WHERE t.id = $1 FOR UPDATE OF t, ch`,
    [txnId],
  );
  const r = rows[0];
  if (!r) return;
  if (r.payment_status === 'Paid' && !r.extended_to) {
    const from = r.warranty_end >= r.purchased_at ? r.warranty_end : r.purchased_at;
    const to = addYearsYmd(from, r.plan_years);
    await client.query(`UPDATE chargers SET warranty_end = $1, warranty_years = NULL WHERE id = $2`, [to, r.charger_id]);
    await client.query(`UPDATE warranty_transactions SET extended_from = $1, extended_to = $2 WHERE id = $3`, [r.warranty_end, to, txnId]);
  } else if (r.payment_status === 'Refunded' && r.extended_to && r.warranty_end === r.extended_to) {
    await client.query(`UPDATE chargers SET warranty_end = $1 WHERE id = $2`, [r.extended_from, r.charger_id]);
    await client.query(`UPDATE warranty_transactions SET extended_from = NULL, extended_to = NULL WHERE id = $1`, [txnId]);
  }
}

export async function createWarrantyTransaction(input: WarrantyTxnInput, createdBy: string | null): Promise<WarrantyTransaction> {
  const id = await withTransaction(async (client) => {
    const ch = await client.query(`SELECT customer_id FROM chargers WHERE id = $1`, [input.chargerId]);
    if (!ch.rows[0]) throw ApiError.badRequest(`Charger ${input.chargerId} does not exist`);
    const year = input.purchasedAt.slice(0, 4);
    const n = await client.query(
      `SELECT COALESCE(max(substring(txn_number FROM '^WTX-[0-9]{4}-([0-9]+)$')::int), 0) + 1 AS n
       FROM warranty_transactions WHERE txn_number LIKE $1`,
      [`WTX-${year}-%`],
    );
    const txnNumber = `WTX-${year}-${String(n.rows[0].n).padStart(5, '0')}`;
    const ins = await client.query(
      `INSERT INTO warranty_transactions
         (txn_number, charger_id, customer_id, plan_years, amount, payment_mode, payment_status, payment_ref, purchased_at, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id::text AS id`,
      [
        txnNumber, input.chargerId, ch.rows[0].customer_id, input.planYears, input.amount, input.paymentMode,
        input.paymentStatus, input.paymentRef ?? '', input.purchasedAt, input.notes ?? '', createdBy,
      ],
    );
    await applyExtension(client, ins.rows[0].id);
    return ins.rows[0].id as string;
  });
  return getWarrantyTransaction(id);
}

export async function updateWarrantyTransaction(
  id: string,
  patch: Partial<Omit<WarrantyTxnInput, 'chargerId'>>,
): Promise<WarrantyTransaction> {
  await withTransaction(async (client) => {
    const cur = await client.query(`SELECT payment_status, extended_to FROM warranty_transactions WHERE id = $1 FOR UPDATE`, [id]);
    if (!cur.rows[0]) throw ApiError.notFound(`Warranty transaction ${id} not found`);
    if (cur.rows[0].extended_to && patch.planYears !== undefined) {
      throw ApiError.conflict('This purchase has already extended the warranty; its plan length can no longer be changed');
    }
    const colMap: Record<string, string> = {
      planYears: 'plan_years', amount: 'amount', paymentMode: 'payment_mode', paymentStatus: 'payment_status',
      paymentRef: 'payment_ref', purchasedAt: 'purchased_at', notes: 'notes',
    };
    const sets: string[] = [];
    const values: any[] = [];
    for (const [k, col] of Object.entries(colMap)) {
      const v = (patch as any)[k];
      if (v !== undefined) { values.push(v); sets.push(`${col} = $${values.length}`); }
    }
    if (sets.length) {
      values.push(id);
      await client.query(`UPDATE warranty_transactions SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
    }
    await applyExtension(client, id);
  });
  return getWarrantyTransaction(id);
}
