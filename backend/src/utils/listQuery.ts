import { z } from 'zod';
import { ApiError } from './ApiError';

/** Response shape of every paginated list endpoint. */
export interface Paged<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export interface ListQuery {
  page: number;
  pageSize: number;
  sortDir: 'asc' | 'desc';
  /** `?all=true`: every matching row in one response (full lists for dropdowns and the app's lookups). */
  all: boolean;
  /** SQL ORDER BY body built ONLY from the resource's whitelist — never from raw user input. */
  orderSql: string;
  /** `LIMIT … OFFSET …` for the page, or '' in all-mode. Built from validated integers. */
  limitSql: string;
}

const boolParam = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

/**
 * Parses page / pageSize / sortBy / sortDir / all from a request's query string.
 * `sortable` maps the public sortBy names to fixed SQL expressions; anything else is a 400.
 * `tieBreaker` keeps the order stable between pages when the sort column has equal values.
 */
export function parseListQuery(
  query: Record<string, unknown>,
  sortable: Record<string, string>,
  defaults: { sortBy: string; sortDir: 'asc' | 'desc'; tieBreaker: string },
): ListQuery {
  const keys = Object.keys(sortable) as [string, ...string[]];
  const schema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    sortBy: z.enum(keys).default(defaults.sortBy),
    sortDir: z.enum(['asc', 'desc']).default(defaults.sortDir),
    all: boolParam,
  });
  const parsed = schema.safeParse({
    page: query.page,
    pageSize: query.pageSize,
    sortBy: query.sortBy,
    sortDir: query.sortDir,
    all: query.all,
  });
  if (!parsed.success) {
    throw ApiError.badRequest(
      `Invalid list parameters. page >= 1, pageSize 1–${MAX_PAGE_SIZE}, sortBy one of: ${keys.join(', ')}, sortDir asc|desc`,
      parsed.error.flatten(),
    );
  }
  const { page, pageSize, sortBy, sortDir, all } = parsed.data;
  const dir = sortDir === 'asc' ? 'ASC' : 'DESC';
  const orderSql = `${sortable[sortBy]} ${dir} NULLS LAST, ${defaults.tieBreaker} ${dir}`;
  const limitSql = all ? '' : `LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  return { page: all ? 1 : page, pageSize, sortDir, all, orderSql, limitSql };
}

export function paged<T>(rows: T[], total: number, q: ListQuery): Paged<T> {
  return { data: rows, total, page: q.page, pageSize: q.all ? total : q.pageSize };
}
