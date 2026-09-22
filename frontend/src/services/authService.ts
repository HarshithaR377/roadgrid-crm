import { get, post, setAuthToken, getAuthToken } from './apiClient';

export type UserRole = 'ADMIN' | 'SUPPORT_AGENT' | 'ENGINEER' | 'MANAGER';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  engineerId: string | null;
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const { token, user } = await post<{ token: string; user: AuthUser }>('/auth/login', { email, password });
  setAuthToken(token);
  return user;
}

export function logout(): void {
  setAuthToken(null);
}

export function isAuthenticated(): boolean {
  return Boolean(getAuthToken());
}

export async function getCurrentUser(): Promise<AuthUser> {
  return get<AuthUser>('/auth/me');
}
