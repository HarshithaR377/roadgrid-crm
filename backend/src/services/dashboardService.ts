import { pool } from '../config/db';
import { warrantyInfo, statusTone } from '../utils/domain';
import { SLA_SQL } from '../utils/sla';
import type { StatCardData, DistributionSlice, TrendPoint } from '../types';

const COMPLAINT_CATEGORIES = [
  'Charger Not Working', 'Charging Failure', 'App Not Working', 'RFID Issue', 'Display Issue',
  'Payment Issue', 'Connectivity Issue', 'Installation Issue', 'Physical Damage', 'Overheating', 'Other',
];
const TICKET_STATUSES = ['New', 'Assigned', 'In Progress', 'Resolved'];
const INDIAN_LOCATIONS = ['Bengaluru', 'Hyderabad', 'Chennai', 'Mumbai', 'Delhi', 'Pune'];

export async function getDashboardStats(): Promise<StatCardData[]> {
  const [customers, chargers, tickets] = await Promise.all([
    pool.query(`SELECT count(*)::int AS n FROM customers`),
    pool.query(`SELECT count(*)::int AS n, warranty_end FROM chargers GROUP BY warranty_end`),
    pool.query(`SELECT status, priority, assigned_engineer_id, created_date FROM tickets`),
  ]);

  const allTickets = tickets.rows;
  const openTickets = allTickets.filter((t) => t.status !== 'Resolved').length;
  const today = new Date();
  const newToday = allTickets.filter((t) => sameDay(new Date(t.created_date), today)).length;
  const highPriority = allTickets.filter((t) => ['High', 'Critical'].includes(t.priority) && t.status !== 'Resolved').length;
  const assignedToEngineers = allTickets.filter((t) => t.assigned_engineer_id && t.status !== 'Resolved').length;
  const inProgress = allTickets.filter((t) => t.status === 'In Progress').length;
  const resolved = allTickets.filter((t) => t.status === 'Resolved').length;

  const chargerRows = await pool.query(`SELECT warranty_end FROM chargers`);
  const warrantyExpiring = chargerRows.rows.filter((c) => warrantyInfo(c.warranty_end).status === 'Expiring Soon').length;

  const slaRes = await pool.query(
    `SELECT count(*) FILTER (WHERE ${SLA_SQL.overdue})::int AS overdue,
            count(*) FILTER (WHERE ${SLA_SQL.at_risk})::int AS at_risk
     FROM tickets t`,
  );
  const { overdue, at_risk: atRisk } = slaRes.rows[0];

  return [
    // `link` opens the list of exactly the records the card counts.
    { label: 'Total Customers', value: customers.rows[0].n, icon: 'customers', link: '/customers' },
    { label: 'Total Chargers', value: chargerRows.rows.length, icon: 'chargers', link: '/chargers' },
    { label: 'Open Tickets', value: openTickets, icon: 'tickets', link: '/tickets?open=true' },
    { label: 'New Tickets Today', value: newToday, icon: 'new', link: '/tickets?created=today' },
    { label: 'High Priority Tickets', value: highPriority, icon: 'priority', link: '/tickets?priority=High,Critical&open=true' },
    { label: 'Assigned to Engineers', value: assignedToEngineers, icon: 'engineer', link: '/tickets?assigned=true' },
    { label: 'In Progress', value: inProgress, icon: 'waiting', link: '/tickets?status=In%20Progress' },
    { label: 'Resolved Tickets', value: resolved, icon: 'resolved', link: '/tickets?status=Resolved' },
    { label: 'Warranty Expiring Soon', value: warrantyExpiring, icon: 'warranty', link: '/warranty?status=Expiring%20Soon' },
    { label: 'SLA Overdue', value: overdue, icon: 'slaOverdue', link: '/tickets?sla=overdue' },
    { label: 'SLA At Risk', value: atRisk, icon: 'slaAtRisk', link: '/tickets?sla=at_risk' },
  ];
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export async function getStatusDistribution(): Promise<DistributionSlice[]> {
  const { rows } = await pool.query(`SELECT status, count(*)::int AS n FROM tickets GROUP BY status`);
  const counts = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return TICKET_STATUSES.map((s) => ({ label: s, value: counts[s] ?? 0, tone: statusTone(s) }));
}

export async function getCategoryDistribution(): Promise<DistributionSlice[]> {
  const { rows } = await pool.query(`SELECT category, count(*)::int AS n FROM tickets GROUP BY category`);
  const counts = Object.fromEntries(rows.map((r) => [r.category, r.n]));
  return COMPLAINT_CATEGORIES.map((c) => ({ label: c, value: counts[c] ?? 0 })).filter((c) => c.value > 0);
}

export async function getTicketsOverTime(days = 14): Promise<TrendPoint[]> {
  const { rows } = await pool.query(
    `SELECT to_char(created_date, 'DD Mon') AS label, created_date::date AS d, count(*)::int AS n
     FROM tickets WHERE created_date >= now() - ($1 || ' days')::interval
     GROUP BY d, label ORDER BY d`,
    [days],
  );
  const byDate = new Map(rows.map((r) => [r.d.toISOString().slice(0, 10), r]));
  const out: TrendPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const match = byDate.get(key);
    out.push({
      label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      value: match ? match.n : 0,
    });
  }
  return out;
}

