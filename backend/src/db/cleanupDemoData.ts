/**
 * Removes the demo data so only real data is left.
 *
 *   npm run cleanup-demo                      -> dry run: only SHOWS what would be deleted
 *   npm run cleanup-demo -- --apply           -> deletes it (one transaction: all or nothing)
 *   add --with-customers                      -> also deletes customers and chargers that no
 *                                                AiSensy complaint uses
 *
 * Kept:
 *   - CRM logins in KEEP_EMAILS, plus any login whose name or email contains a KEEP_NAMES word
 *   - complaints raised by the AiSensy WhatsApp chatbot (source WhatsApp, sub-category "WhatsApp chatbot")
 * Deleted:
 *   - every other login
 *   - every other complaint, with its timeline, comments, emails, attachments rows, assignments,
 *     service history and notifications (removed automatically through ON DELETE CASCADE)
 * Engineers are not touched.
 */
import { pool } from '../config/db';

const KEEP_EMAILS = ['admin@roadgrid.in', 'ashutosh.pushkar@roadgrid.in', 'vaibhav.sahu@roadgrid.in'];
const KEEP_NAMES = ['anagha'];
const AISENSY_TICKET = `(t.source = 'WhatsApp' AND t.sub_category = 'WhatsApp chatbot')`;

const apply = process.argv.includes('--apply');
const withCustomers = process.argv.includes('--with-customers');

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const users = await client.query<{ id: string; name: string; email: string; role: string; keep: boolean }>(
      `SELECT id, name, email, role,
              (lower(email) = ANY($1::text[])
               OR EXISTS (SELECT 1 FROM unnest($2::text[]) n WHERE lower(name) LIKE '%' || n || '%' OR lower(email) LIKE '%' || n || '%')) AS keep
       FROM users ORDER BY name`,
      [KEEP_EMAILS, KEEP_NAMES],
    );
    const kept = users.rows.filter((u) => u.keep);
    const dropped = users.rows.filter((u) => !u.keep);

    console.log(`\nLogins kept (${kept.length}):`);
    for (const u of kept) console.log(`  ✓ ${u.name} <${u.email}> ${u.role}`);
    console.log(`Logins to delete (${dropped.length}):`);
    for (const u of dropped) console.log(`  ✗ ${u.name} <${u.email}> ${u.role}`);

    // Safety: never lock everyone out.
    if (!kept.some((u) => u.role === 'ADMIN')) {
      throw new Error('None of the kept logins is an ADMIN, so nobody could manage the CRM afterwards. Nothing was deleted.');
    }
    for (const n of KEEP_NAMES) {
      if (!kept.some((u) => u.name.toLowerCase().includes(n) || u.email.toLowerCase().includes(n))) {
        console.log(`  ! No login matches "${n}" — check the name, nothing is kept for it.`);
      }
    }

    const tickets = await client.query<{ keep: boolean; n: number }>(
      `SELECT ${AISENSY_TICKET} AS keep, count(*)::int AS n FROM tickets t GROUP BY 1`,
    );
    const keptTickets = tickets.rows.find((r) => r.keep)?.n ?? 0;
    const droppedTickets = tickets.rows.find((r) => !r.keep)?.n ?? 0;
    console.log(`\nComplaints kept (AiSensy WhatsApp chatbot): ${keptTickets}`);
    console.log(`Complaints to delete (all others): ${droppedTickets}`);

    if (withCustomers) {
      const c = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM customers c
         WHERE NOT EXISTS (SELECT 1 FROM tickets t WHERE t.customer_id = c.id AND ${AISENSY_TICKET})`,
      );
      const ch = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM chargers ch
         WHERE NOT EXISTS (SELECT 1 FROM tickets t WHERE t.charger_id = ch.id AND ${AISENSY_TICKET})`,
      );
      console.log(`Customers to delete (no AiSensy complaint): ${c.rows[0].n}`);
      console.log(`Chargers to delete (no AiSensy complaint): ${ch.rows[0].n}`);
    } else {
      console.log('Customers and chargers: not touched (add --with-customers to remove the ones no AiSensy complaint uses).');
    }

    if (!apply) {
      await client.query('ROLLBACK');
      console.log('\nDRY RUN — nothing was deleted. Run again with --apply to delete the items above.\n');
      return;
    }

    await client.query(`DELETE FROM users WHERE id <> ALL($1::uuid[])`, [kept.map((u) => u.id)]);
    await client.query(`DELETE FROM tickets t WHERE NOT ${AISENSY_TICKET}`);
    if (withCustomers) {
      // Chargers first: they are deleted even when their customer stays.
      await client.query(
        `DELETE FROM chargers ch WHERE NOT EXISTS (SELECT 1 FROM tickets t WHERE t.charger_id = ch.id AND ${AISENSY_TICKET})`,
      );
      await client.query(
        `DELETE FROM customers c WHERE NOT EXISTS (SELECT 1 FROM tickets t WHERE t.customer_id = c.id AND ${AISENSY_TICKET})`,
      );
    }
    await client.query('COMMIT');
    console.log('\nDone — the items above were deleted.\n');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error(`\n${(err as Error).message}\n`);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

void main();
