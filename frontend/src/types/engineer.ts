import type { EngineerAvailability, EngineerSpecialization } from './common';

export interface Engineer {
  id: string;
  name: string;
  empId: string;
  location: string;
  specialization: EngineerSpecialization;
  status: EngineerAvailability;
  phone: string;
  /** Denormalized fields, computed by the service layer from tickets */
  openTicketsCount: number;
  totalTickets: number;
}
