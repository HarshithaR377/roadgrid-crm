import bcrypt from 'bcryptjs';
import { pool } from '../config/db';
import { SLA_HOURS, TROUBLESHOOTING_STEPS } from '../utils/domain';

const CUSTOMERS = [
  { id: 'RG-CUS-0001', name: 'ABC Charging Solutions', company: 'ABC Charging Solutions Pvt Ltd', phone: '+91 90080 12345', email: 'ops@abcharging.in', location: 'Bengaluru' },
  { id: 'RG-CUS-0002', name: 'Meera Krishnan', company: 'TATA Motor Limited', phone: '+91 90080 22345', email: 'meera.k@tatamotors.com', location: 'Mumbai' },
  { id: 'RG-CUS-0003', name: 'Chargesol Technologies', company: 'Chargesol Technologies LLP', phone: '+91 90080 32345', email: 'support@chargesol.in', location: 'Pune' },
  { id: 'RG-CUS-0004', name: 'Venkata Ramana', company: 'Amazon Ecom Fleet', phone: '+91 90080 42345', email: 'venkata.r@ecomfleet.in', location: 'Hyderabad' },
  { id: 'RG-CUS-0005', name: 'Balaji Distributors', company: 'Balaji Distributors', phone: '+91 90080 52345', email: 'accounts@balajidist.in', location: 'Chennai' },
  { id: 'RG-CUS-0006', name: 'Ananya Sharma', company: 'JSW MG Motor India Pvt Ltd', phone: '+91 90080 62345', email: 'ananya.sharma@jswmg.in', location: 'Delhi' },
];

const CHARGER_MODELS: Record<string, { label: string; type: 'AC' | 'DC'; power: string }> = {
  AC7: { label: 'AC Type 2 – 7.4 kW', type: 'AC', power: '7.4 kW' },
  DC60: { label: 'DC Fast Charger – 60 kW', type: 'DC', power: '60 kW' },
  DC120: { label: 'DC Fast Charger – 120 kW', type: 'DC', power: '120 kW' },
};

// [customerId, modelKey, status, installOffsetDays, warrantyYears, firmware, lastMaintOffsetDays]
const CHARGERS: [string, string, string, number, number, string, number][] = [
  ['RG-CUS-0001', 'DC120', 'Online', 620, 3, 'v4.2.1', 12],
  ['RG-CUS-0001', 'AC7', 'Online', 400, 2, 'v3.8.0', 40],
  ['RG-CUS-0002', 'DC60', 'Fault', 210, 2, 'v4.1.0', 3],
  ['RG-CUS-0003', 'AC7', 'Online', 150, 2, 'v3.9.2', 20],
  ['RG-CUS-0004', 'DC60', 'Online', 500, 2, 'v4.0.5', 33],
  ['RG-CUS-0005', 'AC7', 'Online', 1100, 3, 'v3.5.0', 200],
  ['RG-CUS-0006', 'DC120', 'Under Maintenance', 320, 3, 'v4.2.0', 1],
];

const ENGINEERS = [
  { id: 'ENG-001', name: 'Rahul Kumar', empId: 'RG-EMP-1042', location: 'Bengaluru', specialization: 'DC Chargers', status: 'Available', phone: '+91 98450 11223' },
  { id: 'ENG-002', name: 'Arjun Rao', empId: 'RG-EMP-1078', location: 'Bengaluru', specialization: 'AC Chargers', status: 'Busy', phone: '+91 98450 22344' },
  { id: 'ENG-003', name: 'Sanjay Mehta', empId: 'RG-EMP-1093', location: 'Mumbai', specialization: 'DC Chargers', status: 'Available', phone: '+91 98450 33455' },
  { id: 'ENG-004', name: 'Priya Nair', empId: 'RG-EMP-1104', location: 'Chennai', specialization: 'AC Chargers', status: 'Available', phone: '+91 98450 44566' },
];

const USERS = [
  { name: 'Admin User', email: 'admin@roadgrid.in', password: 'Admin@12345', role: 'ADMIN', engineerId: null as string | null },
  { name: 'Support Desk', email: 'support@roadgrid.in', password: 'Support@12345', role: 'SUPPORT_AGENT', engineerId: null },
  { name: 'Ops Manager', email: 'manager@roadgrid.in', password: 'Manager@12345', role: 'MANAGER', engineerId: null },
  { name: 'Rahul Kumar', email: 'rahul.engineer@roadgrid.in', password: 'Engineer@12345', role: 'ENGINEER', engineerId: 'ENG-001' },
];

