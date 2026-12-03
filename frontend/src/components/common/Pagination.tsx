import React from 'react';
import { Icon } from './Icon';
import { PAGE_SIZES } from '@/hooks/useListState';

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  /** Singular noun for the count, e.g. "ticket". */
  noun?: string;
  /** Plural when it isn't noun + "s", e.g. "entries". */
  nounPlural?: string;
}

export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, noun = 'record', nounPlural }: PaginationProps) {
  const plural = nounPlural ?? `${noun}s`;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pagination">
      <span>
        {total === 0 ? `No ${plural}` : `${from}–${to} of ${total} ${total === 1 ? noun : plural}`}
      </span>
      <span className="pg-spacer" />
      <label>
        Rows per page{' '}
        <select className="select-input" value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <span>
        Page {Math.min(page, pages)} of {pages}
      </span>
      <div className="pg-btns">
        <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPageChange(1)} aria-label="First page">
          «
        </button>
        <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
          <Icon name="chevronLeft" size={13} />
        </button>
        <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPageChange(page + 1)} aria-label="Next page">
          <Icon name="chevronRight" size={13} />
        </button>
        <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPageChange(pages)} aria-label="Last page">
          »
        </button>
      </div>
    </div>
  );
}
