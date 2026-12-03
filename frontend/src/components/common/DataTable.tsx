import React from 'react';
import { EmptyState } from './EmptyState';
import type { SortDir } from '@/types/common';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  width?: string;
  /** Server sortBy name. When set (and the table has onSortChange) the header is clickable. */
  sortKey?: string;
  /** Direction used the first time this column is clicked (dates and counts read best newest/largest first). */
  firstSortDir?: SortDir;
}

export interface DataTableSort {
  sortBy: string;
  sortDir: SortDir;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string | undefined;
  emptyMessage?: string;
  sort?: DataTableSort;
  onSortChange?: (sortKey: string, firstDir: SortDir) => void;
  /** Dims the rows while a new page is loading. */
  loading?: boolean;
  /** Rendered under the table, e.g. <Pagination />. */
  footer?: React.ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  rowClassName,
  emptyMessage = 'No records found.',
  sort,
  onSortChange,
  loading = false,
  footer,
}: DataTableProps<T>) {
  return (
    <>
      <div className="table-wrap">
        <table className={'data-table' + (loading ? ' table-loading' : '')}>
          <thead>
            <tr>
              {columns.map((col) => {
                const sortable = !!(col.sortKey && onSortChange);
                const active = sortable && sort?.sortBy === col.sortKey;
                const ariaSort = active ? (sort!.sortDir === 'asc' ? 'ascending' : 'descending') : sortable ? 'none' : undefined;
                return (
                  <th
                    key={col.key}
                    style={col.width ? { width: col.width } : undefined}
                    className={[sortable ? 'sortable' : '', active ? 'sorted' : ''].filter(Boolean).join(' ') || undefined}
                    aria-sort={ariaSort}
                    onClick={sortable ? () => onSortChange!(col.sortKey!, col.firstSortDir ?? 'asc') : undefined}
                    title={sortable ? 'Sort by ' + col.header : undefined}
                  >
                    {col.header}
                    {sortable && <span className="sort-arrow">{active ? (sort!.sortDir === 'asc' ? '▲' : '▼') : '↕'}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length}>
                  <EmptyState>{loading ? 'Loading…' : emptyMessage}</EmptyState>
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={rowKey(row)} className={rowClassName?.(row)} onClick={() => onRowClick?.(row)}>
                {columns.map((col) => (
                  <td key={col.key}>{col.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </>
  );
}
