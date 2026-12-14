import { pool } from '../config/db';
import { computeSla } from '../utils/sla';
import { warrantyInfo } from '../utils/domain';
import { batchedQuery, oneBatch, type ExportColumn, type ExportFormat, type ExportSheet } from '../utils/exportWriter';
import type { ListQuery } from '../utils/listQuery';
import { ticketWhere, type TicketFilters } from './ticketService';
import { chargerWhere, type ChargerFilters } from './chargerService';
import { customerWhere, getCustomerRows } from './customerService';
import { getReportsBundle } from './dashboardService';
import type { Customer } from '../types';

/**
 * Export sources. Each one uses the same WHERE builder and whitelisted ORDER BY as its list screen,
 * so an export contains exactly what the user filtered to — every page of it, read 500 rows at a time.
 * Dates are written as plain local-time text (YYYY-MM-DD / YYYY-MM-DD HH:mm) so CSV and Excel show
 * the same value without time-zone shifts.
 */

const pad = (n: number) => String(n).padStart(2, '0');
function ymd(v: unknown): string {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function ymdhm(v: unknown): string {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? '' : `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ---------- tickets ----------

const TICKET_COLUMNS: ExportColumn<any>[] = [
  { header: 'Ticket ID', width: 20, value: (r) => r.id },
  { header: 'Created', width: 17, value: (r) => ymdhm(r.created_date) },
  { header: 'Status', width: 16, value: (r) => r.status },
  { header: 'Priority', width: 10, value: (r) => r.priority },
  { header: 'Category', width: 20, value: (r) => r.category },
  { header: 'Sub-category', width: 18, value: (r) => r.sub_category },
  { header: 'Source', width: 14, value: (r) => r.source },
  { header: 'Customer', width: 24, value: (r) => r.customer_name },
  { header: 'Customer Phone', width: 16, value: (r) => r.customer_phone },
  { header: 'Location', width: 14, value: (r) => r.customer_location },
  { header: 'Charger', width: 18, value: (r) => r.charger_id },
  { header: 'Engineer', width: 18, value: (r) => r.engineer_name ?? 'Unassigned' },
  { header: 'SLA (hours)', width: 11, value: (r) => r.sla_hours },
  { header: 'SLA Due', width: 17, value: (r) => ymdhm(r.sla.dueAt) },
  { header: 'SLA State', width: 12, value: (r) => r.sla.state },
  { header: 'Escalation', width: 22, value: (r) => r.escalation_level },
  { header: 'Description', width: 40, value: (r) => r.description },
  { header: 'Diagnosis', width: 30, value: (r) => r.diagnosis },
  { header: 'Root Cause', width: 30, value: (r) => r.root_cause },
  { header: 'Action Taken', width: 30, value: (r) => r.action_taken },
];

export function ticketExport(filters: TicketFilters, list: ListQuery): ExportSheet<any> {
  const { where, values } = ticketWhere(filters);
  const sql = `
    SELECT t.id, t.created_date, t.status, t.priority, t.category, t.sub_category, t.source, t.description,
           t.sla_hours, t.charger_id, t.escalation_level, t.diagnosis, t.root_cause, t.action_taken,
           c.name AS customer_name, c.phone AS customer_phone, c.location AS customer_location,
           e.name AS engineer_name
    FROM tickets t
    LEFT JOIN customers c ON c.id = t.customer_id
    LEFT JOIN engineers e ON e.id = t.assigned_engineer_id
    ${where}
    ORDER BY ${list.orderSql}`;
  return {
    name: 'Tickets',
    columns: TICKET_COLUMNS,
    rows: batchedQuery(async (limit) => {
      const { rows } = await pool.query(`${sql} ${limit}`, values);
      return rows.map((r) => ({ ...r, sla: computeSla({ status: r.status, createdDate: r.created_date, slaHours: r.sla_hours }) }));
    }),
  };
}

// ---------- customers ----------

const CUSTOMER_COLUMNS: ExportColumn<Customer>[] = [
  { header: 'Customer ID', width: 14, value: (c) => c.id },
  { header: 'Name', width: 24, value: (c) => c.name },
  { header: 'Customer Type', width: 13, value: (c) => c.customerType },
  { header: 'Company', width: 24, value: (c) => c.company },
  { header: 'Phone', width: 16, value: (c) => c.phone },
  { header: 'Email', width: 26, value: (c) => c.email },
  { header: 'Location', width: 14, value: (c) => c.location },
  { header: 'Vehicle Make', width: 14, value: (c) => c.vehicleMake },
  { header: 'Vehicle Model', width: 16, value: (c) => c.vehicleModel },
  { header: 'Chargers', width: 10, value: (c) => c.chargerIds.length },
  { header: 'Charger Serials', width: 30, value: (c) => c.chargerIds.join('; ') },
  { header: 'Active Tickets', width: 13, value: (c) => c.activeTickets },
  { header: 'Warranty Status', width: 15, value: (c) => c.warrantyStatus },
  { header: 'Last Service', width: 13, value: (c) => ymd(c.lastServiceDate) },
];

export function customerExport(filters: { q?: string }, list: ListQuery): ExportSheet<Customer> {
  const { where, values } = customerWhere(filters);
  return {
    name: 'Customers',
    columns: CUSTOMER_COLUMNS,
    rows: batchedQuery((limit) => getCustomerRows(where, values, list.orderSql, limit)),
  };
}

// ---------- chargers ----------

const CHARGER_COLUMNS: ExportColumn<any>[] = [
  { header: 'Serial No.', width: 20, value: (r) => r.id },
  { header: 'Model', width: 24, value: (r) => r.model },
  { header: 'Type', width: 6, value: (r) => r.type },
  { header: 'Power', width: 9, value: (r) => r.power },
  { header: 'Status', width: 16, value: (r) => r.status },
  { header: 'Customer', width: 24, value: (r) => r.customer_name },
  { header: 'Customer ID', width: 14, value: (r) => r.customer_id },
  { header: 'Location', width: 14, value: (r) => r.location },
  { header: 'Address', width: 34, value: (r) => r.address },
  { header: 'Firmware', width: 10, value: (r) => r.firmware },
  { header: 'Install Date', width: 12, value: (r) => ymd(r.install_date) },
  { header: 'Invoice Date', width: 12, value: (r) => ymd(r.invoice_date) },
  { header: 'Warranty From', width: 14, value: (r) => (r.warranty_basis === 'invoice' ? 'Invoice date' : 'Installation date') },
  { header: 'Warranty Period', width: 14, value: (r) => (r.warranty_years ? `${r.warranty_years} yr` : 'Custom') },
  { header: 'Warranty Start', width: 13, value: (r) => ymd(r.warranty_start) },
  { header: 'Warranty End', width: 13, value: (r) => ymd(r.warranty_end) },
  { header: 'Warranty Status', width: 15, value: (r) => warrantyInfo(r.warranty_end).status },
  { header: 'Last Maintenance', width: 15, value: (r) => ymd(r.last_maintenance) },
  { header: 'Replaces Serial', width: 20, value: (r) => r.replaced_from_serial },
];

export function chargerExport(filters: ChargerFilters, list: ListQuery): ExportSheet<any> {
  const { where, values } = chargerWhere(filters);
  const sql = `SELECT ch.*, c.name AS customer_name FROM chargers ch LEFT JOIN customers c ON c.id = ch.customer_id ${where} ORDER BY ${list.orderSql}`;
  return {
    name: 'Chargers',
    columns: CHARGER_COLUMNS,
    rows: batchedQuery(async (limit) => (await pool.query(`${sql} ${limit}`, values)).rows),
  };
}

// ---------- reports ----------

interface ReportRow {
  report: string;
  label: string;
  value: number;
}

const REPORT_SECTIONS: { key: keyof Awaited<ReturnType<typeof getReportsBundle>>; title: string }[] = [
  { key: 'byCategory', title: 'Tickets by Category' },
  { key: 'byLocation', title: 'Tickets by Location' },
  { key: 'byProduct', title: 'Tickets by Product' },
  { key: 'engineerPerformance', title: 'Engineer Performance' },
  { key: 'warrantyVsNonWarranty', title: 'Warranty vs Non-warranty' },
  { key: 'slaCompliance', title: 'SLA Compliance' },
  { key: 'monthlyVolume', title: 'Ticket Volume (14 days)' },
  { key: 'repeatComplaints', title: 'Repeat Complaints' },
];

/** The Reports page data: one sheet per report in Excel, or one Report/Label/Value table in CSV. */
export async function reportExport(format: ExportFormat): Promise<ExportSheet<ReportRow>[]> {
  const bundle = await getReportsBundle();
  const sections = REPORT_SECTIONS.map(({ key, title }) => ({
    title,
    rows: (bundle[key] as { label: string; value: number }[]).map((s) => ({ report: title, label: s.label, value: s.value })),
  }));
  if (format === 'csv') {
    return [
      {
        name: 'Reports',
        columns: [
          { header: 'Report', width: 26, value: (r) => r.report },
          { header: 'Label', width: 28, value: (r) => r.label },
          { header: 'Value', width: 10, value: (r) => r.value },
        ],
        rows: oneBatch(sections.flatMap((s) => s.rows)),
      },
    ];
  }
  return sections.map((s) => ({
    name: s.title,
    columns: [
      { header: 'Label', width: 30, value: (r: ReportRow) => r.label },
      { header: 'Value', width: 12, value: (r: ReportRow) => r.value },
    ],
    rows: oneBatch(s.rows),
  }));
}
