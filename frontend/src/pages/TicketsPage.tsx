import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { useRaiseTicket } from '@/context/RaiseTicketContext';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { COMPLAINT_CATEGORIES, PRIORITIES, TICKET_STATUSES } from '@/types/common';
import type { SlaFilter } from '@/types/ticket';
import { fmtDate } from '@/utils/date';
import { SLA_FILTER_LABELS, priorityTone, slaBadgeTone, slaStatus, statusTone } from '@/utils/ticketHelpers';

const SLA_FILTER_KEYS = Object.keys(SLA_FILTER_LABELS) as SlaFilter[];

export function TicketsPage() {
  const { tickets, engineers, getCustomerById } = useCrmData();
  const { openRaiseTicket } = useRaiseTicket();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [q, setQ] = useState('');
  const [statusF, setStatusF] = useState<string>('All');
  const [priorityF, setPriorityF] = useState<string>('All');
  const [categoryF, setCategoryF] = useState<string>('All');
  const [engineerF, setEngineerF] = useState<string>('All');

  // The SLA filter lives in the URL (?sla=overdue) so the dashboard cards can link straight to it.
  const slaParam = searchParams.get('sla');
  const slaF: SlaFilter | 'All' = SLA_FILTER_KEYS.includes(slaParam as SlaFilter) ? (slaParam as SlaFilter) : 'All';
  function setSlaF(value: SlaFilter | 'All') {
    const next = new URLSearchParams(searchParams);
    if (value === 'All') next.delete('sla');
    else next.set('sla', value);
    setSearchParams(next, { replace: true });
  }

  // Re-evaluate SLA states every minute so tickets move to At Risk / Overdue without a reload.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const overdueCount = useMemo(() => tickets.filter((t) => slaStatus(t, now).label === 'Overdue').length, [tickets, now]);

  const rows = useMemo(() => {
    return tickets
      .filter((t) => {
        if (slaF !== 'All' && slaStatus(t, now).label !== SLA_FILTER_LABELS[slaF]) return false;
        const cust = getCustomerById(t.customerId);
        const matchesQ =
          !q ||
          t.id.toLowerCase().includes(q.toLowerCase()) ||
          (cust?.name.toLowerCase().includes(q.toLowerCase()) ?? false) ||
          (cust?.phone.toLowerCase().includes(q.toLowerCase()) ?? false) ||
          (t.chargerId ?? '').toLowerCase().includes(q.toLowerCase());
        const matchesStatus = statusF === 'All' || t.status === statusF;
        const matchesPriority = priorityF === 'All' || t.priority === priorityF;
        const matchesCategory = categoryF === 'All' || t.category === categoryF;
        const matchesEngineer = engineerF === 'All' || t.assignedEngineerId === engineerF;
        return matchesQ && matchesStatus && matchesPriority && matchesCategory && matchesEngineer;
      })
      .sort((a, b) => new Date(b.createdDate).getTime() - new Date(a.createdDate).getTime());
  }, [tickets, q, statusF, priorityF, categoryF, engineerF, slaF, now, getCustomerById]);

  return (
    <div>
      <div className="toolbar">
        <div className="search-box" style={{ width: 260 }}>
          <Icon name="search" size={15} />
          <input placeholder="Search ticket, customer, charger…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select-input" value={statusF} onChange={(e) => setStatusF(e.target.value)}>
          <option value="All">All Statuses</option>
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="select-input" value={priorityF} onChange={(e) => setPriorityF(e.target.value)}>
          <option value="All">All Priorities</option>
          {PRIORITIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="select-input" value={categoryF} onChange={(e) => setCategoryF(e.target.value)}>
          <option value="All">All Categories</option>
          {COMPLAINT_CATEGORIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="select-input" value={engineerF} onChange={(e) => setEngineerF(e.target.value)}>
          <option value="All">All Engineers</option>
          {engineers.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <select className="select-input" value={slaF} onChange={(e) => setSlaF(e.target.value as SlaFilter | 'All')}>
          <option value="All">All SLA States</option>
          {SLA_FILTER_KEYS.map((k) => (
            <option key={k} value={k}>
              {SLA_FILTER_LABELS[k]}
            </option>
          ))}
        </select>
        <div
          className={'chip chip-danger' + (slaF === 'overdue' ? ' active' : '')}
          onClick={() => setSlaF(slaF === 'overdue' ? 'All' : 'overdue')}
          title="Show only tickets past their SLA deadline"
        >
          <Icon name="alert" size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
          Overdue ({overdueCount})
        </div>
        <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={() => openRaiseTicket(null)}>
          <Icon name="plus" size={15} /> Raise New Complaint
        </button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket ID</th>
                <th>Customer</th>
                <th>Charger</th>
                <th>Category</th>
                <th>Priority</th>
                <th>Engineer</th>
                <th>Created</th>
                <th>SLA</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const cust = getCustomerById(t.customerId);
                const eng = t.assignedEngineerId ? engineers.find((e) => e.id === t.assignedEngineerId) : null;
                const sla = slaStatus(t, now);
                return (
                  <tr
                    key={t.id}
                    className={sla.label === 'Overdue' ? 'row-overdue' : undefined}
                    onClick={() => navigate(`/tickets/${t.id}`)}
                  >
                    <td className="cell-link">{t.id}</td>
                    <td>
                      {cust?.name}
                      <div className="cell-sub">{cust?.phone}</div>
                      <div className="cell-sub">{cust?.location}</div>
                    </td>
                    <td>{t.chargerId}</td>
                    <td>{t.category}</td>
                    <td>
                      <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                    </td>
                    <td>{eng ? eng.name : <span className="cell-sub">Unassigned</span>}</td>
                    <td className="cell-sub">{fmtDate(t.createdDate)}</td>
                    <td>
                      <Badge tone={slaBadgeTone(sla)}>{sla.label}</Badge>
                    </td>
                    <td>
                      <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9}>
                    <EmptyState>No tickets match these filters.</EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
