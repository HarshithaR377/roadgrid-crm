import { downloadFile } from './apiClient';
import { toQueryString } from './listParams';

export type ExportFormat = 'csv' | 'xlsx';
export type ExportResource = 'tickets' | 'customers' | 'chargers' | 'reports';

/**
 * Downloads GET /{resource}/export with the current list filters and sort, so the file matches
 * what the screen shows (every page of it). Allowed for ADMIN, MANAGER and SUPPORT_AGENT.
 */
export function exportData(
  resource: ExportResource,
  format: ExportFormat,
  params: Record<string, string | number | boolean | undefined | null> = {},
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  return downloadFile(`/${resource}/export${toQueryString({ ...params, format })}`, `${resource}-${today}.${format}`);
}
