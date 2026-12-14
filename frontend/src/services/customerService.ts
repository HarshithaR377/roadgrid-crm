import type { Customer } from '@/types/customer';
import type { CustomerType } from '@/types/common';
import type { ListParams, Paged } from '@/types/common';
import { del, get, post, put } from './apiClient';
import { listParamsQuery, toQueryString } from './listParams';

/** Every customer ("all" mode) — for the app-wide lookups and dropdowns. */
export async function getCustomers(): Promise<Customer[]> {
  return (await get<Paged<Customer>>('/customers?all=true')).data;
}

/** One page for the Customers list screen. `q` searches name, company, location, phone, email and id. */
export async function getCustomersPage(filters: { q?: string }, list: ListParams = {}): Promise<Paged<Customer>> {
  return get<Paged<Customer>>(`/customers${toQueryString({ q: filters.q, ...listParamsQuery(list) })}`);
}

export async function getCustomerById(id: string): Promise<Customer> {
  return get<Customer>(`/customers/${encodeURIComponent(id)}`);
}

/** Lightweight search for pickers: the first 8 matches by name. */
export async function searchCustomers(query: string): Promise<Customer[]> {
  const q = query.trim();
  if (!q) return [];
  return (await getCustomersPage({ q }, { pageSize: 8, sortBy: 'name', sortDir: 'asc' })).data;
}

export interface CreateCustomerInput {
  name: string;
  /** Optional for Individual customers. */
  company: string;
  phone: string;
  email: string;
  location: string;
  customerType?: CustomerType;
  vehicleMake?: string;
  vehicleModel?: string;
}

export interface DuplicateCustomer {
  id: string;
  name: string;
  field: 'phone' | 'email';
}

/** An existing customer with the same phone number (any format) or email, if there is one. */
export async function findDuplicateCustomer(input: { phone?: string; email?: string; exceptId?: string }): Promise<DuplicateCustomer | null> {
  const res = await get<{ duplicate: DuplicateCustomer | null }>(`/customers/check-duplicate${toQueryString(input)}`);
  return res.duplicate;
}

export async function createCustomer(input: CreateCustomerInput): Promise<Customer> {
  return post<Customer>('/customers', input);
}

export async function updateCustomer(id: string, patch: Partial<CreateCustomerInput>): Promise<Customer> {
  return put<Customer>(`/customers/${encodeURIComponent(id)}`, patch);
}

/** Admin-only. Rejected with 409 while the customer still has chargers or tickets. */
export async function deleteCustomer(id: string): Promise<void> {
  return del(`/customers/${encodeURIComponent(id)}`);
}
