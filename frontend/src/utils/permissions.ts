import type { UserRole } from '@/services/authService';

// UI mirrors of the backend requireRole() rules — the backend still enforces them; these only
// decide which buttons to show.

/** Create / edit customers and chargers. */
export function canEditRecords(role: UserRole | undefined): boolean {
  return role === 'ADMIN' || role === 'SUPPORT_AGENT';
}

/** Delete customers, chargers, engineers and tickets; manage engineers and users. */
export function isAdmin(role: UserRole | undefined): boolean {
  return role === 'ADMIN';
}

/** Edit a ticket's description, category, sub-category and source. */
export function canEditTicketDetails(role: UserRole | undefined): boolean {
  return role === 'ADMIN' || role === 'SUPPORT_AGENT' || role === 'MANAGER';
}

/** Email a customer update from a ticket's Communication tab. */
export function canSendCustomerUpdates(role: UserRole | undefined): boolean {
  return role === 'ADMIN' || role === 'SUPPORT_AGENT' || role === 'MANAGER';
}

/** See the audit log and record change history (GET /audit-logs). */
export function canViewAudit(role: UserRole | undefined): boolean {
  return role === 'ADMIN' || role === 'MANAGER';
}

/** Download CSV / Excel exports (the /export endpoints). */
export function canExport(role: UserRole | undefined): boolean {
  return role === 'ADMIN' || role === 'MANAGER' || role === 'SUPPORT_AGENT';
}

/** Turns any thrown value into a message for a toast. */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
