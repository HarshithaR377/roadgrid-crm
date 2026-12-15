import React from 'react';
import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from '@/components/common/Icon';
import { useAuth } from '@/context/AuthContext';
import type { UserRole } from '@/services/authService';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Only these roles see the item (the backend enforces the same rule). */
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/customers', label: 'Customers', icon: 'customers' },
  { to: '/chargers', label: 'Chargers / Products', icon: 'chargers' },
  { to: '/charger-management', label: 'Charger Management', icon: 'battery', roles: ['ADMIN', 'MANAGER', 'SUPPORT_AGENT'] },
  { to: '/tickets', label: 'Tickets / Complaints', icon: 'tickets' },
  { to: '/engineers', label: 'Service Engineers', icon: 'engineers' },
  { to: '/warranty', label: 'Warranty', icon: 'warranty' },
  { to: '/history', label: 'Service History', icon: 'history' },
  { to: '/reports', label: 'Reports', icon: 'reports' },
  { to: '/audit-log', label: 'Audit Log', icon: 'file', roles: ['ADMIN', 'MANAGER'] },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
}

export function Sidebar({ collapsed, setCollapsed }: SidebarProps) {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role)));
  return (
    <div className={`sidebar${collapsed ? ' collapsed' : ''}`}>
      <div className="sidebar-head">
        {collapsed ? (
          <img className="sidebar-logo" src="/roadgrid-login-logo-02.png" alt="Roadgrid logo" />
        ) : (
          <img className="sidebar-logo" src="/roadgrid-logo.png" alt="ROADGRID CRM" />
        )}
        <button className="collapse-btn" onClick={() => setCollapsed((c) => !c)} title="Toggle sidebar">
          <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={15} />
        </button>
      </div>
      <div className="sidebar-nav">
        <NavLink
          to="/raise-complaint"
          className={({ isActive }: { isActive: boolean }) => 'nav-raise' + (isActive ? ' active' : '')}
          title="Raise Complaint"
        >
          <Icon name="plus" size={17} />
          {!collapsed && <span>Raise Complaint</span>}
        </NavLink>
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }: { isActive: boolean }) => 'nav-item' + (isActive ? ' active' : '')}
            title={item.label}
          >
            <Icon name={item.icon} size={17} />
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </div>
      {!collapsed && (
        <div className="sidebar-foot">
          ROADGRID CRM · v2.4
          <br />
          EV Charger Support Suite
        </div>
      )}
    </div>
  );
}
