import type { Customer } from '@/types/customer';
import { get, post, put } from './apiClient';

export async function getCustomers(): Promise<Customer[]> {
  return get<Customer[]>('/customers');
}

export async function getCustomerById(id: string): Promise<Customer> {
  return get<Customer>(`/customers/${encodeURIComponent(id)}`);
}

export async function searchCustomers(query: string): Promise<Customer[]> {
  const q = query.trim();
  if (!q) return [];
  return get<Customer[]>(`/customers?q=${encodeURIComponent(q)}`);
}

export interface CreateCustomerInput {
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
}

export async function createCustomer(input: CreateCustomerInput): Promise<Customer> {
  return post<Customer>('/customers', input);
}

export async function updateCustomer(id: string, patch: Partial<CreateCustomerInput>): Promise<Customer> {
  return put<Customer>(`/customers/${encodeURIComponent(id)}`, patch);
}
