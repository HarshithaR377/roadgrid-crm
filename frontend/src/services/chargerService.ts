import type { Charger } from '@/types/charger';
import type { ChargerStatus, ChargerType } from '@/types/common';
import { del, get, post, put } from './apiClient';

export async function getChargers(): Promise<Charger[]> {
  return get<Charger[]>('/chargers');
}

export async function getChargerById(id: string): Promise<Charger> {
  return get<Charger>(`/chargers/${encodeURIComponent(id)}`);
}

export async function getChargersByCustomer(customerId: string): Promise<Charger[]> {
  return get<Charger[]>(`/chargers?customerId=${encodeURIComponent(customerId)}`);
}

export interface ChargerInput {
  id: string; // serial number
  model: string;
  type: ChargerType;
  power: string;
  installDate: string; // yyyy-mm-dd
  warrantyStart: string;
  warrantyEnd: string;
  firmware: string;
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
