import type { UserRole } from '@/services/authService';

export type AuditEntity = 'customer' | 'charger' | 'ticket' | 'user' | 'warranty_transaction';

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'deactivate'
  | 'assign'
  | 'status_change'
  | 'priority_change'
  | 'escalate'
  | 'resolve'
  | 'close'
  | 'replace';

/** Only the columns that changed: { column: { from, to } }. Never contains passwords. */
export type AuditChanges = Record<string, { from: unknown; to: unknown }>;

export interface AuditLogEntry {
  id: number;
  entityType: AuditEntity;
  entityId: string;
  action: AuditAction;
  actorUserId: string | null;
  actorName: string;
  actorRole: UserRole | null;
  changes: AuditChanges;
  createdAt: string; // ISO datetime
}

export interface AuditFilters {
  entityType?: AuditEntity | 'All';
  entityId?: string;
  /** Partial match on the record id. */
  q?: string;
  action?: AuditAction | 'All';
  actorUserId?: string;
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
}
