import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Paged, SortDir } from '@/types/common';

export const PAGE_SIZES = [10, 20, 50, 100] as const;
const SEARCH_DEBOUNCE_MS = 300;

export interface ListStateDefaults {
  sortBy: string;
  sortDir: SortDir;
  pageSize?: number;
}

/**
 * Page, page size, sort, search text and filters for a list screen, kept in the URL query string
 * (so reload, back/forward and shared links keep the view). Changing a filter, the search or the
 * page size goes back to page 1. The search box updates immediately; the URL (and so the fetch)
 * follows after a short pause in typing.
 */
export function useListState(defaults: ListStateDefaults, filterKeys: readonly string[]) {
  const [params, setParams] = useSearchParams();

  const num = (key: string, fallback: number) => {
    const n = Number(params.get(key));
    return Number.isInteger(n) && n > 0 ? n : fallback;
  };
  const page = num('page', 1);
  const pageSizeRaw = num('pageSize', defaults.pageSize ?? 20);
  const pageSize = (PAGE_SIZES as readonly number[]).includes(pageSizeRaw) ? pageSizeRaw : defaults.pageSize ?? 20;
  const sortBy = params.get('sortBy') || defaults.sortBy;
  const sortDir: SortDir = params.get('sortDir') === 'asc' ? 'asc' : params.get('sortDir') === 'desc' ? 'desc' : defaults.sortDir;
  const q = params.get('q') ?? '';
  const filters: Record<string, string> = {};
  for (const k of filterKeys) filters[k] = params.get(k) ?? 'All';

  const update = useCallback(
    (changes: Record<string, string | number | null>, resetPage: boolean) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(changes)) {
            if (v === null || v === '' || v === 'All') next.delete(k);
            else next.set(k, String(v));
          }
          if (resetPage) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // Search box: local text, pushed to the URL after typing pauses.
  const [searchInput, setSearchInput] = useState(q);
  const lastPushed = useRef(q);
  useEffect(() => {
    // Keep the box in sync when the URL changes from outside (back/forward, a link).
    if (q !== lastPushed.current) {
      lastPushed.current = q;
      setSearchInput(q);
    }
  }, [q]);
  useEffect(() => {
    if (searchInput === lastPushed.current) return;
    const t = window.setTimeout(() => {
      lastPushed.current = searchInput;
      update({ q: searchInput.trim() || null }, true);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchInput, update]);

  return {
    page,
    pageSize,
    sortBy,
    sortDir,
    q,
    filters,
    searchInput,
    setSearchInput,
    setPage: (p: number) => update({ page: p > 1 ? p : null }, false),
    setPageSize: (s: number) => update({ pageSize: s }, true),
    /** Clicking the sorted column flips the direction; a new column starts with its natural direction. */
    toggleSort: (key: string, firstDir: SortDir = 'asc') =>
      update({ sortBy: key, sortDir: key === sortBy ? (sortDir === 'asc' ? 'desc' : 'asc') : firstDir }, true),
    setFilter: (key: string, value: string) => update({ [key]: value }, true),
  };
}

/**
 * Loads one page whenever `deps` change. Keeps the previous rows on screen while the next page loads
 * and ignores responses that arrive after a newer request was made.
 */
export function usePagedFetch<T>(fetchPage: () => Promise<Paged<T>>, deps: unknown[]) {
  const [result, setResult] = useState<Paged<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    fetchPage()
      .then((r) => {
        if (mine !== seq.current) return;
        setResult(r);
        setError(null);
      })
      .catch((err) => {
        if (mine !== seq.current) return;
        setError(err instanceof Error ? err.message : 'Failed to load');
      })
      .finally(() => {
        if (mine === seq.current) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { result, loading, error };
}
