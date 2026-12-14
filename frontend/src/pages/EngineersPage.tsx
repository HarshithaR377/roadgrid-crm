import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/common/Badge';
import { SlideOver } from '@/components/common/SlideOver';
import { EmptyState } from '@/components/common/EmptyState';
import type { Engineer } from '@/types/engineer';
import { priorityTone, slaBadgeTone, slaStatus, statusTone } from '@/utils/ticketHelpers';
import { Icon } from '@/components/common/Icon';
import { ConfirmDeleteModal } from '@/components/common/ConfirmDeleteModal';
import { EngineerFormModal } from '@/components/forms/EngineerFormModal';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { deleteEngineer } from '@/services/engineerService';
import { isAdmin } from '@/utils/permissions';

export function EngineersPage() {
  const { engineers, tickets, getCustomerById, refreshAll } = useCrmData();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [openEng, setOpenEng] = useState<Engineer | null>(null);
  const [params, setParams] = useSearchParams();
  const openParam = params.get('open');
  useEffect(() => {
    if (!openParam) return;
    const eng = engineers.find((x) => x.id === openParam);
    if (eng) {
      setOpenEng(eng);
      setParams((p) => {
        p.delete('open');
        return p;
      }, { replace: true });
    }
  }, [openParam, engineers, setParams]);
  const [modal, setModal] = useState<'add' | 'edit' | 'delete' | null>(null);
  const canManage = isAdmin(user?.role);

  const engineerTickets = openEng ? tickets.filter((t) => t.assignedEngineerId === openEng.id) : [];

  return (
    <div>
      {canManage && (
        <div className="toolbar">
          <span style={{ color: 'var(--ink-faint)', fontSize: 12.5 }}>{engineers.length} engineers</span>
          <div className="page-actions">
            <button className="btn btn-primary btn-sm" onClick={() => setModal('add')}>
              <Icon name="plus" size={14} /> Add Engineer
            </button>
          </div>
        </div>
      )}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        {engineers.map((e) => (
          <div className="card card-pad" key={e.id} style={{ cursor: 'pointer' }} onClick={() => setOpenEng(e)}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Avatar name={e.name} size="lg" />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>{e.name}</div>
                <div className="cell-sub">
                  {e.empId} · {e.location}
                </div>
              </div>
            </div>
            <div className="divider" />
            <div className="kv-grid">
              <div className="kv">
                <div className="k">Specialization</div>
                <div className="v">{e.specialization ?? 'Not specified'}</div>
              </div>
              <div className="kv">
                <div className="k">Open Tickets</div>
                <div className="v">{e.openTicketsCount}</div>
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <Badge tone={e.status === 'Available' ? 'green' : 'amber'} dot>
                {e.status}
              </Badge>
            </div>
          </div>
        ))}
      </div>

      {openEng && (
        <SlideOver
          onClose={() => setOpenEng(null)}
          header={
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Avatar name={openEng.name} size="lg" />
              <div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{openEng.name}</div>
                <div className="cell-sub">
                  {openEng.empId}{openEng.specialization ? ` · ${openEng.specialization}` : ''}
                </div>
              </div>
            </div>
          }
        >
          <div className="kv-grid" style={{ marginBottom: 16 }}>
            <div className="kv">
              <div className="k">Location</div>
              <div className="v">{openEng.location}</div>
            </div>
            <div className="kv">
              <div className="k">Phone</div>
              <div className="v">{openEng.phone}</div>
            </div>
            <div className="kv">
              <div className="k">Availability</div>
              <div className="v">
                <Badge tone={openEng.status === 'Available' ? 'green' : 'amber'}>{openEng.status}</Badge>
              </div>
            </div>
            <div className="kv">
              <div className="k">Total Tickets Handled</div>
              <div className="v">{openEng.totalTickets}</div>
            </div>
          </div>
          <div className="panel-title">My Tickets</div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Customer</th>
                <th>Priority</th>
                <th>SLA</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {engineerTickets.map((t) => {
                const sla = slaStatus(t);
                return (
                  <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}>
                    <td className="cell-link">{t.id}</td>
                    <td>{getCustomerById(t.customerId)?.name}</td>
                    <td>
                      <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                    </td>
                    <td>
                      <Badge tone={slaBadgeTone(sla)}>{sla.label}</Badge>
                    </td>
                    <td>
                      <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                    </td>
                  </tr>
                );
              })}
              {engineerTickets.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <EmptyState>No tickets assigned yet.</EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {canManage && (
            <div className="detail-actions">
              <button className="btn btn-ghost" onClick={() => setModal('edit')}>
                <Icon name="edit" size={14} /> Edit Engineer
              </button>
              <button className="btn btn-danger" onClick={() => setModal('delete')}>
                Delete
              </button>
            </div>
          )}
        </SlideOver>
      )}

      {modal === 'add' && <EngineerFormModal onClose={() => setModal(null)} />}
      {modal === 'edit' && openEng && <EngineerFormModal engineer={openEng} onClose={() => setModal(null)} onSaved={(e) => setOpenEng(e)} />}
      {modal === 'delete' && openEng && (
        <ConfirmDeleteModal
          title="Delete Engineer"
          disabled={openEng.totalTickets > 0}
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await deleteEngineer(openEng.id);
            pushToast(`Engineer ${openEng.name} deleted`);
            setModal(null);
            setOpenEng(null);
            await refreshAll();
          }}
        >
          {openEng.totalTickets > 0 ? (
            <div className="cell-sub">
              <b>{openEng.name}</b> has handled {openEng.totalTickets} ticket(s). Engineers with ticket history can't be deleted — set them to
              Busy instead, or deactivate their login in Settings.
            </div>
          ) : (
            <div className="cell-sub">
              Permanently delete <b>{openEng.name}</b> ({openEng.empId})? If they have a login, deactivate it in Settings → User Management first.
            </div>
          )}
        </ConfirmDeleteModal>
      )}
    </div>
  );
}
