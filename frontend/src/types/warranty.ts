import type { WarrantyStatus } from './common';

export interface WarrantyRecord {
  chargerId: string;
  customerId: string;
  model: string;
  warrantyStart: string; // ISO date string
  warrantyEnd: string; // ISO date string
  status: WarrantyStatus;
  daysLeft: number;
}