export interface ReportsBundle {
  byCategory: DistributionSlice[];
  byLocation: DistributionSlice[];
  byProduct: DistributionSlice[];
  engineerPerformance: DistributionSlice[];
  warrantyVsNonWarranty: DistributionSlice[];
  slaCompliance: DistributionSlice[];
  monthlyVolume: TrendPoint[];
  repeatComplaints: DistributionSlice[];
}

export async function getReportsBundle(): Promise<ReportsBundle> {
  const [byCategory, byLocationRows, byProductRows, engineerRows, warrantyRows, slaRows, monthlyVolume, repeatRows] =
    await Promise.all([
      getCategoryDistribution(),
      pool.query(
        `SELECT COALESCE(ch.location, cu.location) AS location, count(*)::int AS n
         FROM tickets t
         LEFT JOIN chargers ch ON ch.id = t.charger_id
         LEFT JOIN customers cu ON cu.id = t.customer_id
         GROUP BY COALESCE(ch.location, cu.location)`,
      ),
      pool.query(
        `SELECT ch.model AS model, count(*)::int AS n
         FROM tickets t JOIN chargers ch ON ch.id = t.charger_id
         GROUP BY ch.model`,
      ),
      pool.query(
        `SELECT e.name, COALESCE(t.total, 0)::int AS total
         FROM engineers e
         LEFT JOIN (SELECT assigned_engineer_id, count(*) AS total FROM tickets GROUP BY assigned_engineer_id) t
           ON t.assigned_engineer_id = e.id`,
      ),
      pool.query(
        `SELECT
           count(*) FILTER (WHERE ch.warranty_end >= t.created_date) AS under_warranty,
           count(*) FILTER (WHERE ch.warranty_end IS NULL OR ch.warranty_end < t.created_date) AS out_of_warranty
         FROM tickets t LEFT JOIN chargers ch ON ch.id = t.charger_id`,
      ),
      pool.query(
        `SELECT
           count(*) FILTER (
             WHERE status NOT IN ('Resolved','Closed') AND now() > created_date + (sla_hours || ' hours')::interval
           )::int AS breached,
           count(*)::int AS total
         FROM tickets`,
      ),
      getTicketsOverTime(14),
      pool.query(
        `SELECT charger_id, count(*)::int AS n FROM tickets WHERE charger_id IS NOT NULL GROUP BY charger_id HAVING count(*) > 1`,
      ),
    ]);

  const byLocationMap = Object.fromEntries(byLocationRows.rows.map((r) => [r.location, r.n]));
  const byLocation = INDIAN_LOCATIONS.map((loc) => ({ label: loc, value: byLocationMap[loc] ?? 0 }));

  const byProduct = byProductRows.rows.map((r) => ({ label: r.model, value: r.n }));
  const engineerPerformance = engineerRows.rows.map((r) => ({ label: r.name, value: r.total }));

  const w = warrantyRows.rows[0];
  const warrantyVsNonWarranty: DistributionSlice[] = [
    { label: 'Under Warranty', value: Number(w.under_warranty), tone: 'green' },
    { label: 'Out of Warranty', value: Number(w.out_of_warranty), tone: 'grey' },
  ];

  const sla = slaRows.rows[0];
  const slaCompliance: DistributionSlice[] = [
    { label: 'Met / On Track', value: sla.total - sla.breached, tone: 'green' },
    { label: 'Breached', value: sla.breached, tone: 'red' },
  ];

  const repeatComplaints = repeatRows.rows.map((r) => ({ label: r.charger_id, value: r.n }));

  return { byCategory, byLocation, byProduct, engineerPerformance, warrantyVsNonWarranty, slaCompliance, monthlyVolume, repeatComplaints };
}
