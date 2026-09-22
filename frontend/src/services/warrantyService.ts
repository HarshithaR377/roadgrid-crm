import type { WarrantyRecord } from '@/types/warranty';
import { get } from './apiClient';

export async function getWarrantyRecords(): Promise<WarrantyRecord[]> {
  return get<WarrantyRecord[]>('/warranty');
}
