import type { DistributionSlice, StatCardData, TrendPoint } from '@/types/reports';
import { get } from './apiClient';

export async function getDashboardStats(): Promise<StatCardData[]> {
  return get<StatCardData[]>('/dashboard');
}

export async function getStatusDistribution(): Promise<DistributionSlice[]> {
  return get<DistributionSlice[]>('/dashboard/status-distribution');
}

export async function getCategoryDistribution(): Promise<DistributionSlice[]> {
  return get<DistributionSlice[]>('/dashboard/category-distribution');
}

export async function getTicketsOverTime(days = 14): Promise<TrendPoint[]> {
  return get<TrendPoint[]>(`/dashboard/tickets-over-time?days=${days}`);
}

export interface ReportsBundle {
  byCategory: DistributionSlice[];
  byLocation: DistributionSlice[];
  byProduct: DistributionSlice[];
  engineerPerformance: DistributionSlice[];
  warrantyVsNonWarranty: DistributionSlice[];
  slaCompliance: DistributionSlice[];
  monthlyVolume: TrendPoint[];
  repeatComplaints: DistributionSlice[];
}

export async function getReportsBundle(): Promise<ReportsBundle> {
  return get<ReportsBundle>('/reports');
}
