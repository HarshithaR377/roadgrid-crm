import { apiFetch } from './apiClient';

/** Charger Management: read-only live data from the company Roadgrid CMS (backend: GET /api/cms/overview). */

export interface CmsPort {
  seq: number | null;
  connectorType: string;
  operational: string;
  busy: boolean;
  preparing: boolean;
  faultCode: string | null;
}

export interface CmsCharger {
  cmsId: number | null;
  cpIdentity: string;
  label: string;
  name: string;
  station: string;
  chargerType: string;
  outputType: string;
  capacityKw: number | null;
  ocppVersion: string;
  ocppStatus: string;
  connected: boolean;
  status: string;
  reportedAt: string | null;
  ports: CmsPort[];
  /** The matching CRM charger, when the charge point ID equals a CRM charger ID. */
  crmChargerId: string | null;
  crmCustomer: string | null;
}

export interface CmsSession {
  transactionId: number | null;
  bookingId: number | null;
  cpIdentity: string;
  connectorId: number | null;
  station: string;
  startedAt: string | null;
  lastUpdate: string | null;
  soc: number | null;
  kwh: number | null;
  crmChargerId: string | null;
}

export interface CmsAlarm {
  cpIdentity: string;
  connectorId: number | null;
  status: string;
  location: string;
  time: string | null;
  crmChargerId: string | null;
}

export interface CmsOverview {
  configured: boolean;
  source: string;
  fetchedAt: string | null;
  error: string | null;
  summary: { total: number; connected: number; disconnected: number; chargingNow: number; alarms: number };
  chargers: CmsCharger[];
  sessions: CmsSession[];
  alarms: CmsAlarm[];
}

export const cmsService = {
  overview: () => apiFetch<CmsOverview>('/cms/overview'),
};
