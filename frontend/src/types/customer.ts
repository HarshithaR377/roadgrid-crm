import type { CustomerType, WarrantyStatus } from './common';

export interface Customer {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
  customerType: CustomerType;
  vehicleMake: string;
  vehicleModel: string;
  /** Denormalized fields, computed by the service layer from related chargers/tickets */
  chargerIds: string[];
  activeTickets: number;
  warrantyStatus: WarrantyStatus | 'N/A';
  lastServiceDate: string | null; // ISO date string
}

/** Shape accepted when registering a customer inline from the Raise Ticket flow */
export interface CustomerSummary {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
}