function daysAgoISO(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

async function seed() {
  console.log('Seeding demo data...');

  for (const c of CUSTOMERS) {
    await pool.query(
      `INSERT INTO customers (id, name, company, phone, email, location) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO NOTHING`,
      [c.id, c.name, c.company, c.phone, c.email, c.location],
    );
  }

  for (const e of ENGINEERS) {
    await pool.query(
      `INSERT INTO engineers (id, name, emp_id, location, specialization, status, phone) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (id) DO NOTHING`,
      [e.id, e.name, e.empId, e.location, e.specialization, e.status, e.phone],
    );
  }

  let n = 10001;
  const chargerIds: { id: string; customerId: string }[] = [];
  for (const [customerId, modelKey, status, installOffset, warrantyYears, firmware, lastMaintOffset] of CHARGERS) {
    const model = CHARGER_MODELS[modelKey];
    const code = modelKey === 'AC7' ? 'AC-7' : modelKey === 'DC60' ? 'DC-60' : 'DC-120';
    const id = `RG-${code}-${n++}`;
    const custRow = CUSTOMERS.find((c) => c.id === customerId)!;
    const installDate = daysAgoISO(installOffset);
    const warrantyEnd = new Date();
    warrantyEnd.setDate(warrantyEnd.getDate() - installOffset + warrantyYears * 365);
    await pool.query(
      `INSERT INTO chargers (id, model, type, power, install_date, warranty_start, warranty_end, firmware, status, last_maintenance, customer_id, location, address)
       VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [id, model.label, model.type, model.power, installDate, warrantyEnd.toISOString().slice(0, 10), firmware, status, daysAgoISO(lastMaintOffset), customerId, custRow.location, `${custRow.location} ROADGRID charging site`],
    );
    chargerIds.push({ id, customerId });
  }

  await pool.query(
    `UPDATE chargers SET replaced_from_serial = $1 WHERE id = $2`,
    ['RG-DC-120-10001', 'RG-AC-7-10002'],
  );

  // A handful of demo tickets covering different stages of the workflow.
  const demoTickets: { customerId: string; chargerId: string; category: any; priority: any; source: any; status: any; description: string; engineerId?: string }[] = [
    { customerId: 'RG-CUS-0002', chargerId: chargerIds[2].id, category: 'Charging Failure', priority: 'Critical', source: 'Phone Call', status: 'New', description: 'Charging session stops midway after ~10 minutes.' },
    { customerId: 'RG-CUS-0001', chargerId: chargerIds[0].id, category: 'Connectivity Issue', priority: 'Medium', source: 'Mobile App', status: 'Assigned', description: 'Charger frequently going offline on the backend dashboard.', engineerId: 'ENG-001' },
    { customerId: 'RG-CUS-0004', chargerId: chargerIds[4].id, category: 'RFID Issue', priority: 'Low', source: 'Website', status: 'Resolved', description: 'RFID card not recognised at the charger.', engineerId: 'ENG-003' },
  ];

  for (const t of demoTickets) {
    const year = new Date().getFullYear();
    const seqRes = await pool.query(
      `INSERT INTO ticket_number_sequence (year, last_sequence) VALUES ($1,1)
       ON CONFLICT (year) DO UPDATE SET last_sequence = ticket_number_sequence.last_sequence + 1
       RETURNING last_sequence`,
      [year],
    );
    const id = `RG-TKT-${year}-${String(seqRes.rows[0].last_sequence).padStart(5, '0')}`;
    const slaHours = SLA_HOURS[t.priority as keyof typeof SLA_HOURS];

    await pool.query(
      `INSERT INTO tickets (id, customer_id, charger_id, category, sub_category, description, priority, source, status, assigned_engineer_id, sla_hours)
       VALUES ($1,$2,$3,$4,'General',$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
      [id, t.customerId, t.chargerId, t.category, t.description, t.priority, t.source, t.status, t.engineerId ?? null, slaHours],
    );

    const steps = TROUBLESHOOTING_STEPS[t.category as keyof typeof TROUBLESHOOTING_STEPS];
    for (const [i, step] of steps.entries()) {
      await pool.query(
        `INSERT INTO ticket_troubleshooting_steps (ticket_id, step_index, step, result) VALUES ($1,$2,$3,'Pending')
         ON CONFLICT (ticket_id, step_index) DO NOTHING`,
        [id, i, step],
      );
    }
    await pool.query(`INSERT INTO ticket_activities (ticket_id, actor, text) VALUES ($1,'System',$2)`, [id, `Ticket ${id} automatically created.`]);
  }

  for (const u of USERS) {
    const hash = await bcrypt.hash(u.password, 10);
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role, engineer_id) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (email) DO NOTHING`,
      [u.name, u.email.toLowerCase(), hash, u.role, u.engineerId],
    );
  }

  console.log('✔ Seed complete. Demo logins:');
  USERS.forEach((u) => console.log(`   ${u.role.padEnd(14)} ${u.email} / ${u.password}`));
  await pool.end();
}

seed().catch((err) => {
  console.error('✘ Seeding failed:', err);
  process.exit(1);
});
