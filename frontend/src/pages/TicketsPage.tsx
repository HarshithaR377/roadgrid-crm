import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { COMPLAINT_CATEGORIES, PRIORITIES, TICKET_STATUSES } from '@/types/common';
import type { SlaFilter, Ticket } from '@/types/ticket';
import { fmtDate } from '@/utils/date';
import { SLA_FILTER_LABELS, priorityTone, slaBadgeTone, slaStatus, statusTone } from '@/utils/ticketHelpers';
import { getTicketsPage, type TicketFilters } from '@/services/ticketService';
import { usePagedFetch, useListState } from '@/hooks/useListState';
import { ExportMenu } from '@/components/common/ExportMenu';

const SLA_FILTER_KEYS = Object.keys(SLA_FILTER_LABELS) as SlaFilter[];
// All filters live in the URL (?status=…&sla=overdue…), so every dashboard card and chart links straight to its records.
const FILTER_KEYS = ['status', 'priority', 'category', 'engineerId', 'sla', 'open', 'assigned', 'created', 'channel'] as const;

/** Quick views the dashboard cards open; shown as toggle chips. */
const VIEW_CHIPS = [
  { key: 'open', on: 'true', label: 'Open only', title: 'Tickets that are not Resolved' },
  { key: 'assigned', on: 'true', label: 'With an engineer', title: 'Assigned to an engineer and not Resolved' },
  { key: 'created', on: 'today', label: 'Raised today', title: 'Tickets raised today' },
  { key: 'channel', on: 'aisensy', label: 'WhatsApp (AiSensy)', title: 'Complaints raised by the AiSensy WhatsApp chatbot' },
] as const;

