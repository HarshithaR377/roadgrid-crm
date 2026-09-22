import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useRaiseTicket } from '@/context/RaiseTicketContext';
import { useCrmData } from '@/context/CrmDataContext';

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const { openRaiseTicket } = useRaiseTicket();
  const { loading, error } = useCrmData();

  return (
    <div className="app-shell">
      <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
      <div className="main-col">
        <Topbar onRaiseTicket={() => openRaiseTicket(null)} />
        <div className="content">
          {loading && <div className="empty-state">Loading RoadGrid CRM data…</div>}
          {!loading && error && <div className="empty-state">Something went wrong loading data: {error}</div>}
          {!loading && !error && <Outlet />}
        </div>
      </div>
    </div>
  );
}
