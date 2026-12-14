// ===================== Shared domain enums / unions =====================

export type Priority = 'Low' | 'Medium' | 'High' | 'Critical';

export const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Critical'];

export type TicketStatus = 'New' | 'Assigned' | 'In Progress' | 'Resolved';

export const TICKET_STATUSES: TicketStatus[] = ['New', 'Assigned', 'In Progress', 'Resolved'];

/** Statuses where an agent can send extra customer updates by hand (creation, assignment and resolution are emailed automatically). */
export const MANUAL_UPDATE_STATUSES: TicketStatus[] = ['Assigned', 'In Progress'];

export type ComplaintCategory =
  | 'Charger Not Working'
  | 'Charging Failure'
  | 'App Not Working'
  | 'RFID Issue'
  | 'Display Issue'
  | 'Payment Issue'
  | 'Connectivity Issue'
  | 'Installation Issue'
  | 'Physical Damage'
  | 'Overheating'
  | 'Other';

export const COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'Charger Not Working',
  'Charging Failure',
  'App Not Working',
  'RFID Issue',
  'Display Issue',
  'Payment Issue',
  'Connectivity Issue',
  'Installation Issue',
  'Physical Damage',
  'Overheating',
  'Other',
];

export type TicketSource =
  | 'Phone Call'
  | 'WhatsApp'
  | 'Email'
  | 'Website'
  | 'Mobile App'
  | 'Engineer'
  | 'Customer Portal';

export const TICKET_SOURCES: TicketSource[] = [
  'Phone Call',
  'WhatsApp',
  'Email',
  'Website',
  'Mobile App',
  'Engineer',
  'Customer Portal',
];

export type ChargerType = 'AC' | 'DC';

export type ChargerStatus = 'Online' | 'Offline' | 'Fault' | 'Under Maintenance' | 'Replaced';

/** Statuses a user can pick when adding or editing a charger. */
export const CHARGER_STATUSES: ChargerStatus[] = ['Online', 'Offline', 'Fault', 'Under Maintenance'];
/** Every status, for filters. 'Replaced' is set only by the Replace Charger action. */
export const ALL_CHARGER_STATUSES: ChargerStatus[] = [...CHARGER_STATUSES, 'Replaced'];

export function chargerStatusTone(status: ChargerStatus): BadgeTone {
  if (status === 'Online') return 'green';
  if (status === 'Offline') return 'grey';
  if (status === 'Fault') return 'red';
  if (status === 'Replaced') return 'purple';
  return 'amber';
}

export type WarrantyStatus = 'Active' | 'Expiring Soon' | 'Expired';

export type EngineerAvailability = 'Available' | 'Busy';

export type EngineerSpecialization = 'AC Chargers' | 'DC Chargers' | 'AC & DC Chargers';
export const ENGINEER_SPECIALIZATIONS: EngineerSpecialization[] = ['AC Chargers', 'DC Chargers', 'AC & DC Chargers'];
export type CustomerType = 'Individual' | 'Corporate';
export type WarrantyBasis = 'invoice' | 'installation';
/** Field-service evidence photos an engineer uploads before a ticket can be closed. */
export type AttachmentPurpose = 'selfie' | 'frs' | 'working';

export type EscalationLevel =
  | 'Level 1 – Support Engineer'
  | 'Level 2 – Senior Engineer'
  | 'Level 3 – Technical Team'
  | 'Level 4 – Management';

export const ESCALATION_LEVELS: EscalationLevel[] = [
  'Level 1 – Support Engineer',
  'Level 2 – Senior Engineer',
  'Level 3 – Technical Team',
  'Level 4 – Management',
];

export type CommunicationChannel = 'SMS' | 'Email' | 'WhatsApp';

export type TroubleshootResult = 'Passed' | 'Failed' | 'Not Applicable' | 'Pending';

/** Response of the paginated list endpoints (GET /tickets, /customers, /chargers). */
export interface Paged<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type SortDir = 'asc' | 'desc';

/** Page + sort parameters sent to a list endpoint. */
export interface ListParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: SortDir;
}

export type BadgeTone ='blue' | 'purple' | 'amber' | 'grey' | 'red' | 'green' | 'darkgrey';

export type AttachmentType = 'photo' | 'video' | 'doc' | 'image';

export interface Attachment {
  name: string;
  type: AttachmentType;
  // Present on attachments returned by the API; absent on Raise-Ticket payloads.
  id?: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  uploadedBy?: string | null; // uploader's display name
  createdAt?: string; // ISO datetime string
  /** True when a real file is stored and can be downloaded via downloadAttachment(). */
  downloadable?: boolean;
  purpose?: AttachmentPurpose | null;
  latitude?: number | null;
  longitude?: number | null;
  gpsAccuracyM?: number | null;
}

export const IndianLocations = ['Bengaluru', 'Hyderabad', 'Chennai', 'Mumbai', 'Delhi', 'Pune'] as const;
export type IndianLocation = (typeof IndianLocations)[number];
