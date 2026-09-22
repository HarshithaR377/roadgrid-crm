import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { CrossTicketTimeline } from '@/components/tickets/TicketTimeline';
import { warrantyInfo } from '@/utils/warranty';
import { fmtDate } from '@/utils/date';
import { priorityTone, statusTone } from '@/utils/ticketHelpers';

type TabKey = 'overview' | 'chargers' | 'tickets' | 'service' | 'warranty' | 'activity';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'chargers', label: 'Chargers' },
  { key: 'tickets', label: 'Tickets' },
  { key: 'service', label: 'Service History' },
  { key: 'warranty', label: 'Warranty' },
  { key: 'activity', label: 'Activity' },
];

export function CustomerDetailPage() {
  const { customerId } = useParams<{ customerId: string }>();
  const navigate = useNavigate();
  const { getCustomerById, chargers, tickets, getEngineerById } = useCrmData();
  const [tab, setTab] = useState<TabKey>('overview');

  const customer = customerId ? getCustomerById(customerId) : undefined;
  if (!customer) return <EmptyState>Customer not found.</EmptyState>;

  const customerChargers = chargers.filter((c) => c.customerId === customer.id);
  const customerTickets = tickets.filter((t) => t.customerId === customer.id);

  return (
    <div>
      <div className="customer-header">
        <Avatar name={customer.name} size="lg" />
        <div>
          <h1>{customer.name}</h1>
          <div className="cell-sub">
            {customer.company} · {customer.location} · {customer.id}
          </div>
        </div>
      </div>
      <div className="tabs">
        {TABS.map((t) => (
          <div key={t.key} className={'tab' + (tab === t.key ? ' active' : '')} onClick={() => setTab(t.key)}>
            {t.label}
          </div>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="card card-pad">
          <div className="kv-grid">
            <div className="kv">
              <div className="k">Phone</div>
              <div className="v">{customer.phone}</div>
            </div>
            <div className="kv">
              <div className="k">Email</div>
              <div className="v">{customer.email}</div>
            </div>
            <div className="kv">
              <div className="k">Location</div>
              <div className="v">{customer.location}</div>
            </div>
            <div className="kv">
              <div className="k">Chargers Installed</div>
              <div className="v">{customerChargers.length}</div>
            </div>
            <div className="kv">
              <div className="k">Active Tickets</div>
              <div className="v">{customer.activeTickets}</div>
            </div>
            <div className="kv">
              <div className="k">Warranty Status</div>
              <div className="v">
                <Badge tone={customer.warrantyStatus === 'Active' ? 'green' : customer.warrantyStatus === 'Expiring Soon' ? 'amber' : 'red'}>
                  {customer.warrantyStatus}
                </Badge>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'chargers' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>New Serial No.</th>
                <th>Model</th>
                <th>Status</th>
                <th>Firmware</th>
                <th>Warranty</th>
                <th>Installed</th>
              </tr>
            </thead>
            <tbody>
              {customerChargers.map((ch) => {
                const w = warrantyInfo(ch);
                return (
                  <tr key={ch.id} onClick={() => navigate(`/chargers?open=${ch.id}`)}>
                    <td className="cell-link">
                      {ch.id}
                      {ch.replacedFromSerial && <div className="cell-sub">Replaced {ch.replacedFromSerial}</div>}
                    </td>
                    <td>{ch.model}</td>
                    <td>
                      <Badge tone={ch.status === 'Online' ? 'green' : ch.status === 'Offline' ? 'grey' : ch.status === 'Fault' ? 'red' : 'amber'}>
                        {ch.status}
                      </Badge>
                    </td>
                    <td className="cell-sub">{ch.firmware}</td>
                    <td>
                      <Badge tone={w.status === 'Active' ? 'green' : w.status === 'Expiring Soon' ? 'amber' : 'red'}>{w.status}</Badge>
                    </td>
                    <td className="cell-sub">{fmtDate(ch.installDate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'tickets' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket ID</th>
                <th>Category</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {customerTickets.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <EmptyState>No tickets raised yet.</EmptyState>
                  </td>
                </tr>
              )}
              {customerTickets.map((t) => (
                <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}>
                  <td className="cell-link">{t.id}</td>
                  <td>{t.category}</td>
                  <td>
                    <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                  </td>
                  <td>
                    <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                  </td>
                  <td className="cell-sub">{fmtDate(t.createdDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'service' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket ID</th>
                <th>Charger</th>
                <th>Action Taken</th>
                <th>Engineer</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {customerTickets
                .filter((t) => t.status === 'Resolved' || t.status === 'Closed')
                .map((t) => (
                  <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}>
                    <td className="cell-link">{t.id}</td>
                    <td>{t.chargerId}</td>
                    <td>{t.actionTaken}</td>
                    <td>{t.assignedEngineerId ? getEngineerById(t.assignedEngineerId)?.name : '—'}</td>
                    <td className="cell-sub">{fmtDate(t.createdDate)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'warranty' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Charger</th>
                <th>Warranty Start</th>
                <th>Warranty End</th>
                <th>Status</th>
                <th>Days Remaining</th>
              </tr>
            </thead>
            <tbody>
              {customerChargers.map((ch) => {
                const w = warrantyInfo(ch);
                return (
                  <tr key={ch.id}>
                    <td className="cell-link">{ch.id}</td>
                    <td>{fmtDate(ch.warrantyStart)}</td>
                    <td>{fmtDate(ch.warrantyEnd)}</td>
                    <td>
                      <Badge tone={w.status === 'Active' ? 'green' : w.status === 'Expiring Soon' ? 'amber' : 'red'}>{w.status}</Badge>
                    </td>
                    <td>{w.daysLeft >= 0 ? `${w.daysLeft} days` : 'Expired'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'activity' && (
        <div className="card card-pad">
          <CrossTicketTimeline events={customerTickets.flatMap((t) => t.timeline.map((ev) => ({ ...ev, ticketId: t.id })))} />
        </div>
      )}
    </div>
  );
}
