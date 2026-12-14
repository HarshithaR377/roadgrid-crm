import type { Charger } from '@/types/charger';
import { CHARGER_MODELS } from './constants';
import { daysAgo, iso } from '@/utils/date';

/**
 * [customerId, modelKey, status, installOffsetDays, warrantyYears, firmware, lastMaintOffsetDays]
 */
type ChargerSeedRow = [string, string, Charger['status'], number, number, string, number];

const CHARGER_SEED: ChargerSeedRow[] = [
  ['RG-CUS-0001', 'DC120', 'Online', 620, 3, 'v4.2.1', 12],
  ['RG-CUS-0001', 'AC7', 'Online', 400, 2, 'v3.8.0', 40],
  ['RG-CUS-0002', 'DC60', 'Fault', 210, 2, 'v4.1.0', 3],
  ['RG-CUS-0002', 'DC120', 'Online', 900, 3, 'v4.2.1', 55],
  ['RG-CUS-0003', 'AC7', 'Online', 150, 2, 'v3.9.2', 20],
  ['RG-CUS-0004', 'DC60', 'Online', 500, 2, 'v4.0.5', 33],
  ['RG-CUS-0004', 'AC7', 'Offline', 60, 2, 'v3.9.2', 8],
  ['RG-CUS-0005', 'AC7', 'Online', 1100, 3, 'v3.5.0', 200],
  ['RG-CUS-0006', 'DC120', 'Under Maintenance', 320, 3, 'v4.2.0', 1],
  ['RG-CUS-0006', 'DC60', 'Online', 320, 2, 'v4.0.5', 45],
  ['RG-CUS-0007', 'AC7', 'Online', 90, 2, 'v3.9.2', 15],
  ['RG-CUS-0008', 'DC60', 'Fault', 730, 2, 'v3.7.0', 5],
  ['RG-CUS-0009', 'AC7', 'Online', 45, 2, 'v3.9.2', 10],
  ['RG-CUS-0010', 'DC120', 'Online', 250, 3, 'v4.2.1', 28],
  ['RG-CUS-0010', 'AC7', 'Online', 250, 2, 'v3.9.2', 28],
  ['RG-CUS-0011', 'DC60', 'Online', 180, 2, 'v4.0.5', 22],
  ['RG-CUS-0012', 'AC7', 'Offline', 950, 2, 'v3.5.0', 300],
];

function serialFor(modelKey: string, n: number): string {
  const code = modelKey === 'AC7' ? 'AC-7' : modelKey === 'DC60' ? 'DC-60' : 'DC-120';
  return `RG-${code}-${10000 + n}`;
}

export function buildChargers(): Charger[] {
  return CHARGER_SEED.map((row, i) => {
    const [customerId, modelKey, status, installOffsetDays, warrantyYears, firmware, lastMaintOffsetDays] = row;
    const model = CHARGER_MODELS.find((m) => m.key === modelKey)!;
    const installDate = daysAgo(installOffsetDays);
    const warrantyStart = installDate;
    const warrantyEnd = new Date(installDate);
    warrantyEnd.setFullYear(warrantyEnd.getFullYear() + warrantyYears);

    const charger: Charger = {
      id: serialFor(modelKey, i + 1),
      model: model.label,
      type: model.type,
      power: model.power,
      installDate: iso(installDate),
      warrantyStart: iso(warrantyStart),
      warrantyEnd: iso(warrantyEnd),
      invoiceDate: null,
      warrantyBasis: 'installation',
      warrantyYears,
      firmware,
      status,
      lastMaintenance: iso(daysAgo(lastMaintOffsetDays)),
      customerId,
      location: '', // filled in by caller once customers are known
    };
    return charger;
  });
}
