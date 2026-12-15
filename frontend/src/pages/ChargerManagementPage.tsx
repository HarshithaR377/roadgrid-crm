import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { cmsService, type CmsCharger, type CmsOverview, type CmsPort } from '@/services/cmsService';
import type { BadgeTone } from '@/types/common';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { errorMessage } from '@/utils/permissions';
import { fmtDateTime } from '@/utils/date';

/**
 * Charger Management: a read-only live view of the company Roadgrid CMS, which the chargers are connected to.
 * The CRM reads status, live charging sessions and alarms from the CMS; it sends no commands.
 */

const REFRESH_MS = 15000;
const CMS_WEB_URL = 'https://cms.roadgrid.io/#/main/dashboard';

const TABS = ['chargers', 'charging', 'alarms'] as const;
type Tab = (typeof TABS)[number];
const FILTERS = ['All', 'Connected', 'Disconnected', 'In CRM', 'Not in CRM'] as const;
type Filter = (typeof FILTERS)[number];

/** CMS times look like 2026-12-15T09:36:29.000+0000; add the colon some browsers need in the offset. */
function toDate(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(v.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
  return Number.isNaN(d.getTime()) ? null : d;
}
const when = (v: string | null) => {
  const d = toDate(v);
  return d ? fmtDateTime(d) : '—';
};
function ago(v: string | null): string {
  const d = toDate(v);
  if (!d) return '—';
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return fmtDateTime(d);
}
function duration(from: string | null): string {
  const d = toDate(from);
  if (!d) return '—';
  const m = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function portView(p: CmsPort): { label: string; tone: BadgeTone } {
  if (p.faultCode) return { label: `Fault (${p.faultCode})`, tone: 'red' };
  if (p.busy) return { label: 'In use', tone: 'blue' };
  if (p.preparing) return { label: 'Preparing', tone: 'purple' };
  if (p.operational.toLowerCase() === 'online') return { label: 'Available', tone: 'green' };
  return { label: p.operational || 'Unknown', tone: 'grey' };
}

/** Charge point IDs compared as upper-case letters and digits, ignoring a leading "ocppws" (same rule as the backend). */
const idKey = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^OCPPWS/, '');

function matchesFilter(c: CmsCharger, f: Filter) {
  if (f === 'Connected') return c.connected;
  if (f === 'Disconnected') return !c.connected;
  if (f === 'In CRM') return Boolean(c.crmChargerId);
  if (f === 'Not in CRM') return !c.crmChargerId;
  return true;
}

function CrmLink({ id }: { id: string | null }) {
  if (!id) return <span className="cell-sub">Not in CRM</span>;
  return (
    <Link to={`/chargers?q=${encodeURIComponent(id)}`} onClick={(e: React.MouseEvent) => e.stopPropagation()}>
      {id}
    </Link>
  );
}

export function ChargerManagementPage() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<CmsOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const tabParam = params.get('tab') as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : 'chargers';
  const filterParam = params.get('filter') as Filter | null;
  const filter: Filter = filterParam && FILTERS.includes(filterParam) ? filterParam : 'All';
  const selectedCp = params.get('charger');

  const setParam = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const load = useCallback(() => {
    cmsService
      .overview()
      .then((d) => {
        setData(d);
        setLoadError(null);
      })
      .catch((e) => setLoadError(errorMessage(e, 'Could not load charger data')));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (...fields: (string | number | null | undefined)[]) => {
    const hay = fields.join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  };

  const chargers = useMemo(
    () => (data?.chargers ?? []).filter((c) => matchesFilter(c, filter) && hit(c.cpIdentity, c.label, c.name, c.station, c.chargerType, c.crmChargerId, c.crmCustomer)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, filter, query],
  );
  const sessions = useMemo(
    () => (data?.sessions ?? []).filter((s) => hit(s.cpIdentity, s.station, s.crmChargerId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, query],
  );
  const alarms = useMemo(
    () => (data?.alarms ?? []).filter((a) => hit(a.cpIdentity, a.location, a.status, a.crmChargerId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, query],
  );

  const selected = data?.chargers.find((c) => c.cpIdentity === selectedCp) ?? data?.chargers.find((c) => selectedCp && idKey(c.cpIdentity) === idKey(selectedCp)) ?? null;

  if (data && !data.configured) {
    return (
      <div className="card card-pad" style={{ maxWidth: 720 }}>
        <div className="section-label">Not connected to the CMS yet</div>
        <p style={{ margin: '8px 0' }}>
          This page shows live charger data from the Roadgrid CMS. An administrator needs to add the CRM&apos;s CMS login to the
          backend <code>.env</code> file (<code>CMS_USERNAME</code> and <code>CMS_PASSWORD</code>) and restart the API.
        </p>
        <a className="btn btn-ghost btn-sm" href={CMS_WEB_URL} target="_blank" rel="noreferrer">
          Open the CMS
        </a>
      </div>
    );
  }

  const s = data?.summary;
  const statCard = (label: string, value: number | undefined, color: string, onClick: () => void, active: boolean) => (
    <div className={'card stat-card stat-card-link' + (active ? ' stat-card-active' : '')} onClick={onClick} role="link">
      <div className="value" style={{ color }}>
        {value ?? '…'}
      </div>
      <div className="label">{label}</div>
    </div>
  );

  return (
    <div>
      <div className="toolbar" style={{ justifyContent: 'space-between' }}>
        <span className="cell-sub">
          Live from the Roadgrid CMS (read-only) · {data?.fetchedAt ? `updated ${ago(data.fetchedAt)}` : 'loading…'} · refreshes every{' '}
          {REFRESH_MS / 1000}s
        </span>
        <a className="btn btn-ghost btn-sm" href={CMS_WEB_URL} target="_blank" rel="noreferrer">
          Open the CMS
        </a>
      </div>

      {(loadError || data?.error) && (
        <div className="closure-missing" style={{ marginBottom: 12 }}>
          {loadError ?? data?.error}
          {data?.fetchedAt && !loadError ? ' Showing the last data received.' : ''}
        </div>
      )}

      <div className="grid stat-grid" style={{ marginBottom: 18 }}>
        {statCard('Connected', s?.connected, '#0E8A63', () => setParam({ tab: null, filter: filter === 'Connected' ? null : 'Connected' }), tab === 'chargers' && filter === 'Connected')}
        {statCard('Disconnected', s?.disconnected, 'var(--ink-soft)', () => setParam({ tab: null, filter: filter === 'Disconnected' ? null : 'Disconnected' }), tab === 'chargers' && filter === 'Disconnected')}
        {statCard('Charging Now', s?.chargingNow, 'var(--blue)', () => setParam({ tab: 'charging', filter: null }), tab === 'charging')}
        {statCard('Alarms', s?.alarms, 'var(--red)', () => setParam({ tab: 'alarms', filter: null }), tab === 'alarms')}
      </div>

      <div className="tabs">
        <div className={'tab' + (tab === 'chargers' ? ' active' : '')} onClick={() => setParam({ tab: null })}>
          Chargers {s && <span className="cell-sub">({s.total})</span>}
        </div>
        <div className={'tab' + (tab === 'charging' ? ' active' : '')} onClick={() => setParam({ tab: 'charging', filter: null })}>
          Charging Now {s && <span className="cell-sub">({s.chargingNow})</span>}
        </div>
        <div className={'tab' + (tab === 'alarms' ? ' active' : '')} onClick={() => setParam({ tab: 'alarms', filter: null })}>
          Alarms {s && <span className="cell-sub">({s.alarms})</span>}
        </div>
      </div>

      <div className="toolbar">
        <input
          className="text-input"
          style={{ minWidth: 280 }}
          placeholder="Search charger ID, station, customer…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {tab === 'chargers' && (
          <div className="chip-row">
            {FILTERS.map((f) => (
              <div key={f} className={'chip' + (filter === f ? ' active' : '')} onClick={() => setParam({ filter: f === 'All' ? null : f })}>
                {f}
              </div>
            ))}
          </div>
        )}
      </div>

      {tab === 'chargers' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Charger</th>
                <th>Station</th>
                <th>Type</th>
                <th>Connection</th>
                <th>Ports</th>
                <th>Last Reported</th>
                <th>CRM</th>
              </tr>
            </thead>
            <tbody>
              {chargers.map((c) => (
                <tr key={`${c.cmsId}-${c.cpIdentity}`} onClick={() => setParam({ charger: c.cpIdentity })} style={{ cursor: 'pointer' }}>
                  <td>
                    <strong>{c.cpIdentity || '—'}</strong>
                    <div className="cell-sub">{c.label || c.name}</div>
                  </td>
                  <td>{c.station || '—'}</td>
                  <td>
                    {[c.outputType, c.capacityKw != null ? `${c.capacityKw} kW` : ''].filter(Boolean).join(' · ') || '—'}
                    <div className="cell-sub">{c.chargerType}</div>
                  </td>
                  <td>
                    <Badge tone={c.connected ? 'green' : 'grey'} dot>
                      {c.connected ? 'Connected' : 'Disconnected'}
                    </Badge>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {c.ports.map((p, i) => {
                        const v = c.connected ? portView(p) : { label: 'Offline', tone: 'grey' as BadgeTone };
                        return (
                          <Badge key={i} tone={v.tone}>
                            #{p.seq ?? i + 1} {v.label}
                          </Badge>
                        );
                      })}
                      {c.ports.length === 0 && <span className="cell-sub">—</span>}
                    </div>
                  </td>
                  <td>{ago(c.reportedAt)}</td>
                  <td>
                    <CrmLink id={c.crmChargerId} />
                    {c.crmCustomer && <div className="cell-sub">{c.crmCustomer}</div>}
                  </td>
                </tr>
              ))}
              {data && chargers.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState>{data.chargers.length ? 'No chargers match these filters.' : 'No chargers received from the CMS.'}</EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'charging' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Charger</th>
                <th>Connector</th>
                <th>Station</th>
                <th>Started</th>
                <th>Duration</th>
                <th>Energy</th>
                <th>Battery</th>
                <th>Last Update</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((x, i) => (
                <tr key={x.transactionId ?? i} onClick={() => setParam({ charger: x.cpIdentity })} style={{ cursor: 'pointer' }}>
                  <td>
                    <strong>{x.cpIdentity}</strong>
                    <div className="cell-sub">
                      <CrmLink id={x.crmChargerId} />
                    </div>
                  </td>
                  <td>{x.connectorId ?? '—'}</td>
                  <td>{x.station || '—'}</td>
                  <td>{when(x.startedAt)}</td>
                  <td>{duration(x.startedAt)}</td>
                  <td>{x.kwh != null ? `${x.kwh.toFixed(2)} kWh` : '—'}</td>
                  <td>{x.soc != null ? `${x.soc}%` : '—'}</td>
                  <td>{ago(x.lastUpdate)}</td>
                </tr>
              ))}
              {data && sessions.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState>No charging sessions in progress.</EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'alarms' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Charger</th>
                <th>Connector</th>
                <th>Status</th>
                <th>Location</th>
                <th>Time</th>
                <th>CRM</th>
              </tr>
            </thead>
            <tbody>
              {alarms.map((a, i) => (
                <tr key={i}>
                  <td>
                    <strong>{a.cpIdentity}</strong>
                  </td>
                  <td>{a.connectorId ?? '—'}</td>
                  <td>
                    <Badge tone={/fault/i.test(a.status) ? 'red' : 'amber'}>{a.status || '—'}</Badge>
                  </td>
                  <td>{a.location || '—'}</td>
                  <td>{when(a.time)}</td>
                  <td>
                    {a.crmChargerId ? (
                      <>
                        <CrmLink id={a.crmChargerId} />
                        <div className="cell-sub">
                          <Link to={`/tickets?q=${encodeURIComponent(a.crmChargerId)}`}>View tickets</Link>
                        </div>
                      </>
                    ) : (
                      <span className="cell-sub">Not in CRM</span>
                    )}
                  </td>
                </tr>
              ))}
              {data && alarms.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState>No alarms.</EmptyState>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {selectedCp && data && (
        <ChargerDetailModal
          cp={selectedCp}
          charger={selected}
          sessions={data.sessions.filter((x) => idKey(x.cpIdentity) === idKey(selectedCp))}
          alarms={data.alarms.filter((a) => idKey(a.cpIdentity) === idKey(selectedCp))}
          onClose={() => setParam({ charger: null })}
        />
      )}
    </div>
  );
}

function ChargerDetailModal({
  cp,
  charger,
  sessions,
  alarms,
  onClose,
}: {
  cp: string;
  charger: CmsCharger | null;
  sessions: CmsOverview['sessions'];
  alarms: CmsOverview['alarms'];
  onClose: () => void;
}) {
  const crmId = charger?.crmChargerId ?? sessions[0]?.crmChargerId ?? alarms[0]?.crmChargerId ?? null;
  const kv = (k: string, v: React.ReactNode) => (
    <div className="kv">
      <span className="k">{k}</span>
      <span className="v">{v || '—'}</span>
    </div>
  );

  return (
    <Modal title={`Charger ${cp}`} onClose={onClose} size="wide">
      {!charger && <p className="cell-sub">This charger is not in the CMS charger list.</p>}
      {charger && (
        <div className="kv-grid" style={{ marginBottom: 14 }}>
          {kv(
            'Connection',
            <Badge tone={charger.connected ? 'green' : 'grey'} dot>
              {charger.connected ? 'Connected' : 'Disconnected'}
            </Badge>,
          )}
          {kv('Station', charger.station)}
          {kv('Label', charger.label || charger.name)}
          {kv('Type', [charger.outputType, charger.chargerType, charger.capacityKw != null ? `${charger.capacityKw} kW` : ''].filter(Boolean).join(' · '))}
          {kv('OCPP Version', charger.ocppVersion)}
          {kv('Last Reported', when(charger.reportedAt))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {crmId ? (
          <>
            <Link className="btn btn-primary btn-sm" to={`/chargers?q=${encodeURIComponent(crmId)}`}>
              Open in CRM
            </Link>
            <Link className="btn btn-ghost btn-sm" to={`/tickets?q=${encodeURIComponent(crmId)}`}>
              View tickets
            </Link>
          </>
        ) : (
          <span className="cell-sub">This charge point ID doesn&apos;t match any charger in the CRM.</span>
        )}
      </div>

      {charger && charger.ports.length > 0 && (
        <>
          <div className="section-label">Ports</div>
          <table className="data-table" style={{ marginBottom: 16 }}>
            <thead>
              <tr>
                <th>Port</th>
                <th>Connector</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {charger.ports.map((p, i) => {
                const v = charger.connected ? portView(p) : { label: 'Offline', tone: 'grey' as BadgeTone };
                return (
                  <tr key={i}>
                    <td>#{p.seq ?? i + 1}</td>
                    <td>{p.connectorType || '—'}</td>
                    <td>
                      <Badge tone={v.tone}>{v.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      <div className="section-label">Charging now</div>
      {sessions.length === 0 ? (
        <p className="cell-sub">No session in progress.</p>
      ) : (
        <table className="data-table" style={{ marginBottom: 16 }}>
          <thead>
            <tr>
              <th>Connector</th>
              <th>Started</th>
              <th>Energy</th>
              <th>Battery</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((x, i) => (
              <tr key={x.transactionId ?? i}>
                <td>{x.connectorId ?? '—'}</td>
                <td>
                  {when(x.startedAt)} <span className="cell-sub">({duration(x.startedAt)})</span>
                </td>
                <td>{x.kwh != null ? `${x.kwh.toFixed(2)} kWh` : '—'}</td>
                <td>{x.soc != null ? `${x.soc}%` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="section-label">Alarms</div>
      {alarms.length === 0 ? (
        <p className="cell-sub">No alarms.</p>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Connector</th>
              <th>Status</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {alarms.map((a, i) => (
              <tr key={i}>
                <td>{a.connectorId ?? '—'}</td>
                <td>
                  <Badge tone={/fault/i.test(a.status) ? 'red' : 'amber'}>{a.status}</Badge>
                </td>
                <td>{when(a.time)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
