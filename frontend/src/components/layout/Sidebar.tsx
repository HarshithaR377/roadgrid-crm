import React from 'react';
import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from '@/components/common/Icon';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/customers', label: 'Customers', icon: 'customers' },
  { to: '/chargers', label: 'Chargers / Products', icon: 'chargers' },
  { to: '/tickets', label: 'Tickets / Complaints', icon: 'tickets' },
  { to: '/engineers', label: 'Service Engineers', icon: 'engineers' },
  { to: '/warranty', label: 'Warranty', icon: 'warranty' },
  { to: '/history', label: 'Service History', icon: 'history' },
  { to: '/reports', label: 'Reports', icon: 'reports' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
}

export function Sidebar({ collapsed, setCollapsed }: SidebarProps) {
  return (
    <div className={`sidebar${collapsed ? ' collapsed' : ''}`}>
      <div className="sidebar-head">
        <div className="logo-badge">R</div>
        {!collapsed && (
          <div>
            <div className="name wordmark">RoadGrid</div>
            <div className="sub">Support &amp; Service CRM</div>
          </div>
        )}
      </div>
      <button className="collapse-btn" onClick={() => setCollapsed((c) => !c)} title="Toggle sidebar">
        <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={15} />
      </button>
      <div className="sidebar-nav">
        {NAV_ITEMS.map((item) => (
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
          RoadGrid CRM · v2.4
          <br />
          EV Charger Support Suite
        </div>
      )}
    </div>
  );
}
