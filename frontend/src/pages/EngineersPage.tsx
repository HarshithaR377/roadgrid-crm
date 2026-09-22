import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/common/Badge';
import { SlideOver } from '@/components/common/SlideOver';
import { EmptyState } from '@/components/common/EmptyState';
import type { Engineer } from '@/types/engineer';
import { priorityTone, slaStatus, statusTone } from '@/utils/ticketHelpers';

export function EngineersPage() {
  const { engineers, tickets, getCustomerById } = useCrmData();
  const navigate = useNavigate();
  const [openEng, setOpenEng] = useState<Engineer | null>(null);

  const engineerTickets = openEng ? tickets.filter((t) => t.assignedEngineerId === openEng.id) : [];

  return (
    <div>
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
                <div className="v">{e.specialization}</div>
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
                  {openEng.empId} · {openEng.specialization}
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
                      <Badge tone={sla.tone === 'good' ? 'green' : sla.tone === 'warn' ? 'amber' : 'red'}>{sla.label}</Badge>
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
        </SlideOver>
      )}
    </div>
  );
}
