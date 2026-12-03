import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon } from '@/components/common/Icon';
import { Avatar } from '@/components/common/Avatar';
import { useAuth } from '@/context/AuthContext';

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  customers: 'Customers',
  chargers: 'Chargers / Products',
  tickets: 'Tickets / Complaints',
  engineers: 'Service Engineers',
  warranty: 'Warranty Management',
  history: 'Service History',
  reports: 'Reports',
  settings: 'Settings',
  'audit-log': 'Audit Log',
};

function titleForPath(pathname: string): string {
  const segment = pathname.split('/').filter(Boolean)[0] ?? 'dashboard';
  if (segment === 'tickets' && pathname.split('/').filter(Boolean).length > 1) return 'Ticket Detail';
  if (segment === 'customers' && pathname.split('/').filter(Boolean).length > 1) return 'Customer Profile';
  return PAGE_TITLES[segment] ?? 'RoadGrid CRM';
}

interface TopbarProps {
  onRaiseTicket: () => void;
}

export function Topbar({ onRaiseTicket }: TopbarProps) {
  const location = useLocation();
  const { user, logout } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const currentUser = user?.name ?? 'Guest';
  const roleLabel = user?.role.replace('_', ' ') ?? '';

  return (
    <div className="topbar">
      <div className="page-title">{titleForPath(location.pathname)}</div>
      <div className="search-box">
        <Icon name="search" size={15} />
        <input placeholder="Search customers, chargers, tickets…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <button className="btn btn-accent btn-sm" onClick={onRaiseTicket}>
        <Icon name="plus" size={15} /> Raise New Complaint
      </button>
      <button className="icon-btn" title="Notifications">
        <Icon name="bell" size={16} />
        <span className="notif-dot" />
      </button>
      <div style={{ position: 'relative' }}>
        <div className="profile-chip" onClick={() => setProfileOpen((o) => !o)}>
          <Avatar name={currentUser} size="sm" />
          <span style={{ fontSize: 13, fontWeight: 600 }}>{currentUser}</span>
          <Icon name="chevronDown" size={13} />
        </div>
        {profileOpen && (
          <div className="card" style={{ position: 'absolute', right: 0, top: 42, width: 190, padding: 8, zIndex: 30 }}>
            <div style={{ padding: '8px 10px', fontSize: 12.5, color: 'var(--ink-soft)' }}>{roleLabel}</div>
            <div className="divider" style={{ margin: '4px 0' }} />
            <div className="nav-item" style={{ color: 'var(--ink)' }}>
              <Icon name="user" size={15} /> My Profile
            </div>
            <div className="nav-item" style={{ color: 'var(--ink)' }} onClick={logout}>
              <Icon name="logout" size={15} /> Sign Out
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
