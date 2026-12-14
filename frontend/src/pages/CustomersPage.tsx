import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import type { Customer } from '@/types/customer';
import { fmtDate } from '@/utils/date';
import { useAuth } from '@/context/AuthContext';
import { canEditRecords } from '@/utils/permissions';
import { CustomerFormModal } from '@/components/forms/CustomerFormModal';
import { getCustomersPage } from '@/services/customerService';
import { usePagedFetch, useListState } from '@/hooks/useListState';
import { ExportMenu } from '@/components/common/ExportMenu';

export function CustomersPage() {
  const { dataVersion } = useCrmData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);

  const list = useListState({ sortBy: 'name', sortDir: 'asc' }, []);
  const { result, loading, error } = usePagedFetch(
    () => getCustomersPage({ q: list.q }, { page: list.page, pageSize: list.pageSize, sortBy: list.sortBy, sortDir: list.sortDir }),
    [list.q, list.page, list.pageSize, list.sortBy, list.sortDir, dataVersion],
  );
  const rows = result?.data ?? [];

  const columns: DataTableColumn<Customer>[] = [
    {
      key: 'name',
      header: 'Customer',
      sortKey: 'name',
      render: (c) => (
        <>
          <div className="cell-link">{c.name}</div>
          <div className="cell-sub">
            {[c.customerType, c.company, c.id].filter(Boolean).join(' · ')}
          </div>
        </>
      ),
    },
    { key: 'location', header: 'Location', sortKey: 'location', render: (c) => c.location },
    {
      key: 'vehicle',
      header: 'Vehicle',
      render: (c) => [c.vehicleMake, c.vehicleModel].filter(Boolean).join(' ') || <span className="cell-sub">—</span>,
    },
    { key: 'chargers', header: 'Chargers', render: (c) => c.chargerIds.length },
    {
      key: 'activeTickets',
      header: 'Active Tickets',
      sortKey: 'activeTickets',
      firstSortDir: 'desc',
      render: (c) => (c.activeTickets > 0 ? <Badge tone="amber">{c.activeTickets} open</Badge> : <span className="cell-sub">None</span>),
    },
    {
      key: 'warranty',
      header: 'Warranty Status',
      render: (c) => (
        <Badge tone={c.warrantyStatus === 'Active' ? 'green' : c.warrantyStatus === 'Expiring Soon' ? 'amber' : c.warrantyStatus === 'Expired' ? 'red' : 'grey'}>
          {c.warrantyStatus}
        </Badge>
      ),
    },
    {
      key: 'lastService',
      header: 'Last Service',
      sortKey: 'lastService',
      firstSortDir: 'desc',
      render: (c) => <span className="cell-sub">{c.lastServiceDate ? fmtDate(c.lastServiceDate) : '—'}</span>,
    },
  ];

  return (
    <div>
      <div className="toolbar">
        <div className="search-box" style={{ width: 280 }}>
          <Icon name="search" size={15} />
          <input placeholder="Search customers…" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
        </div>
        <span style={{ color: 'var(--ink-faint)', fontSize: 12.5 }}>{result ? `${result.total} customers` : ''}</span>
        {error && <span style={{ color: 'var(--red)', fontSize: 12.5 }}>Could not load customers: {error}</span>}
        <div className="page-actions">
          <ExportMenu resource="customers" params={{ q: list.q, sortBy: list.sortBy, sortDir: list.sortDir }} />
          {canEditRecords(user?.role) && (
            <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
              <Icon name="plus" size={14} /> Add Customer
            </button>
          )}
        </div>
      </div>
      <div className="card">
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(c) => c.id}
          onRowClick={(c) => navigate(`/customers/${c.id}`)}
          emptyMessage={list.q ? 'No customers match this search.' : 'No customers yet.'}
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
              noun="customer"
            />
          }
        />
      </div>
      {adding && <CustomerFormModal onClose={() => setAdding(false)} onSaved={(c) => navigate(`/customers/${c.id}`)} />}
    </div>
  );
}
