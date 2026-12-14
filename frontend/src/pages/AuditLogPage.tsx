import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { AUDIT_ACTION_LABELS, AuditChangeList, auditActionTone, fmtAuditTime } from '@/components/common/AuditHistory';
import { getAuditLogsPage } from '@/services/auditService';
import { usePagedFetch, useListState } from '@/hooks/useListState';
import type { AuditAction, AuditEntity, AuditLogEntry } from '@/types/audit';

const ENTITY_LABELS: Record<AuditEntity, string> = {
  customer: 'Customer',
  charger: 'Charger',
  ticket: 'Ticket',
  user: 'User login',
  warranty_transaction: 'Warranty purchase',
};
const FILTER_KEYS = ['entityType', 'action', 'from', 'to'] as const;

/** Where clicking a record id goes (users have no page of their own; they live in Settings). */
function recordPath(e: AuditLogEntry): string | null {
  if (e.action === 'delete') return null;
  if (e.entityType === 'customer') return `/customers/${e.entityId}`;
  if (e.entityType === 'ticket') return `/tickets/${e.entityId}`;
  if (e.entityType === 'charger') return `/chargers?open=${encodeURIComponent(e.entityId)}`;
  if (e.entityType === 'warranty_transaction') return '/warranty?tab=transactions';
  return null;
}

export function AuditLogPage() {
  const navigate = useNavigate();
  const list = useListState({ sortBy: 'createdAt', sortDir: 'desc' }, FILTER_KEYS);
  const f = list.filters;
  const dateOrUndef = (v: string) => (v && v !== 'All' ? v : undefined);

  const { result, loading, error } = usePagedFetch(
    () =>
      getAuditLogsPage(
        {
          entityType: f.entityType as AuditEntity | 'All',
          action: f.action as AuditAction | 'All',
          q: list.q || undefined,
          from: dateOrUndef(f.from),
          to: dateOrUndef(f.to),
        },
        { page: list.page, pageSize: list.pageSize, sortBy: list.sortBy, sortDir: list.sortDir },
      ),
    [f.entityType, f.action, f.from, f.to, list.q, list.page, list.pageSize, list.sortBy, list.sortDir],
  );

  const columns: DataTableColumn<AuditLogEntry>[] = [
    {
      key: 'when',
      header: 'When',
      sortKey: 'createdAt',
      firstSortDir: 'desc',
      width: '150px',
      render: (e) => <span className="cell-sub">{fmtAuditTime(e.createdAt)}</span>,
    },
    {
      key: 'record',
      header: 'Record',
      sortKey: 'entityType',
      render: (e) => {
        const path = recordPath(e);
        return (
          <>
            <div className="cell-sub">{ENTITY_LABELS[e.entityType]}</div>
            {path ? (
              <span
                className="cell-link"
                onClick={(ev) => {
                  ev.stopPropagation();
                  navigate(path);
                }}
              >
                {e.entityId}
              </span>
            ) : (
              <span>{e.entityType === 'user' ? 'User account' : e.entityId}</span>
            )}
          </>
        );
      },
    },
    {
      key: 'action',
      header: 'Action',
      sortKey: 'action',
      render: (e) => <Badge tone={auditActionTone(e.action)}>{AUDIT_ACTION_LABELS[e.action] ?? e.action}</Badge>,
    },
    {
      key: 'actor',
      header: 'By',
      sortKey: 'actor',
      render: (e) => (
        <>
          {e.actorName}
          {e.actorRole && <div className="cell-sub">{e.actorRole.replace('_', ' ')}</div>}
        </>
      ),
    },
    { key: 'changes', header: 'Changes', render: (e) => <AuditChangeList changes={e.changes} action={e.action} /> },
  ];

  return (
    <div>
      <div className="toolbar">
        <div className="search-box" style={{ width: 220 }}>
          <Icon name="search" size={15} />
          <input placeholder="Record id…" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
        </div>
        <select className="select-input" value={f.entityType} onChange={(e) => list.setFilter('entityType', e.target.value)}>
          <option value="All">All Records</option>
          {(Object.keys(ENTITY_LABELS) as AuditEntity[]).map((k) => (
            <option key={k} value={k}>
              {ENTITY_LABELS[k]}
            </option>
          ))}
        </select>
        <select className="select-input" value={f.action} onChange={(e) => list.setFilter('action', e.target.value)}>
          <option value="All">All Actions</option>
          {(Object.keys(AUDIT_ACTION_LABELS) as AuditAction[]).map((k) => (
            <option key={k} value={k}>
              {AUDIT_ACTION_LABELS[k]}
            </option>
          ))}
        </select>
        <label className="cell-sub">
          From{' '}
          <input type="date" className="select-input" value={dateOrUndef(f.from) ?? ''} onChange={(e) => list.setFilter('from', e.target.value)} />
        </label>
        <label className="cell-sub">
          To{' '}
          <input type="date" className="select-input" value={dateOrUndef(f.to) ?? ''} onChange={(e) => list.setFilter('to', e.target.value)} />
        </label>
        <span style={{ color: 'var(--ink-faint)', fontSize: 12.5, marginLeft: 'auto' }}>{result ? `${result.total} entries` : ''}</span>
      </div>
      {error && (
        <div className="cell-sub" style={{ color: 'var(--red)', marginBottom: 10 }}>
          Could not load the audit log: {error}
        </div>
      )}
      <div className="card">
        <DataTable
          columns={columns}
          rows={result?.data ?? []}
          rowKey={(e) => String(e.id)}
          emptyMessage="No audit entries match these filters."
          sort={{ sortBy: list.sortBy, sortDir: list.sortDir }}
          onSortChange={list.toggleSort}
          loading={loading}
          footer={
            <Pagination
              page={list.page}
              pageSize={list.pageSize}
              total={result?.total ?? 0}
              onPageChange={list.setPage}
              onPageSizeChange={list.setPageSize}
              noun="entry"
              nounPlural="entries"
            />
          }
        />
      </div>
    </div>
  );
}
