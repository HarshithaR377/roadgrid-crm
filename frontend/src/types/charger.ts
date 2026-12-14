import type { ChargerStatus, ChargerType, WarrantyBasis } from './common';

export interface Charger {
  id: string; // serial number, e.g. RG-DC-120-10001
  model: string; // e.g. "DC Fast Charger – 120 kW"
  type: ChargerType;
  power: string; // e.g. "120 kW"
  installDate: string; // ISO date string
  warrantyStart: string; // ISO date string
  warrantyEnd: string; // ISO date string
  invoiceDate: string | null; // ISO date string
  /** The warranty starts on the invoice date or the installation date… */
  warrantyBasis: WarrantyBasis;
  /** …and lasts this many years; null = dates entered by hand (older chargers). */
  warrantyYears: number | null;
  /** Empty when not recorded. */
  firmware: string;
  status: ChargerStatus;
  lastMaintenance: string; // ISO date string
  customerId: string;
  location: string;
  address?: string;
  replacedFromSerial?: string | null;
  /** Serial of the unit that replaced this one (status 'Replaced'). */
  replacedBySerial?: string | null;
}

export interface ChargerModelDef {
  key: string;
  label: string;
  type: ChargerType;
  power: string;
}

export interface WarrantyInfo {
  status: 'Active' | 'Expiring Soon' | 'Expired';
  daysLeft: number;
}
