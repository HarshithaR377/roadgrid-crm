import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { useRaiseTicket } from '@/context/RaiseTicketContext';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { SlideOver } from '@/components/common/SlideOver';
import { EmptyState } from '@/components/common/EmptyState';
import type { Charger } from '@/types/charger';
import { CHARGER_STATUSES } from '@/types/common';
import { warrantyInfo } from '@/utils/warranty';
import { fmtDate } from '@/utils/date';
import { statusTone } from '@/utils/ticketHelpers';

function ChargerStatusBadge({ status }: { status: Charger['status'] }) {
  const tone = status === 'Online' ? 'green' : status === 'Offline' ? 'grey' : status === 'Fault' ? 'red' : 'amber';
  return (
    <Badge tone={tone} dot>
      {status}
    </Badge>
  );
}

export function ChargersPage() {
  const { chargers, tickets, getCustomerById } = useCrmData();
  const { openRaiseTicket } = useRaiseTicket();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | Charger['status']>('All');
  const [openCharger, setOpenCharger] = useState<Charger | null>(null);

  useEffect(() => {
    const openId = searchParams.get('open');
    if (openId) {
      const ch = chargers.find((c) => c.id === openId);
      if (ch) setOpenCharger(ch);
      searchParams.delete('open');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargers]);

  const rows = chargers.filter((ch) => {
    const cust = getCustomerById(ch.customerId);
    const matchesQ =
      !q ||
      ch.id.toLowerCase().includes(q.toLowerCase()) ||
      cust?.name.toLowerCase().includes(q.toLowerCase()) ||
      (ch.address ?? ch.location).toLowerCase().includes(q.toLowerCase());
    const matchesStatus = statusFilter === 'All' || ch.status === statusFilter;
    return matchesQ && matchesStatus;
  });

  const chargerTickets = openCharger ? tickets.filter((t) => t.chargerId === openCharger.id) : [];

  return (
    <div>
      <div className="toolbar">
        <div className="search-box" style={{ width: 260 }}>
          <Icon name="search" size={15} />
          <input placeholder="Search by serial, customer or address…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="chip-row">
          {(['All', ...CHARGER_STATUSES] as const).map((s) => (
            <div key={s} className={'chip' + (statusFilter === s ? ' active' : '')} onClick={() => setStatusFilter(s)}>
              {s}
            </div>
          ))}
        </div>
        <span style={{ color: 'var(--ink-faint)', fontSize: 12.5, marginLeft: 'auto' }}>{rows.length} chargers</span>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Serial No.</th>
                <th>Model</th>
                <th>Customer</th>
                <th>Location</th>
                <th>Status</th>
                <th>Firmware</th>
                <th>Warranty</th>
                <th>Last Maintenance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((ch) => {
                const cust = getCustomerById(ch.customerId);
                const w = warrantyInfo(ch);
                return (
                  <tr key={ch.id} onClick={() => setOpenCharger(ch)}>
                    <td className="cell-link">{ch.id}</td>
                    <td>{ch.model}</td>
                    <td>{cust?.name}</td>
                    <td>
                      {ch.address || ch.location}
                      {ch.address && <div className="cell-sub">{ch.location}</div>}
                    </td>
                    <td>
                      <ChargerStatusBadge status={ch.status} />
                    </td>
                    <td className="cell-sub">{ch.firmware}</td>
                    <td>
                      <Badge tone={w.status === 'Active' ? 'green' : w.status === 'Expiring Soon' ? 'amber' : 'red'}>{w.status}</Badge>
                    </td>
                    <td className="cell-sub">{fmtDate(ch.lastMaintenance)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {openCharger && (
        <SlideOver
          onClose={() => setOpenCharger(null)}
          header={
            <div>
              <div style={{ fontSize: 12, color: 'var(--ink-faint)' }}>CHARGER DETAIL</div>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{openCharger.id}</div>
            </div>
          }
        >
          <div style={{ marginBottom: 14 }}>
            <ChargerStatusBadge status={openCharger.status} />
          </div>
          <div className="kv-grid">
            <div className="kv">
              <div className="k">Product Model</div>
              <div className="v">{openCharger.model}</div>
            </div>
            <div className="kv">
              <div className="k">Charger Type</div>
              <div className="v">{openCharger.type}</div>
            </div>
            <div className="kv">
              <div className="k">Power Rating</div>
              <div className="v">{openCharger.power}</div>
            </div>
            <div className="kv">
              <div className="k">Firmware Version</div>
              <div className="v">{openCharger.firmware}</div>
            </div>
            <div className="kv">
              <div className="k">Installation Date</div>
              <div className="v">{fmtDate(openCharger.installDate)}</div>
            </div>
            <div className="kv">
              <div className="k">Last Maintenance</div>
              <div className="v">{fmtDate(openCharger.lastMaintenance)}</div>
            </div>
            <div className="kv">
              <div className="k">Warranty Start</div>
              <div className="v">{fmtDate(openCharger.warrantyStart)}</div>
            </div>
            <div className="kv">
              <div className="k">Warranty End</div>
              <div className="v">{fmtDate(openCharger.warrantyEnd)}</div>
            </div>
          </div>
          <div className="divider" />
          <div className="panel-title">Customer &amp; Location</div>
          <div className="kv-grid">
            <div className="kv">
              <div className="k">Customer</div>
              <div className="v cell-link" onClick={() => navigate(`/customers/${openCharger.customerId}`)}>
                {getCustomerById(openCharger.customerId)?.name}
              </div>
            </div>
            <div className="kv">
              <div className="k">Full Address</div>
              <div className="v">{openCharger.address || openCharger.location}</div>
            </div>
            <div className="kv">
              <div className="k">Location</div>
              <div className="v">{openCharger.location}</div>
            </div>
          </div>
          <div className="divider" />
          <div className="panel-title">Ticket History</div>
          <table className="data-table">
            <tbody>
              {chargerTickets.map((t) => (
                <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}>
                  <td className="cell-link">{t.id}</td>
                  <td>{t.category}</td>
                  <td>
                    <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                  </td>
                </tr>
              ))}
              {chargerTickets.length === 0 && (
                <tr>
                  <td>
                    <EmptyState>No tickets for this charger.</EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-primary" onClick={() => openRaiseTicket(openCharger.id)}>
              <Icon name="plus" size={14} /> Raise Complaint for this Charger
            </button>
          </div>
        </SlideOver>
      )}
    </div>
  );
}
