import React from 'react';
import type { Charger } from '@/types/charger';
import { Badge } from '@/components/common/Badge';
import { warrantyInfo } from '@/utils/warranty';

export function WarrantyPill({ charger }: { charger: Charger | null | undefined }) {
  if (!charger) return null;
  const w = warrantyInfo(charger);
  const tone = w.status === 'Active' ? 'green' : w.status === 'Expiring Soon' ? 'amber' : 'red';
  const label = w.status === 'Active' ? 'ACTIVE' : w.status === 'Expiring Soon' ? 'EXPIRING SOON' : 'EXPIRED';
  return (
    <Badge tone={tone} dot>
      Warranty: {label}
    </Badge>
  );
}
