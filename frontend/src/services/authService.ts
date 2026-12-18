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

/** Changes the signed-in user's password. The server signs out other sessions and returns a new token for this one. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const { token } = await post<{ token: string }>('/auth/change-password', { currentPassword, newPassword });
  setAuthToken(token);
}

/** Asks for a reset link. The answer is the same whether or not the email has an account. */
/** Forgot password: the chosen password waits for an admin to approve it (no email is sent). */
export async function requestPasswordReset(email: string, newPassword: string, confirmPassword: string): Promise<string> {
  return (await post<{ message: string }>('/auth/forgot-password', { email, newPassword, confirmPassword })).message;
}

/** Sets a new password with the one-time token from the reset email. */
export async function resetPassword(token: string, newPassword: string): Promise<string> {
  return (await post<{ message: string }>('/auth/reset-password', { token, newPassword })).message;
}
