import type { WarrantyPaymentStatus, WarrantyRecord, WarrantyTransaction } from '@/types/warranty';
import { get, post, put } from './apiClient';

export async function getWarrantyRecords(): Promise<WarrantyRecord[]> {
  return get<WarrantyRecord[]>('/warranty');
}

export interface WarrantyTransactionInput {
  chargerId: string;
  planYears: number;
  amount: number;
  paymentMode: string;
  paymentStatus: WarrantyPaymentStatus;
  paymentRef?: string;
  purchasedAt: string; // YYYY-MM-DD
  notes?: string;
}

export async function getWarrantyTransactions(): Promise<WarrantyTransaction[]> {
  return get<WarrantyTransaction[]>('/warranty/transactions');
}

export async function createWarrantyTransaction(input: WarrantyTransactionInput): Promise<WarrantyTransaction> {
  return post<WarrantyTransaction>('/warranty/transactions', input);
}

export async function updateWarrantyTransaction(
  id: string,
  patch: Partial<Omit<WarrantyTransactionInput, 'chargerId'>>,
): Promise<WarrantyTransaction> {
  return put<WarrantyTransaction>(`/warranty/transactions/${encodeURIComponent(id)}`, patch);
}
