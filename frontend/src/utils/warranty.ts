import type { Charger, WarrantyInfo } from '@/types/charger';
import { daysBetween, NOW } from './date';

export function warrantyInfo(charger: Pick<Charger, 'warrantyEnd'>, at: Date = NOW): WarrantyInfo {
  const daysLeft = daysBetween(at, new Date(charger.warrantyEnd));
  let status: WarrantyInfo['status'];
  if (daysLeft < 0) status = 'Expired';
  else if (daysLeft <= 60) status = 'Expiring Soon';
  else status = 'Active';
  return { status, daysLeft };
}
