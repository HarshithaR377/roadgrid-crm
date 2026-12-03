import { get } from './apiClient';
import { listParamsQuery, toQueryString } from './listParams';
import type { ListParams, Paged } from '@/types/common';
import type { AuditEntity, AuditFilters, AuditLogEntry } from '@/types/audit';

/** GET /audit-logs (ADMIN and MANAGER only). */
export async function getAuditLogsPage(filters: AuditFilters, list: ListParams = {}): Promise<Paged<AuditLogEntry>> {
  return get<Paged<AuditLogEntry>>(`/audit-logs${toQueryString({ ...filters, ...listParamsQuery(list) })}`);
}

/** Change history of one record, newest first (first 100 entries). */
export async function getEntityHistory(entityType: AuditEntity, entityId: string): Promise<AuditLogEntry[]> {
  return (await getAuditLogsPage({ entityType, entityId }, { pageSize: 100, sortBy: 'createdAt', sortDir: 'desc' })).data;
}
