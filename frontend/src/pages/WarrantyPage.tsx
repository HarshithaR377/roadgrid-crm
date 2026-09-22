import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WarrantyRecord } from '@/types/warranty';
import type { WarrantyStatus } from '@/types/common';
import { getWarrantyRecords } from '@/services/warrantyService';
import { useCrmData } from '@/context/CrmDataContext';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { fmtDate } from '@/utils/date';

export function WarrantyPage() {
  const { tickets, getCustomerById } = useCrmData();
  const navigate = useNavigate();
  const [records, setRecords] = useState<WarrantyRecord[]>([]);
  const [filter, setFilter] = useState<'All' | WarrantyStatus>('All');

  useEffect(() => {
    getWarrantyRecords().then(setRecords);
  }, [tickets]);

  const rows = records.filter((r) => filter === 'All' || r.status === filter);
  const counts = {
    Active: records.filter((r) => r.status === 'Active').length,
    'Expiring Soon': records.filter((r) => r.status === 'Expiring Soon').length,
    Expired: records.filter((r) => r.status === 'Expired').length,
  };

  return (
    <div>
      <div className="grid stat-grid" style={{ marginBottom: 18 }}>
        <div className="card stat-card">
          <div className="value" style={{ color: '#0E8A63' }}>
            {counts.Active}
          </div>
          <div className="label">Active Warranty</div>
        </div>
        <div className="card stat-card">
          <div className="value" style={{ color: 'var(--amber)' }}>
            {counts['Expiring Soon']}
          </div>
          <div className="label">Expiring Soon</div>
        </div>
        <div className="card stat-card">
          <div className="value" style={{ color: 'var(--red)' }}>
            {counts.Expired}
          </div>
          <div className="label">Expired</div>
        </div>
      </div>
      <div className="toolbar">
        <div className="chip-row">
          {(['All', 'Active', 'Expiring Soon', 'Expired'] as const).map((f) => (
            <div key={f} className={'chip' + (filter === f ? ' active' : '')} onClick={() => setFilter(f)}>
              {f}
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Charger</th>
              <th>Customer</th>
              <th>Warranty Start</th>
              <th>Warranty End</th>
              <th>Status</th>
              <th>Days Remaining</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState>No warranty records match this filter.</EmptyState>
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.chargerId} onClick={() => navigate(`/customers/${r.customerId}`)}>
                <td className="cell-link">
                  {r.chargerId}
                  <div className="cell-sub">{r.model}</div>
                </td>
                <td>{getCustomerById(r.customerId)?.name}</td>
                <td>{fmtDate(r.warrantyStart)}</td>
                <td>{fmtDate(r.warrantyEnd)}</td>
                <td>
                  <Badge tone={r.status === 'Active' ? 'green' : r.status === 'Expiring Soon' ? 'amber' : 'red'}>{r.status}</Badge>
                </td>
                <td>{r.daysLeft >= 0 ? `${r.daysLeft} days` : `${Math.abs(r.daysLeft)} days ago`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
