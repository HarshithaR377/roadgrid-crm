export interface ServiceHistoryRecord {
  ticketId: string;
  customerId: string;
  chargerId: string | null;
  category: string;
  engineerId: string | null;
  diagnosis: string;
  actionTaken: string;
  date: string; // ISO datetime string
}
