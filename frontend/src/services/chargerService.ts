import type { Charger } from '@/types/charger';
import type { ChargerStatus, ChargerType, ListParams, Paged, WarrantyBasis } from '@/types/common';
import { del, get, post, put } from './apiClient';
import { listParamsQuery, toQueryString } from './listParams';

export interface ChargerFilters {
  q?: string;
  status?: ChargerStatus | 'All';
  customerId?: string;
}

/** Every charger ("all" mode) — for the app-wide lookups and dropdowns. */
export async function getChargers(): Promise<Charger[]> {
  return (await get<Paged<Charger>>('/chargers?all=true')).data;
}

/** One page for the Chargers list screen. */
export async function getChargersPage(filters: ChargerFilters, list: ListParams = {}): Promise<Paged<Charger>> {
  return get<Paged<Charger>>(
    `/chargers${toQueryString({ q: filters.q, status: filters.status, customerId: filters.customerId, ...listParamsQuery(list) })}`,
  );
}

export async function getChargerById(id: string): Promise<Charger> {
  return get<Charger>(`/chargers/${encodeURIComponent(id)}`);
}

export async function getChargersByCustomer(customerId: string): Promise<Charger[]> {
  return (await get<Paged<Charger>>(`/chargers${toQueryString({ customerId, all: true })}`)).data;
}

export interface ChargerInput {
  id: string; // serial number
  model: string;
  type: ChargerType;
  power: string;
  installDate: string; // yyyy-mm-dd
  /** With warrantyYears the server works the dates out; without it, give warrantyStart and warrantyEnd. */
  invoiceDate?: string | null; // yyyy-mm-dd
  warrantyBasis?: WarrantyBasis;
  warrantyYears?: number | null;
  warrantyStart?: string;
  warrantyEnd?: string;
  /** Optional. */
  firmware?: string;
  status?: ChargerStatus;
  lastMaintenance?: string | null;
  customerId: string;
  location: string;
  address?: string;
}

export async function createCharger(input: ChargerInput): Promise<Charger> {
  return post<Charger>('/chargers', input);
}

/** The serial number can't be changed, so it isn't part of the patch. */
export async function updateCharger(id: string, patch: Partial<Omit<ChargerInput, 'id'>>): Promise<Charger> {
  return put<Charger>(`/chargers/${encodeURIComponent(id)}`, patch);
}

/** Admin-only. Rejected with 409 while tickets or service history reference the charger. */
export async function deleteCharger(id: string): Promise<void> {
  return del(`/chargers/${encodeURIComponent(id)}`);
}

export interface ReplaceChargerInput {
  newSerial: string;
  model?: string;
  type?: ChargerType;
  power?: string;
  firmware?: string;
  installDate?: string; // yyyy-mm-dd
  reason: string;
}

/**
 * ADMIN / SUPPORT_AGENT. Creates the replacement unit at the same customer and site and marks this one
 * 'Replaced', in one step. The new unit keeps the old one's remaining warranty.
 */
export async function replaceCharger(id: string, input: ReplaceChargerInput): Promise<{ oldCharger: Charger; newCharger: Charger }> {
  return post(`/chargers/${encodeURIComponent(id)}/replace`, input);
}
