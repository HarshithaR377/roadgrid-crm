import React from 'react';
import { useCrmData } from '@/context/CrmDataContext';
import { Badge } from '@/components/common/Badge';
import { Icon } from '@/components/common/Icon';
import { COMPLAINT_CATEGORIES, ESCALATION_LEVELS, PRIORITIES } from '@/types/common';
import { SLA_HOURS } from '@/data/constants';
import { priorityTone } from '@/utils/ticketHelpers';
import { useAuth } from '@/context/AuthContext';
import { isAdmin } from '@/utils/permissions';
import { UserManagement } from '@/components/settings/UserManagement';
import { ChangePasswordCard } from '@/components/settings/ChangePasswordCard';

export function SettingsPage() {
  const { engineers } = useCrmData();
  const { user } = useAuth();

  return (
    <div>
      <ChangePasswordCard />

      {isAdmin(user?.role) && <UserManagement />}

      <div className="section-head">
        <h2>Complaint Categories</h2>
      </div>
      <div className="card card-pad">
        <div className="chip-row">
          {COMPLAINT_CATEGORIES.map((c) => (
            <div key={c} className="chip">
              {c}
            </div>
          ))}
        </div>
      </div>

      <div className="section-head">
        <h2>SLA Matrix</h2>
      </div>
      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Priority</th>
              <th>Response SLA</th>
            </tr>
          </thead>
          <tbody>
            {PRIORITIES.map((p) => (
              <tr key={p}>
                <td>
                  <Badge tone={priorityTone(p)}>{p}</Badge>
                </td>
                <td>{SLA_HOURS[p]} hour(s)</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section-head">
        <h2>Escalation Levels</h2>
      </div>
      <div className="card card-pad">
        <div className="chip-row">
          {ESCALATION_LEVELS.map((l) => (
            <div key={l} className="chip">
              {l}
            </div>
          ))}
        </div>
      </div>

      <div className="section-head">
        <h2>Service Engineers Directory</h2>
      </div>
      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Employee ID</th>
              <th>Location</th>
              <th>Specialization</th>
            </tr>
          </thead>
          <tbody>
            {engineers.map((e) => (
              <tr key={e.id}>
                <td>{e.name}</td>
                <td>{e.empId}</td>
                <td>{e.location}</td>
                <td>{e.specialization}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section-head">
        <h2>Notification Channels</h2>
      </div>
      <div className="card card-pad">
        <div className="chip-row">
          <div className="chip active">
            <Icon name="phone" size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            SMS
          </div>
          <div className="chip active">
            <Icon name="mail" size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            Email
          </div>
          <div className="chip active">
            <Icon name="send" size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            WhatsApp
          </div>
        </div>
      </div>
    </div>
  );
}
