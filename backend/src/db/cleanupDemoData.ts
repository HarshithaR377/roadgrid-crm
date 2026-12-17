/**
 * Removes the demo data so only real data is left.
 *
 *   npm run cleanup-demo                      -> dry run: only SHOWS what would be deleted
 *   npm run cleanup-demo -- --apply           -> deletes it (one transaction: all or nothing)
 *   add --with-customers                      -> also deletes customers and chargers that no
 *                                                AiSensy complaint uses
 *   add --with-engineers                      -> also deletes the seeded demo engineers (ENG-001 to
 *                                                ENG-004), except any still assigned to a kept complaint
 *
 * Kept:
 *   - CRM logins in KEEP_EMAILS, plus any login whose name or email contains a KEEP_NAMES word
 *   - complaints raised by the AiSensy WhatsApp chatbot (source WhatsApp, sub-category "WhatsApp chatbot")
 * Deleted:
 *   - every other login
 *   - every other complaint, with its timeline, comments, emails, attachments rows, assignments,
 *     service history and notifications (removed automatically through ON DELETE CASCADE)
 * Engineers are only touched with --with-engineers.
 */
import { pool } from '../config/db';

const KEEP_EMAILS = ['admin@roadgrid.in', 'ashutosh.pushkar@roadgrid.in', 'vaibhav.sahu@roadgrid.in'];
const KEEP_NAMES = ['anagha'];
const AISENSY_TICKET = `(t.source = 'WhatsApp' AND t.sub_category = 'WhatsApp chatbot')`;

const apply = process.argv.includes('--apply');
const withCustomers = process.argv.includes('--with-customers');
const withEngineers = process.argv.includes('--with-engineers');

// The engineers created by seed.ts. Matched on ID, employee ID and name together, so a real engineer
// who was later given one of these IDs is not deleted.
const DEMO_ENGINEERS = [
  { id: 'ENG-001', empId: 'RG-EMP-1042', name: 'Rahul Kumar' },
  { id: 'ENG-002', empId: 'RG-EMP-1078', name: 'Arjun Rao' },
  { id: 'ENG-003', empId: 'RG-EMP-1093', name: 'Sanjay Mehta' },
  { id: 'ENG-004', empId: 'RG-EMP-1104', name: 'Priya Nair' },
];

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
      const c = await client.query<{ id: string; name: string; company: string }>(
        `SELECT c.id, c.name, c.company FROM customers c
         WHERE NOT EXISTS (SELECT 1 FROM tickets t WHERE t.customer_id = c.id AND ${AISENSY_TICKET}) ORDER BY c.id`,
      );
      const ch = await client.query<{ id: string }>(
        `SELECT ch.id FROM chargers ch
         WHERE NOT EXISTS (SELECT 1 FROM tickets t WHERE t.charger_id = ch.id AND ${AISENSY_TICKET}) ORDER BY ch.id`,
      );
      console.log(`\nCustomers to delete (no AiSensy complaint): ${c.rows.length}`);
      for (const r of c.rows) console.log(`  ✗ ${r.id} ${r.name} (${r.company})`);
      console.log(`Chargers to delete (no AiSensy complaint): ${ch.rows.length}`);
      if (ch.rows.length) console.log(`  ✗ ${ch.rows.map((r) => r.id).join(', ')}`);
    } else {
      console.log('Customers and chargers: not touched (add --with-customers to remove the ones no AiSensy complaint uses).');
    }

    let demoEngineerIds: string[] = [];
    if (withEngineers) {
      const e = await client.query<{ id: string; name: string; in_use: boolean }>(
        `SELECT e.id, e.name,
                EXISTS (SELECT 1 FROM tickets t WHERE t.assigned_engineer_id = e.id AND ${AISENSY_TICKET}) AS in_use
         FROM engineers e
         JOIN jsonb_to_recordset($1::jsonb) AS d(id text, "empId" text, name text)
           ON d.id = e.id AND d."empId" = e.emp_id AND d.name = e.name
         ORDER BY e.id`,
        [JSON.stringify(DEMO_ENGINEERS)],
      );
      demoEngineerIds = e.rows.filter((r) => !r.in_use).map((r) => r.id);
      console.log(`\nDemo engineers to delete: ${demoEngineerIds.length}`);
      for (const r of e.rows) console.log(`  ${r.in_use ? '! kept (assigned to an AiSensy complaint):' : '✗'} ${r.id} ${r.name}`);
    } else {
      console.log('Engineers: not touched (add --with-engineers to remove the seeded demo engineers).');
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
    if (demoEngineerIds.length) {
      await client.query('DELETE FROM engineers WHERE id = ANY($1::text[])', [demoEngineerIds]);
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
