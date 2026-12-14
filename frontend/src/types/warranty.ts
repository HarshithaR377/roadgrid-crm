import type { WarrantyBasis, WarrantyStatus } from './common';

export interface WarrantyRecord {
  chargerId: string;
  customerId: string;
  model: string;
  warrantyStart: string; // ISO date string
  warrantyEnd: string; // ISO date string
  invoiceDate: string | null;
  installDate: string;
  warrantyBasis: WarrantyBasis;
  warrantyYears: number | null;
  status: WarrantyStatus;
  daysLeft: number;
}

export type WarrantyPaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded';
export const WARRANTY_PAYMENT_STATUSES: WarrantyPaymentStatus[] = ['Pending', 'Paid', 'Failed', 'Refunded'];

/** An online warranty purchase (e.g. extended warranty) and its payment. */
export interface WarrantyTransaction {
  id: string;
  txnNumber: string;
  chargerId: string;
  customerId: string;
  planYears: number;
  amount: number;
  paymentMode: string;
  paymentStatus: WarrantyPaymentStatus;
  paymentRef: string;
  purchasedAt: string; // YYYY-MM-DD
  notes: string;
  /** Set once a Paid purchase extended the warranty (YYYY-MM-DD). */
  extendedFrom: string | null;
  extendedTo: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}
