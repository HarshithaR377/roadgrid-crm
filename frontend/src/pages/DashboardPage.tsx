import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { Icon, type IconName } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { DonutChart } from '@/components/charts/DonutChart';
import { LineSpark } from '@/components/charts/LineSpark';
import { HBarList } from '@/components/charts/HBarList';
import type { DistributionSlice, StatCardData, TrendPoint } from '@/types/reports';
import { getCategoryDistribution, getDashboardStats, getStatusDistribution, getTicketsOverTime } from '@/services/reportService';
import { priorityTone, statusTone } from '@/utils/ticketHelpers';

const STAT_ICONS: Record<string, IconName> = {
  customers: 'customers',
  chargers: 'chargers',
  tickets: 'tickets',
  new: 'sparkle',
  priority: 'flag',
  engineer: 'engineers',
  waiting: 'clock',
  resolved: 'checkCircle',
  warranty: 'warranty',
  slaOverdue: 'alert',
  slaAtRisk: 'clock',
};

export function DashboardPage() {
  const navigate = useNavigate();
  const { tickets, getCustomerById } = useCrmData();

  const [stats, setStats] = useState<StatCardData[]>([]);
  const [statusDist, setStatusDist] = useState<DistributionSlice[]>([]);
  const [catDist, setCatDist] = useState<DistributionSlice[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);

  useEffect(() => {
    getDashboardStats().then(setStats);
    getStatusDistribution().then(setStatusDist);
    getCategoryDistribution().then((d) => setCatDist([...d].sort((a, b) => b.value - a.value)));
    getTicketsOverTime(14).then(setTrend);
  }, [tickets]);

  const recentTickets = tickets.slice(0, 6);

  return (
    <div>
      <div className="grid stat-grid">
        {stats.map((s, i) => (
          <div
            className={
              'card stat-card' +
              (s.link ? ' stat-card-link' : '') +
              (s.icon === 'slaOverdue' && s.value > 0 ? ' stat-card-danger' : '') +
              (s.icon === 'slaAtRisk' && s.value > 0 ? ' stat-card-warn' : '')
            }
            key={i}
            onClick={s.link ? () => navigate(s.link!) : undefined}
            role={s.link ? 'link' : undefined}
          >
            <div className="top">
              <div className="stat-icon">
                <Icon name={STAT_ICONS[s.icon] ?? 'dashboard'} size={16} />
              </div>
            </div>
            <div className="value">{s.value}</div>
            <div className="label">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="section-head">
        <h2>Support Operations Overview</h2>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1.3fr', alignItems: 'stretch' }}>
        <div className="card card-pad">
          <div className="panel-title">Ticket Status</div>
          <DonutChart data={statusDist} onSelect={(s) => navigate(`/tickets?status=${encodeURIComponent(s.label)}`)} />
          <div className="cell-sub" style={{ marginTop: 8 }}>Click a status to see its tickets.</div>
        </div>
        <div className="card card-pad">
          <div className="panel-title">Tickets Over Time (last 14 days)</div>
          <LineSpark data={trend} />
          <div className="cell-sub" style={{ marginTop: 8 }}>
            <span className="cell-link" onClick={() => navigate('/tickets?created=today')}>
              See today’s tickets
            </span>
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14, alignItems: 'stretch' }}>
        <div className="card card-pad">
          <div className="panel-title">Complaints by Category</div>
          <HBarList data={catDist} onSelect={(s) => navigate(`/tickets?category=${encodeURIComponent(s.label)}`)} />
        </div>
        <div className="card card-pad">
          <div className="panel-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            Recent Tickets
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tickets')}>
              View all
            </button>
          </div>
          <table className="data-table">
            <tbody>
              {recentTickets.map((t) => {
                const c = getCustomerById(t.customerId);
                return (
                  <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}>
                    <td className="cell-link">{t.id}</td>
                    <td>
                      {c?.name}
                      <div className="cell-sub">{t.category}</div>
                    </td>
                    <td>
                      <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                    </td>
                    <td>
                      <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
