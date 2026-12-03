import type { ListParams } from '@/types/common';

/**
 * Builds a query string from list (page/sort) params plus resource filters.
 * Empty values and the 'All' sentinel used by the filter dropdowns are left out.
 */
export function toQueryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === 'All') continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export function listParamsQuery(list: ListParams = {}) {
  return { page: list.page, pageSize: list.pageSize, sortBy: list.sortBy, sortDir: list.sortDir };
}
