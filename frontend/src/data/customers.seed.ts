/** Base customer records, before computed fields (chargerIds, activeTickets, warrantyStatus...) are attached. */
export interface CustomerSeed {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
}

export const CUSTOMERS_SEED: CustomerSeed[] = [
  { id: 'RG-CUS-0001', name: 'ABC Charging Solutions', company: 'ABC Charging Solutions Pvt Ltd', phone: '+91 90080 12345', email: 'ops@abcharging.in', location: 'Bengaluru' },
  { id: 'RG-CUS-0002', name: 'Meera Krishnan', company: 'TATA Motor Limited', phone: '+91 90080 22345', email: 'meera.k@tatamotors.com', location: 'Mumbai' },
  { id: 'RG-CUS-0003', name: 'Chargesol Technologies', company: 'Chargesol Technologies LLP', phone: '+91 90080 32345', email: 'support@chargesol.in', location: 'Pune' },
  { id: 'RG-CUS-0004', name: 'Venkata Ramana', company: 'Amazon Ecom Fleet', phone: '+91 90080 42345', email: 'venkata.r@ecomfleet.in', location: 'Hyderabad' },
  { id: 'RG-CUS-0005', name: 'Balaji Distributors', company: 'Balaji Distributors', phone: '+91 90080 52345', email: 'accounts@balajidist.in', location: 'Chennai' },
  { id: 'RG-CUS-0006', name: 'Ananya Sharma', company: 'JSW MG Motor India Pvt Ltd', phone: '+91 90080 62345', email: 'ananya.sharma@jswmg.in', location: 'Delhi' },
  { id: 'RG-CUS-0007', name: 'Satu Infra Enterprises', company: 'Satu Infra Enterprises', phone: '+91 90080 72345', email: 'infra@satuinfra.in', location: 'Bengaluru' },
  { id: 'RG-CUS-0008', name: 'VinFast India Mobility', company: 'VinFast India Mobility Pvt Ltd', phone: '+91 90080 82345', email: 'fleet@vinfast.in', location: 'Chennai' },
  { id: 'RG-CUS-0009', name: 'Greenline Logistics', company: 'Greenline Logistics Pvt Ltd', phone: '+91 90080 92345', email: 'facilities@greenline.in', location: 'Hyderabad' },
  { id: 'RG-CUS-0010', name: 'Metro Fleet Services', company: 'Metro Fleet Services', phone: '+91 90081 02345', email: 'ops@metrofleet.in', location: 'Mumbai' },
  { id: 'RG-CUS-0011', name: 'Urban EV Hub', company: 'Urban EV Hub Pvt Ltd', phone: '+91 90081 12345', email: 'hello@urbanevhub.in', location: 'Pune' },
  { id: 'RG-CUS-0012', name: 'Suryoday Charging Co.', company: 'Suryoday Charging Co.', phone: '+91 90081 22345', email: 'contact@suryoday.in', location: 'Delhi' },
];
