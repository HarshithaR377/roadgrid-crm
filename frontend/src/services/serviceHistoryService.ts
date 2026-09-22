import type { ServiceHistoryRecord } from '@/types/serviceHistory';
import { get } from './apiClient';

export async function getServiceHistory(): Promise<ServiceHistoryRecord[]> {
  return get<ServiceHistoryRecord[]>('/service-history');
}