export function TicketsPage() {
  const { tickets, engineers, getCustomerById, dataVersion } = useCrmData();
  const navigate = useNavigate();

  const list = useListState({ sortBy: 'createdDate', sortDir: 'desc' }, FILTER_KEYS);
  const f = list.filters;
  const slaF: SlaFilter | 'All' = SLA_FILTER_KEYS.includes(f.sla as SlaFilter) ? (f.sla as SlaFilter) : 'All';

  // Re-evaluate SLA states every minute so tickets move to At Risk / Overdue without a reload.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const { result, loading, error } = usePagedFetch(
    () =>
      getTicketsPage(
        {
          query: list.q,
          status: f.status as TicketFilters['status'],
          priority: f.priority as TicketFilters['priority'],
          category: f.category,
          engineerId: f.engineerId,
          sla: slaF,
          open: f.open === 'true',
          assigned: f.assigned === 'true',
          created: f.created === 'today' ? 'today' : undefined,
          channel: f.channel === 'aisensy' ? 'aisensy' : undefined,
        },
        { page: list.page, pageSize: list.pageSize, sortBy: list.sortBy, sortDir: list.sortDir },
      ),
    [list.q, f.status, f.priority, f.category, f.engineerId, slaF, f.open, f.assigned, f.created, f.channel, list.page, list.pageSize, list.sortBy, list.sortDir, dataVersion],
  );
  const rows = result?.data ?? [];

  // The chip shows the overall overdue count, independent of the other filters.
  const overdueCount = useMemo(() => tickets.filter((t) => slaStatus(t, now).label === 'Overdue').length, [tickets, now]);

  const columns: DataTableColumn<Ticket>[] = [
    { key: 'id', header: 'Ticket ID', sortKey: 'id', firstSortDir: 'desc', render: (t) => <span className="cell-link">{t.id}</span> },
    {
      key: 'customer',
      header: 'Customer',
      sortKey: 'customer',
      render: (t) => {
        const cust = getCustomerById(t.customerId);
        return (
          <>
            {cust?.name}
            <div className="cell-sub">{cust?.phone}</div>
            <div className="cell-sub">{cust?.location}</div>
          </>
        );
      },
    },
    { key: 'charger', header: 'Charger', render: (t) => t.chargerId },
    { key: 'category', header: 'Category', sortKey: 'category', render: (t) => t.category },
    {
      key: 'priority',
      header: 'Priority',
      sortKey: 'priority',
      firstSortDir: 'desc',
      render: (t) => <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>,
    },
    {
      key: 'engineer',
      header: 'Engineer',
      render: (t) => {
        const eng = t.assignedEngineerId ? engineers.find((e) => e.id === t.assignedEngineerId) : null;
        return eng ? eng.name : <span className="cell-sub">Unassigned</span>;
      },
    },
    { key: 'created', header: 'Created', sortKey: 'createdDate', firstSortDir: 'desc', render: (t) => <span className="cell-sub">{fmtDate(t.createdDate)}</span> },
    {
      key: 'sla',
      header: 'SLA',
      sortKey: 'slaDue',
      render: (t) => {
        const sla = slaStatus(t, now);
        return <Badge tone={slaBadgeTone(sla)}>{sla.label}</Badge>;
      },
    },
    { key: 'status', header: 'Status', sortKey: 'status', render: (t) => <Badge tone={statusTone(t.status)}>{t.status}</Badge> },
  ];

  return (
    <div>
      <div className="toolbar">
        <div className="search-box" style={{ width: 260 }}>
          <Icon name="search" size={15} />
          <input placeholder="Search ticket, customer, charger…" value={list.searchInput} onChange={(e) => list.setSearchInput(e.target.value)} />
        </div>
        <select className="select-input" value={f.status} onChange={(e) => list.setFilter('status', e.target.value)}>
          <option value="All">All Statuses</option>
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="select-input" value={f.priority} onChange={(e) => list.setFilter('priority', e.target.value)}>
          <option value="All">All Priorities</option>
          <option value="High,Critical">High + Critical</option>
          {PRIORITIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="select-input" value={f.category} onChange={(e) => list.setFilter('category', e.target.value)}>
          <option value="All">All Categories</option>
          {COMPLAINT_CATEGORIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select className="select-input" value={f.engineerId} onChange={(e) => list.setFilter('engineerId', e.target.value)}>
          <option value="All">All Engineers</option>
          {engineers.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <select className="select-input" value={slaF} onChange={(e) => list.setFilter('sla', e.target.value)}>
          <option value="All">All SLA States</option>
          {SLA_FILTER_KEYS.map((k) => (
            <option key={k} value={k}>
              {SLA_FILTER_LABELS[k]}
            </option>
          ))}
        </select>
        <div
          className={'chip chip-danger' + (slaF === 'overdue' ? ' active' : '')}
          onClick={() => list.setFilter('sla', slaF === 'overdue' ? 'All' : 'overdue')}
          title="Show only tickets past their SLA deadline"
        >
          <Icon name="alert" size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
          Overdue ({overdueCount})
        </div>
        {VIEW_CHIPS.map((c) => (
          <div
            key={c.key}
            className={'chip' + (f[c.key] === c.on ? ' active' : '')}
            onClick={() => list.setFilter(c.key, f[c.key] === c.on ? 'All' : c.on)}
            title={c.title}
          >
            {c.label}
          </div>
        ))}
        <div style={{ marginLeft: 'auto' }}>
          <ExportMenu
            resource="tickets"
            params={{
              q: list.q, status: f.status, priority: f.priority, category: f.category, engineerId: f.engineerId, sla: slaF,
              open: f.open === 'true' ? 'true' : undefined,
              assigned: f.assigned === 'true' ? 'true' : undefined,
              created: f.created === 'today' ? 'today' : undefined,
              channel: f.channel === 'aisensy' ? 'aisensy' : undefined,
              sortBy: list.sortBy, sortDir: list.sortDir,
            }}
          />
        </div>
      </div>
      {error && (
        <div className="cell-sub" style={{ color: 'var(--red)', marginBottom: 10 }}>
          Could not load tickets: {error}
        </div>
      )}

      <div className="card">
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(t) => t.id}
          rowClassName={(t) => (slaStatus(t, now).label === 'Overdue' ? 'row-overdue' : undefined)}
          onRowClick={(t) => navigate(`/tickets/${t.id}`)}
          emptyMessage="No tickets match these filters."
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
              noun="ticket"
            />
          }
        />
      </div>
    </div>
  );
}
