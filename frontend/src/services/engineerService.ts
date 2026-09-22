import type { Engineer } from '@/types/engineer';
import { get } from './apiClient';

export async function getEngineers(): Promise<Engineer[]> {
  return get<Engineer[]>('/engineers');
}

export async function getEngineerById(id: string): Promise<Engineer> {
  return get<Engineer>(`/engineers/${encodeURIComponent(id)}`);
}
