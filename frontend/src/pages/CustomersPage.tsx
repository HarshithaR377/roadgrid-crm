import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import type { Customer } from '@/types/customer';
import { fmtDate } from '@/utils/date';
import { useAuth } from '@/context/AuthContext';
import { canEditRecords } from '@/utils/permissions';
import { CustomerFormModal } from '@/components/forms/CustomerFormModal';

export function CustomersPage() {
  const { customers } = useCrmData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);

  const rows = customers.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q.toLowerCase()) ||
      c.company.toLowerCase().includes(q.toLowerCase()) ||
      c.location.toLowerCase().includes(q.toLowerCase()),
  );

  const columns: DataTableColumn<Customer>[] = [
    {
      key: 'name',
      header: 'Customer',
      render: (c) => (
        <>
          <div className="cell-link">{c.name}</div>
          <div className="cell-sub">
            {c.company} · {c.id}
          </div>
        </>
      ),
    },
    { key: 'location', header: 'Location', render: (c) => c.location },
    { key: 'chargers', header: 'Chargers', render: (c) => c.chargerIds.length },
    {
      key: 'activeTickets',
      header: 'Active Tickets',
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
      render: (c) => <span className="cell-sub">{c.lastServiceDate ? fmtDate(c.lastServiceDate) : '—'}</span>,
    },
  ];

  return (
    <div>
      <div className="toolbar">
        <div className="search-box" style={{ width: 280 }}>
          <Icon name="search" size={15} />
          <input placeholder="Search customers…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span style={{ color: 'var(--ink-faint)', fontSize: 12.5 }}>{rows.length} customers</span>
        {canEditRecords(user?.role) && (
          <div className="page-actions">
            <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
              <Icon name="plus" size={14} /> Add Customer
            </button>
          </div>
        )}
      </div>
      <div className="card">
        <DataTable columns={columns} rows={rows} rowKey={(c) => c.id} onRowClick={(c) => navigate(`/customers/${c.id}`)} />
      </div>
      {adding && <CustomerFormModal onClose={() => setAdding(false)} onSaved={(c) => navigate(`/customers/${c.id}`)} />}
    </div>
  );
}
