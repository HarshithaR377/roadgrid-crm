import type { UserRole } from './authService';
import { del, get, post, put } from './apiClient';

/** A login as shown on the admin User Management screen (never includes a password). */
export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  engineerId: string | null;
  engineerName: string | null;
  isActive: boolean;
  createdAt: string; // ISO datetime string
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  engineerId?: string | null;
}

export interface UpdateUserInput {
  name?: string;
  email?: string;
  role?: UserRole;
  engineerId?: string | null;
  password?: string; // admin password reset
  isActive?: boolean;
}

// All of these are admin-only on the backend.

export async function getUsers(): Promise<UserRecord[]> {
  return get<UserRecord[]>('/users');
}

export async function createUser(input: CreateUserInput): Promise<UserRecord> {
  return post<UserRecord>('/users', input);
}

export async function updateUser(id: string, patch: UpdateUserInput): Promise<UserRecord> {
  return put<UserRecord>(`/users/${encodeURIComponent(id)}`, patch);
}

/** Deactivates the login (soft delete). Reactivate with updateUser(id, { isActive: true }). */
export async function deactivateUser(id: string): Promise<UserRecord> {
  return del<UserRecord>(`/users/${encodeURIComponent(id)}`);
}

// ---------- Forgot password requests (admin approves the new password) ----------

export interface PasswordResetRequest {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  requestedAt: string; // ISO datetime string
}

export async function getPasswordRequests(): Promise<PasswordResetRequest[]> {
  return get<PasswordResetRequest[]>('/users/password-requests');
}

export async function approvePasswordRequest(id: string): Promise<string> {
  return (await post<{ message: string }>(`/users/password-requests/${encodeURIComponent(id)}/approve`, {})).message;
}

export async function rejectPasswordRequest(id: string): Promise<string> {
  return (await post<{ message: string }>(`/users/password-requests/${encodeURIComponent(id)}/reject`, {})).message;
}
