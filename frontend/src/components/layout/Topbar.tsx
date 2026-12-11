import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '@/components/common/Icon';
import { Avatar } from '@/components/common/Avatar';
import { useAuth } from '@/context/AuthContext';
import { useCrmData } from '@/context/CrmDataContext';
import { NotificationBell } from './NotificationBell';

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  'raise-complaint': 'Raise Complaint',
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
  return PAGE_TITLES[segment] ?? 'ROADGRID CRM';
}

/** One row in the header search dropdown. */
interface SearchHit {
  key: string;
  icon: IconName;
  group: 'Customers' | 'Chargers' | 'Tickets';
  title: string;
  sub: string;
  to: string;
}

const MAX_PER_GROUP = 5;

export function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { customers, chargers, tickets, getCustomerById } = useCrmData();
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const currentUser = user?.name ?? 'Guest';
  const roleLabel = user?.role.replace('_', ' ') ?? '';

  // Search the data already loaded for the app: customers, chargers and tickets.
  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const has = (...values: (string | null | undefined)[]) => values.some((v) => v?.toLowerCase().includes(q));

    const customerHits = customers
      .filter((c) => has(c.name, c.company, c.phone, c.email, c.id, c.location))
      .slice(0, MAX_PER_GROUP)
      .map<SearchHit>((c) => ({
        key: `cu-${c.id}`,
        icon: 'customers',
        group: 'Customers',
        title: c.name,
        sub: [c.company, c.phone, c.id].filter(Boolean).join(' · '),
        to: `/customers/${encodeURIComponent(c.id)}`,
      }));

    const chargerHits = chargers
      .filter((ch) => has(ch.id, ch.model, ch.location, ch.address, getCustomerById(ch.customerId)?.name))
      .slice(0, MAX_PER_GROUP)
      .map<SearchHit>((ch) => ({
        key: `ch-${ch.id}`,
        icon: 'chargers',
        group: 'Chargers',
        title: ch.id,
        sub: [ch.model, getCustomerById(ch.customerId)?.name, ch.location].filter(Boolean).join(' · '),
        to: `/chargers?open=${encodeURIComponent(ch.id)}`,
      }));

    const ticketHits = tickets
      .filter((t) => has(t.id, t.category, t.description, t.chargerId, t.status, getCustomerById(t.customerId)?.name))
      .slice(0, MAX_PER_GROUP)
      .map<SearchHit>((t) => ({
        key: `tk-${t.id}`,
        icon: 'tickets',
        group: 'Tickets',
        title: t.id,
        sub: [t.category, getCustomerById(t.customerId)?.name, t.status].filter(Boolean).join(' · '),
        to: `/tickets/${encodeURIComponent(t.id)}`,
      }));

    return [...customerHits, ...chargerHits, ...ticketHits];
  }, [query, customers, chargers, tickets, getCustomerById]);

  // Close the dropdown when clicking anywhere else.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  function go(hit: SearchHit) {
    navigate(hit.to);
    setQuery('');
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!hits.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % hits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(hits[Math.min(active, hits.length - 1)]);
    }
  }

  const showDropdown = open && query.trim().length >= 2;

  return (
    <div className="topbar">
      <div className="page-title">{titleForPath(location.pathname)}</div>
      <div className="global-search" ref={boxRef}>
        <div className="search-box">
          <Icon name="search" size={15} />
          <input
            placeholder="Search customers, chargers, tickets…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            aria-label="Search customers, chargers and tickets"
          />
          {query && (
            <button className="search-clear" onClick={() => setQuery('')} title="Clear search" type="button">
              <Icon name="close" size={13} />
            </button>
          )}
        </div>
        {showDropdown && (
          <div className="search-results card" role="listbox">
            {hits.length === 0 && <div className="search-empty">No customers, chargers or tickets match “{query.trim()}”.</div>}
            {hits.map((hit, i) => (
              <React.Fragment key={hit.key}>
                {(i === 0 || hits[i - 1].group !== hit.group) && <div className="search-group">{hit.group}</div>}
                <div
                  className={'search-hit' + (i === active ? ' active' : '')}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    go(hit);
                  }}
                >
                  <Icon name={hit.icon} size={15} />
                  <div style={{ minWidth: 0 }}>
                    <div className="search-hit-title">{hit.title}</div>
                    <div className="search-hit-sub">{hit.sub}</div>
                  </div>
                </div>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
      <NotificationBell />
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
