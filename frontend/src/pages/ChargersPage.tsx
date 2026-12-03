import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { useRaiseTicket } from '@/context/RaiseTicketContext';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { SlideOver } from '@/components/common/SlideOver';
import { EmptyState } from '@/components/common/EmptyState';
import type { Charger } from '@/types/charger';
import { ALL_CHARGER_STATUSES, chargerStatusTone } from '@/types/common';
import { warrantyInfo } from '@/utils/warranty';
import { fmtDate } from '@/utils/date';
import { statusTone } from '@/utils/ticketHelpers';
import { ChargerFormModal } from '@/components/forms/ChargerFormModal';
import { ReplaceChargerModal } from '@/components/forms/ReplaceChargerModal';
import { ConfirmDeleteModal } from '@/components/common/ConfirmDeleteModal';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { deleteCharger, getChargerById, getChargersPage } from '@/services/chargerService';
import { canEditRecords, canViewAudit, errorMessage, isAdmin } from '@/utils/permissions';
import { AuditHistory } from '@/components/common/AuditHistory';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { usePagedFetch, useListState } from '@/hooks/useListState';
import { ExportMenu } from '@/components/common/ExportMenu';

const STATUS_FILTER_KEYS = ['status'] as const;

function ChargerStatusBadge({ status }: { status: Charger['status'] }) {
  return (
    <Badge tone={chargerStatusTone(status)} dot>
      {status}
    </Badge>
  );
}

