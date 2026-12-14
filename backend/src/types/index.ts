// Mirrors the frontend's src/types/*.ts contracts so JSON responses from this
// API are drop-in compatible with what the React app already expects.

export type Priority = 'Low' | 'Medium' | 'High' | 'Critical';

export type TicketStatus = 'New' | 'Assigned' | 'In Progress' | 'Resolved';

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

export type TicketSource =
  | 'Phone Call'
  | 'WhatsApp'
  | 'Email'
  | 'Website'
  | 'Mobile App'
  | 'Engineer'
  | 'Customer Portal';

export type ChargerType = 'AC' | 'DC';
export type ChargerStatus = 'Online' | 'Offline' | 'Fault' | 'Under Maintenance' | 'Replaced';
export type WarrantyStatus = 'Active' | 'Expiring Soon' | 'Expired';
export type EngineerAvailability = 'Available' | 'Busy';
export type EngineerSpecialization = 'AC Chargers' | 'DC Chargers' | 'AC & DC Chargers';
export type CustomerType = 'Individual' | 'Corporate';
export type WarrantyBasis = 'invoice' | 'installation';
export type EscalationLevel =
  | 'Level 1 – Support Engineer'
  | 'Level 2 – Senior Engineer'
  | 'Level 3 – Technical Team'
  | 'Level 4 – Management';
/** New customer updates go by Email only; SMS/WhatsApp remain so older history rows still read. */
export type CommunicationChannel = 'SMS' | 'Email' | 'WhatsApp';
export type TroubleshootResult = 'Passed' | 'Failed' | 'Not Applicable' | 'Pending';
export type AttachmentType = 'photo' | 'video' | 'doc' | 'image';
export type UserRole = 'ADMIN' | 'SUPPORT_AGENT' | 'ENGINEER' | 'MANAGER';

export interface Customer {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
  customerType: CustomerType;
  vehicleMake: string;
  vehicleModel: string;
  chargerIds: string[];
  activeTickets: number;
  warrantyStatus: WarrantyStatus | 'N/A';
  lastServiceDate: string | null;
}

export interface Charger {
  id: string;
  model: string;
  type: ChargerType;
  power: string;
  installDate: string;
  warrantyStart: string;
  warrantyEnd: string;
  /** Where the warranty start comes from; warrantyYears is null for older chargers and hand-entered dates. */
  invoiceDate: string | null;
  warrantyBasis: WarrantyBasis;
  warrantyYears: number | null;
  /** Empty when not recorded. */
  firmware: string;
  status: ChargerStatus;
  lastMaintenance: string;
  customerId: string;
  location: string;
  address?: string;
  replacedFromSerial?: string | null;
  /** Serial of the unit that replaced this one, when status is 'Replaced'. */
  replacedBySerial?: string | null;
}

export interface Engineer {
  id: string;
  name: string;
  empId: string;
  location: string;
  /** null when not specified. */
  specialization: EngineerSpecialization | null;
  status: EngineerAvailability;
  phone: string;
  openTicketsCount: number;
  totalTickets: number;
}

export interface TimelineEvent {
  time: string;
  actor: string;
  text: string;
}

export interface TicketComment {
  time: string;
  author: string;
  text: string;
}

export interface CommunicationLogEntry {
  channel: CommunicationChannel;
  time: string;
  message: string;
}

export interface TroubleshootingStep {
  step: string;
  result: TroubleshootResult;
}

export interface EscalationInfo {
  level: EscalationLevel;
  reason: string;
  comments: string;
  raisedAt: string;
}

export interface Attachment {
  name: string;
  type: AttachmentType;
  // The fields below are only present on attachments returned by the API (not on create payloads).
  id?: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  uploadedBy?: string | null; // uploader's display name
  createdAt?: string;
  /** True when a real file is stored for this attachment and can be fetched from /attachments/:id/download. */
  downloadable?: boolean;
  /** Set on field-service evidence: the engineer's selfie, the FRS report photo or an installed-and-working photo. */
  purpose?: AttachmentPurpose | null;
  /** Where the selfie was taken (from the engineer's device). */
  latitude?: number | null;
  longitude?: number | null;
  gpsAccuracyM?: number | null;
}

export type AttachmentPurpose = 'selfie' | 'frs' | 'working';

/** Readings and evidence an engineer must record before a ticket with an engineer can be resolved. */
export interface ServiceReport {
  neVoltage: number | null;
  npVoltage: number | null;
  inputVoltage: number | null;
  outputVoltage: number | null;
  outputCurrent: number | null;
  outputPowerKw: number | null;
  earthResistance: number | null;
  temperatureC: number | null;
  otherReadings: string;
  updatedBy: string;
  updatedAt: string | null;
  /** Labels of what is still missing; empty when the ticket can be closed. */
  missing: string[];
  /** False when the ticket has no engineer, so no field report is needed to resolve it. */
  required: boolean;
}

export interface Ticket {
  id: string;
  customerId: string;
  chargerId: string | null;
  category: ComplaintCategory;
  subCategory: string;
  description: string;
  priority: Priority;
  source: TicketSource;
  status: TicketStatus;
  assignedEngineerId: string | null;
  createdDate: string;
  slaHours: number;
  /** created date + SLA hours (see utils/sla.ts). */
  slaDueAt: string;
  slaState: 'On Track' | 'At Risk' | 'Overdue' | 'Completed';
  attachments: Attachment[];
  troubleshooting: TroubleshootingStep[];
  comments: TicketComment[];
  communications: CommunicationLogEntry[];
  escalation: EscalationInfo | null;
  diagnosis: string;
  rootCause: string;
  actionTaken: string;
  timeline: TimelineEvent[];
  serviceReport: ServiceReport;
}

export interface CreateTicketInput {
  customerId: string;
  chargerId: string | null;
  category: ComplaintCategory;
  subCategory?: string;
  description: string;
  priority: Priority;
  source: TicketSource;
  attachments?: Attachment[];
}

export type UpdateTicketInput = Partial<
  Pick<Ticket, 'status' | 'priority' | 'diagnosis' | 'rootCause' | 'actionTaken' | 'description' | 'category' | 'subCategory' | 'source'>
>;

export interface WarrantyRecord {
  chargerId: string;
  customerId: string;
  model: string;
  warrantyStart: string;
  warrantyEnd: string;
  invoiceDate: string | null;
  installDate: string;
  warrantyBasis: WarrantyBasis;
  warrantyYears: number | null;
  status: WarrantyStatus;
  daysLeft: number;
}

export type WarrantyPaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded';

export interface WarrantyTransaction {
  id: string;
  txnNumber: string;
  chargerId: string;
  customerId: string;
  planYears: number;
  amount: number;
  paymentMode: string;
  paymentStatus: WarrantyPaymentStatus;
  paymentRef: string;
  /** YYYY-MM-DD */
  purchasedAt: string;
  notes: string;
  /** Set once a Paid purchase has extended the charger's warranty. */
  extendedFrom: string | null;
  extendedTo: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceHistoryRecord {
  ticketId: string;
  customerId: string;
  chargerId: string | null;
  category: string;
  engineerId: string | null;
  diagnosis: string;
  actionTaken: string;
  date: string;
}

export interface StatCardData {
  label: string;
  value: number;
  icon: string;
  /** Optional in-app route the card opens when clicked. */
  link?: string;
}

export interface DistributionSlice {
  label: string;
  value: number;
  tone?: string;
}

export interface TrendPoint {
  label: string;
  value: number;
}

// ===================== Auth =====================

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  engineerId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
