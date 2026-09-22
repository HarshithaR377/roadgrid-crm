import type { Priority, ComplaintCategory, WarrantyStatus } from '../types';
import { pool } from '../config/db';

export const SLA_HOURS: Record<Priority, number> = {
  Critical: 1,
  High: 4,
  Medium: 8,
  Low: 24,
};

export const TROUBLESHOOTING_STEPS: Record<ComplaintCategory, string[]> = {
  'Charger Not Working': [
    'Check incoming power supply',
    'Check emergency stop button',
    'Check MCB / isolator switch',
    'Check charger display for error code',
    'Check communication / network status',
    'Check charging connector for damage',
    'Check backend server connectivity',
  ],
  'Charging Failure': [
    'Verify vehicle connector lock',
    'Check charging cable continuity',
    'Check ground fault (RCD) status',
    'Verify OCPP session handshake',
    'Check charger firmware version',
    'Inspect connector pins for wear',
  ],
  'App Not Working': [
    'Confirm app version is latest',
    'Check customer network connectivity',
    'Verify charger is online on backend',
    'Clear app cache and re-login',
    'Check push notification / OTP delivery',
  ],
  'RFID Issue': [
    'Verify RFID card is registered',
    'Check card reader hardware status',
    'Re-sync RFID whitelist from backend',
    'Test with a known-working card',
    'Check reader firmware version',
  ],
  'Display Issue': [
    'Check display cable connection',
    'Check display power rail',
    'Test display backlight',
    'Check for physical screen damage',
    'Reboot charger controller board',
  ],
  'Payment Issue': [
    'Verify payment gateway status',
    'Check linked wallet / card details',
    'Re-check transaction logs on backend',
    'Verify GST / invoice generation',
    'Test with alternate payment mode',
  ],
  'Connectivity Issue': [
    'Check SIM / network signal strength',
    'Check router / gateway status',
    'Ping charger from NOC',
    'Check APN configuration',
    'Restart communication module',
  ],
  'Installation Issue': [
    'Verify site civil work completion',
    'Check earthing and voltage readings',
    'Verify cable sizing and routing',
    'Check mounting and enclosure sealing',
    'Confirm commissioning checklist sign-off',
  ],
  'Physical Damage': [
    'Inspect enclosure for cracks / dents',
    'Check connector and cable damage',
    'Check for water ingress',
    'Photograph damage for insurance/warranty',
    'Assess safety before re-energising',
  ],
  Overheating: [
    'Check ambient ventilation around unit',
    'Check internal fan operation',
    'Check power module temperature logs',
    'Inspect for loose high-current connections',
    'Check load derating settings',
  ],
  Other: [
    'Gather detailed complaint information',
    'Reproduce issue if possible',
    'Check charger status on backend',
    'Consult knowledge base for similar cases',
  ],
};

/** Generates the next human-readable ticket number for the current year, e.g. RG-TKT-2026-00125. */
export async function nextTicketNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const { rows } = await pool.query(
    `INSERT INTO ticket_number_sequence (year, last_sequence)
     VALUES ($1, 1)
     ON CONFLICT (year) DO UPDATE SET last_sequence = ticket_number_sequence.last_sequence + 1
     RETURNING last_sequence;`,
    [year],
  );
  const seq = rows[0].last_sequence as number;
  return `RG-TKT-${year}-${String(seq).padStart(5, '0')}`;
}

/** Warranty status derived from warrantyEnd, matching the frontend's utils/warranty.ts. */
export function warrantyInfo(warrantyEnd: string | Date, at: Date = new Date()): { status: WarrantyStatus; daysLeft: number } {
  const end = typeof warrantyEnd === 'string' ? new Date(warrantyEnd) : warrantyEnd;
  const daysLeft = Math.round((end.getTime() - at.getTime()) / 86400000);
  let status: WarrantyStatus;
  if (daysLeft < 0) status = 'Expired';
  else if (daysLeft <= 60) status = 'Expiring Soon';
  else status = 'Active';
  return { status, daysLeft };
}

export function statusTone(status: string): string {
  const map: Record<string, string> = {
    New: 'blue',
    Assigned: 'purple',
    'In Progress': 'amber',
    'Waiting for Customer': 'grey',
    Escalated: 'red',
    Resolved: 'green',
    Closed: 'darkgrey',
  };
  return map[status] ?? 'grey';
}
