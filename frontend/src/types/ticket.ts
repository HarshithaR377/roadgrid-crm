import type {
  Attachment,
  CommunicationChannel,
  ComplaintCategory,
  EscalationLevel,
  Priority,
  TicketSource,
  TicketStatus,
  TroubleshootResult,
} from './common';

export interface TimelineEvent {
  time: string; // ISO datetime string
  actor: string;
  text: string;
}

export interface TicketComment {
  time: string; // ISO datetime string
  author: string;
  text: string;
}

export interface CommunicationLogEntry {
  channel: CommunicationChannel;
  time: string; // ISO datetime string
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
  raisedAt: string; // ISO datetime string
}

export interface Ticket {
  id: string; // e.g. RG-TKT-2026-00125
  customerId: string;
  chargerId: string | null;
  category: ComplaintCategory;
  subCategory: string;
  description: string;
  priority: Priority;
  source: TicketSource;
  status: TicketStatus;
  assignedEngineerId: string | null;
  createdDate: string; // ISO datetime string
  slaHours: number;
  /** Set by the API (created date + SLA hours). Optional only because the old mock seed data lacks it. */
  slaDueAt?: string; // ISO datetime string
  slaState?: SlaState['label'];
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

/** The engineer's field service report; a ticket with an engineer can't be resolved until it is complete. */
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
  /** What is still missing; empty when the ticket can be closed. */
  missing: string[];
  /** False when no engineer is assigned (no field report needed). */
  required: boolean;
}

export type ServiceReportInput = Partial<Omit<ServiceReport, 'updatedBy' | 'updatedAt' | 'missing' | 'required'>>;

/** Payload for creating a ticket via the Raise Complaint workflow */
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

/** Partial update payload for generic ticket field patches */
export type UpdateTicketInput = Partial<
  Pick<Ticket, 'status' | 'priority' | 'diagnosis' | 'rootCause' | 'actionTaken' | 'description' | 'category' | 'subCategory' | 'source'>
>;

export interface SlaState {
  /** Same states as the backend (utils/sla.ts). Resolved tickets are always 'Completed'. */
  label: 'On Track' | 'At Risk' | 'Overdue' | 'Completed';
  tone: 'good' | 'warn' | 'bad' | 'done';
  dueAt?: string; // ISO datetime string
  /** Minutes until the deadline (negative once overdue); absent for completed tickets. */
  minutesLeft?: number;
}

/** Values of the `sla` filter, matching GET /tickets?sla=… */
export type SlaFilter = 'on_track' | 'at_risk' | 'overdue' | 'completed';
