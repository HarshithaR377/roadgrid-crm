import type { Charger } from '@/types/charger';
import { get } from './apiClient';

export async function getChargers(): Promise<Charger[]> {
  return get<Charger[]>('/chargers');
}

export async function getChargerById(id: string): Promise<Charger> {
  return get<Charger>(`/chargers/${encodeURIComponent(id)}`);
}

export async function getChargersByCustomer(customerId: string): Promise<Charger[]> {
  return get<Charger[]>(`/chargers?customerId=${encodeURIComponent(customerId)}`);
}
