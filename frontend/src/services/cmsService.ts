import { apiFetch } from './apiClient';

/** Charger Management: live OCPP status and commands (backend: /api/cms). */

export interface LiveConnector {
  connectorId: number;
  status: string;
  errorCode: string;
  info: string;
  updatedAt: string;
}

export interface LiveCharger {
  id: string;
  model: string;
  type: string;
  power: string;
  location: string;
  crm_status: string;
  customer_name: string | null;
  connected: boolean;
  vendor: string | null;
  ocpp_model: string | null;
  firmware: string | null;
  last_seen_at: string | null;
  last_boot_at: string | null;
  connected_at: string | null;
  connectors: LiveConnector[];
}

export interface OcppTransaction {
  id: number;
  connector_id: number;
  id_tag: string;
  meter_start: number;
  meter_stop: number | null;
  started_at: string;
  stopped_at: string | null;
  stop_reason: string | null;
}

export interface OcppCommand {
  id: number;
  action: string;
  payload: Record<string, unknown>;
  response: unknown;
  error: string | null;
  sent_by_name: string | null;
  sent_at: string;
}

export interface LiveChargerDetail {
  connected: boolean;
  transactions: OcppTransaction[];
  commands: OcppCommand[];
}

const path = (id: string) => `/cms/chargers/${encodeURIComponent(id)}`;

export const cmsService = {
  list: () => apiFetch<LiveCharger[]>('/cms/chargers'),
  detail: (id: string) => apiFetch<LiveChargerDetail>(path(id)),
  send: (id: string, action: string, payload: object) =>
    apiFetch<{ action: string; response: unknown }>(`${path(id)}/commands`, {
      method: 'POST',
      body: JSON.stringify({ action, payload }),
    }),
};
