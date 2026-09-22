import type { Engineer } from '@/types/engineer';

/** Base engineer records, before computed workload fields are attached by the service layer. */
export const ENGINEERS_SEED: Omit<Engineer, 'openTicketsCount' | 'totalTickets'>[] = [
  { id: 'ENG-001', name: 'Rahul Kumar', empId: 'RG-EMP-1042', location: 'Bengaluru', specialization: 'DC Chargers', status: 'Available', phone: '+91 98450 11223' },
  { id: 'ENG-002', name: 'Arjun Rao', empId: 'RG-EMP-1078', location: 'Bengaluru', specialization: 'AC Chargers', status: 'Busy', phone: '+91 98450 22344' },
  { id: 'ENG-003', name: 'Sanjay Mehta', empId: 'RG-EMP-1093', location: 'Mumbai', specialization: 'DC Chargers', status: 'Available', phone: '+91 98450 33455' },
  { id: 'ENG-004', name: 'Priya Nair', empId: 'RG-EMP-1104', location: 'Chennai', specialization: 'AC Chargers', status: 'Available', phone: '+91 98450 44566' },
  { id: 'ENG-005', name: 'Vikram Singh', empId: 'RG-EMP-1119', location: 'Delhi', specialization: 'DC Chargers', status: 'Busy', phone: '+91 98450 55677' },
  { id: 'ENG-006', name: 'Fatima Sheikh', empId: 'RG-EMP-1131', location: 'Pune', specialization: 'AC Chargers', status: 'Available', phone: '+91 98450 66788' },
  { id: 'ENG-007', name: 'Karthik Iyer', empId: 'RG-EMP-1145', location: 'Hyderabad', specialization: 'DC Chargers', status: 'Available', phone: '+91 98450 77899' },
];