export function ChargersPage() {
  const { chargers, tickets, getCustomerById, refreshAll, dataVersion } = useCrmData();
  const { openRaiseTicket } = useRaiseTicket();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const canEdit = canEditRecords(user?.role);
  const canDelete = isAdmin(user?.role);
  const [modal, setModal] = useState<'add' | 'edit' | 'delete' | 'replace' | null>(null);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const list = useListState({ sortBy: 'id', sortDir: 'asc' }, STATUS_FILTER_KEYS);
  const statusFilter = (list.filters.status ?? 'All') as 'All' | Charger['status'];
  const [openCharger, setOpenCharger] = useState<Charger | null>(null);

  const { result, loading, error } = usePagedFetch(
    () =>
      getChargersPage(
        { q: list.q, status: statusFilter },
        { page: list.page, pageSize: list.pageSize, sortBy: list.sortBy, sortDir: list.sortDir },
      ),
    [list.q, statusFilter, list.page, list.pageSize, list.sortBy, list.sortDir, dataVersion],
  );
  const rows = result?.data ?? [];

  const columns: DataTableColumn<Charger>[] = [
    { key: 'id', header: 'Serial No.', sortKey: 'id', render: (ch) => <span className="cell-link">{ch.id}</span> },
    { key: 'model', header: 'Model', sortKey: 'model', render: (ch) => ch.model },
    { key: 'customer', header: 'Customer', sortKey: 'customer', render: (ch) => getCustomerById(ch.customerId)?.name },
    {
      key: 'location',
      header: 'Location',
      sortKey: 'location',
      render: (ch) => (
        <>
          {ch.address || ch.location}
          {ch.address && <div className="cell-sub">{ch.location}</div>}
        </>
      ),
    },
    { key: 'status', header: 'Status', sortKey: 'status', render: (ch) => <ChargerStatusBadge status={ch.status} /> },
    { key: 'firmware', header: 'Firmware', sortKey: 'firmware', render: (ch) => <span className="cell-sub">{ch.firmware}</span> },
    {
      key: 'warranty',
      header: 'Warranty',
      sortKey: 'warrantyEnd',
      render: (ch) => {
        const w = warrantyInfo(ch);
        return <Badge tone={w.status === 'Active' ? 'green' : w.status === 'Expiring Soon' ? 'amber' : 'red'}>{w.status}</Badge>;
      },
    },
    {
      key: 'lastMaintenance',
      header: 'Last Maintenance',
      sortKey: 'lastMaintenance',
      firstSortDir: 'desc',
      render: (ch) => <span className="cell-sub">{fmtDate(ch.lastMaintenance)}</span>,
    },
  ];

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

  const chargerTickets = openCharger ? tickets.filter((t) => t.chargerId === openCharger.id) : [];

  /** Opens a linked unit (Replaced by / Replaces), from the app-wide charger list or the API. */
  async function openBySerial(serial: string) {
    const known = chargers.find((c) => c.id === serial);
    if (known) return setOpenCharger(known);
    try {
      setOpenCharger(await getChargerById(serial));
    } catch (err) {
      pushToast(errorMessage(err, `Charger ${serial} not found`), 'error');
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="search-box" style={{ width: 260 }}>
          <Icon name="search" size={15} />
          <input
            placeholder="Search by serial, model, customer or address…"
            value={list.searchInput}
            onChange={(e) => list.setSearchInput(e.target.value)}
          />
        </div>
        <div className="chip-row">
          {(['All', ...ALL_CHARGER_STATUSES] as const).map((s) => (
            <div key={s} className={'chip' + (statusFilter === s ? ' active' : '')} onClick={() => list.setFilter('status', s)}>
              {s}
            </div>
          ))}
        </div>
        <span style={{ color: 'var(--ink-faint)', fontSize: 12.5, marginLeft: 'auto' }}>{result ? `${result.total} chargers` : ''}</span>
        {error && <span style={{ color: 'var(--red)', fontSize: 12.5 }}>Could not load chargers: {error}</span>}
        <ExportMenu resource="chargers" params={{ q: list.q, status: statusFilter, sortBy: list.sortBy, sortDir: list.sortDir }} />
        {canEdit && (
          <button className="btn btn-primary btn-sm" onClick={() => setModal('add')}>
            <Icon name="plus" size={14} /> Register Charger
          </button>
        )}
      </div>
      <div className="card">
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(ch) => ch.id}
          onRowClick={(ch) => setOpenCharger(ch)}
          emptyMessage="No chargers match these filters."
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
              noun="charger"
            />
          }
        />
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
          {(openCharger.replacedBySerial || openCharger.replacedFromSerial) && (
            <div className="replace-links">
              {openCharger.replacedBySerial && (
                <div>
                  <Icon name="arrowRight" size={13} /> Replaced by{' '}
                  <span className="cell-link" onClick={() => openBySerial(openCharger.replacedBySerial!)}>
                    {openCharger.replacedBySerial}
                  </span>
                </div>
              )}
              {openCharger.replacedFromSerial && (
                <div>
                  <Icon name="history" size={13} /> Replaces{' '}
                  <span className="cell-link" onClick={() => openBySerial(openCharger.replacedFromSerial!)}>
                    {openCharger.replacedFromSerial}
                  </span>
                </div>
              )}
            </div>
          )}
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
          {canViewAudit(user?.role) && (
            <>
              <div className="divider" />
              <div className="panel-title">Change History</div>
              <AuditHistory entityType="charger" entityId={openCharger.id} />
            </>
          )}
          <div className="detail-actions">
            <button className="btn btn-primary" onClick={() => openRaiseTicket(openCharger.id)}>
              <Icon name="plus" size={14} /> Raise Complaint for this Charger
            </button>
            {canEdit && (
              <button className="btn btn-ghost" onClick={() => setModal('edit')}>
                <Icon name="edit" size={14} /> Edit Charger
              </button>
            )}
            {canEdit && openCharger.status !== 'Replaced' && (
              <button className="btn btn-ghost" onClick={() => setModal('replace')}>
                <Icon name="wrench" size={14} /> Replace Charger
              </button>
            )}
            {canDelete && (
              <button className="btn btn-danger" onClick={() => setModal('delete')}>
                Delete
              </button>
            )}
          </div>
        </SlideOver>
      )}

      {modal === 'add' && <ChargerFormModal onClose={() => setModal(null)} onSaved={(ch) => setOpenCharger(ch)} />}
      {modal === 'edit' && openCharger && (
        <ChargerFormModal charger={openCharger} onClose={() => setModal(null)} onSaved={(ch) => setOpenCharger(ch)} />
      )}
      {modal === 'replace' && openCharger && (
        <ReplaceChargerModal charger={openCharger} onClose={() => setModal(null)} onReplaced={(ch) => setOpenCharger(ch)} />
      )}
      {modal === 'delete' && openCharger && (
        <ConfirmDeleteModal
          title="Delete Charger"
          disabled={chargerTickets.length > 0}
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await deleteCharger(openCharger.id);
            pushToast(`Charger ${openCharger.id} deleted`);
            setModal(null);
            setOpenCharger(null);
            await refreshAll();
          }}
        >
          {chargerTickets.length > 0 ? (
            <div className="cell-sub">
              <b>{openCharger.id}</b> has {chargerTickets.length} ticket(s). Chargers with service history can't be deleted — set its status to
              Offline instead.
            </div>
          ) : (
            <div className="cell-sub">
              Permanently delete charger <b>{openCharger.id}</b> ({openCharger.model})? This cannot be undone.
            </div>
          )}
        </ConfirmDeleteModal>
      )}
    </div>
  );
}
