import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cmsService, type LiveCharger, type LiveChargerDetail } from '@/services/cmsService';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import type { BadgeTone } from '@/types/common';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import { isAdmin, errorMessage } from '@/utils/permissions';
import { fmtDateTime } from '@/utils/date';

const REFRESH_MS = 5000;

const CONNECTOR_TONE: Record<string, BadgeTone> = {
  Available: 'green',
  Preparing: 'blue',
  Charging: 'blue',
  SuspendedEV: 'purple',
  SuspendedEVSE: 'purple',
  Finishing: 'purple',
  Reserved: 'amber',
  Unavailable: 'grey',
  Faulted: 'red',
};

const FILTERS = ['All', 'Online', 'Offline', 'Charging', 'Faulted'] as const;
type Filter = (typeof FILTERS)[number];

const isCharging = (c: LiveCharger) => c.connectors.some((k) => k.status === 'Charging');
const isFaulted = (c: LiveCharger) => c.connectors.some((k) => k.status === 'Faulted');

function matches(c: LiveCharger, f: Filter) {
  if (f === 'Online') return c.connected;
  if (f === 'Offline') return !c.connected;
  if (f === 'Charging') return c.connected && isCharging(c);
  if (f === 'Faulted') return c.connected && isFaulted(c);
  return true;
}

function timeAgo(iso: string | null): string {
  if (!iso) return 'Never';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return fmtDateTime(iso);
}

export function ChargerManagementPage() {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<LiveCharger[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const filterParam = params.get('filter') as Filter | null;
  const filter: Filter = filterParam && FILTERS.includes(filterParam) ? filterParam : 'All';
  const selectedId = params.get('charger');

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const load = useCallback(() => {
    cmsService
      .list()
      .then((r) => {
        setRows(r);
        setLoadError(null);
      })
      .catch((e) => setLoadError(errorMessage(e, 'Could not load charger status')))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  const counts = useMemo(
    () => ({
      Online: rows.filter((r) => matches(r, 'Online')).length,
      Offline: rows.filter((r) => matches(r, 'Offline')).length,
      Charging: rows.filter((r) => matches(r, 'Charging')).length,
      Faulted: rows.filter((r) => matches(r, 'Faulted')).length,
    }),
    [rows],
  );

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      if (!matches(r, filter)) return false;
      const hay = [r.id, r.model, r.customer_name, r.location, r.vendor, r.firmware].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [rows, filter, query]);

  const selected = rows.find((r) => r.id === selectedId) ?? null;

  const statCard = (label: Filter, color: string) => (
    <div
      className={'card stat-card stat-card-link' + (filter === label ? ' stat-card-active' : '')}
      onClick={() => setParam('filter', filter === label ? null : label)}
      role="link"
    >
      <div className="value" style={{ color }}>
        {counts[label as keyof typeof counts]}
      </div>
      <div className="label">{label}</div>
    </div>
  );

  return (
    <div>
      <div className="grid stat-grid" style={{ marginBottom: 18 }}>
        {statCard('Online', '#0E8A63')}
        {statCard('Offline', 'var(--ink-soft)')}
        {statCard('Charging', 'var(--blue)')}
        {statCard('Faulted', 'var(--red)')}
      </div>

      <div className="toolbar">
        <input
          className="text-input"
          style={{ minWidth: 260 }}
          placeholder="Search by charger, customer, location…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chip-row">
          {FILTERS.map((f) => (
            <div key={f} className={'chip' + (filter === f ? ' active' : '')} onClick={() => setParam('filter', f === 'All' ? null : f)}>
              {f}
            </div>
          ))}
        </div>
        <span className="cell-sub" style={{ marginLeft: 'auto' }}>
          Live · refreshes every {REFRESH_MS / 1000}s
        </span>
      </div>

      {loadError && <div className="closure-missing" style={{ marginBottom: 12 }}>{loadError}</div>}

      <div className="card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Charger</th>
              <th>Customer</th>
              <th>Connection</th>
              <th>Connectors</th>
              <th>Firmware</th>
              <th>Last Seen</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((c) => (
              <tr key={c.id} onClick={() => setParam('charger', c.id)} style={{ cursor: 'pointer' }}>
                <td>
                  <strong>{c.id}</strong>
                  <div className="cell-sub">
                    {c.model} · {c.power}
                  </div>
                </td>
                <td>
                  {c.customer_name ?? '—'}
                  <div className="cell-sub">{c.location}</div>
                </td>
                <td>
                  <Badge tone={c.connected ? 'green' : 'grey'} dot>
                    {c.connected ? 'Online' : 'Offline'}
                  </Badge>
                </td>
                <td>
                  {c.connected && c.connectors.length ? (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {c.connectors.map((k) => (
                        <Badge key={k.connectorId} tone={CONNECTOR_TONE[k.status] ?? 'grey'}>
                          #{k.connectorId} {k.status}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <span className="cell-sub">—</span>
                  )}
                </td>
                <td>{c.firmware || <span className="cell-sub">—</span>}</td>
                <td>{timeAgo(c.last_seen_at)}</td>
              </tr>
            ))}
            {loaded && visible.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState>
                    {rows.length === 0 ? 'No chargers registered yet.' : 'No chargers match these filters.'}
                  </EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card card-pad" style={{ marginTop: 16 }}>
        <div className="section-label">How chargers connect</div>
        <p className="cell-sub" style={{ margin: '6px 0 0' }}>
          In each charger&apos;s settings, set the OCPP 1.6J Central System URL to{' '}
          <code>{`wss://<this CRM's address>/ocpp/`}</code> and the Charge Point ID to the charger&apos;s ID shown above. Only
          chargers registered in the CRM can connect.
        </p>
      </div>

      {selectedId && (
        <ChargerControlModal
          chargerId={selectedId}
          charger={selected}
          onClose={() => setParam('charger', null)}
          onChanged={load}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

interface CommandDef {
  key: string;
  label: string;
  action: string;
  describe: string;
  danger?: boolean;
  payload: () => object;
}

function ChargerControlModal({
  chargerId,
  charger,
  onClose,
  onChanged,
}: {
  chargerId: string;
  charger: LiveCharger | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const admin = isAdmin(user?.role);
  const [detail, setDetail] = useState<LiveChargerDetail | null>(null);
  const [tab, setTab] = useState<'control' | 'sessions' | 'history'>('control');
  const [connectorId, setConnectorId] = useState(1);
  const [idTag, setIdTag] = useState('CRM-ADMIN');
  const [pending, setPending] = useState<CommandDef | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ title: string; body: string; ok: boolean } | null>(null);

  const loadDetail = useCallback(() => {
    cmsService.detail(chargerId).then(setDetail).catch(() => {});
  }, [chargerId]);

  useEffect(() => {
    loadDetail();
    const t = setInterval(loadDetail, REFRESH_MS);
    return () => clearInterval(t);
  }, [loadDetail]);

  const connected = charger?.connected ?? false;
  const connectorIds = charger?.connectors.length ? charger.connectors.map((k) => k.connectorId) : [1];
  const activeTx = detail?.transactions.find((t) => !t.stopped_at) ?? null;

  const commands: CommandDef[] = [
    { key: 'refresh', label: 'Refresh status', action: 'TriggerMessage', describe: 'Ask the charger to report its connector status now.', payload: () => ({ requestedMessage: 'StatusNotification' }) },
    { key: 'config', label: 'Get configuration', action: 'GetConfiguration', describe: 'Read the charger’s configuration keys.', payload: () => ({}) },
    { key: 'soft', label: 'Soft reset', action: 'Reset', describe: 'Restart the charger software. Any charging session is stopped first.', payload: () => ({ type: 'Soft' }) },
    { key: 'hard', label: 'Hard reset', action: 'Reset', danger: true, describe: 'Reboot the charger completely. Any charging session is cut off.', payload: () => ({ type: 'Hard' }) },
    { key: 'unlock', label: `Unlock connector ${connectorId}`, action: 'UnlockConnector', describe: `Release the cable on connector ${connectorId}. This can stop a session in progress.`, payload: () => ({ connectorId }) },
    { key: 'start', label: `Start charging (connector ${connectorId})`, action: 'RemoteStartTransaction', describe: `Start a charging session on connector ${connectorId} with ID tag “${idTag}”.`, payload: () => ({ connectorId, idTag: idTag.trim() }) },
    ...(activeTx
      ? [{ key: 'stop', label: `Stop charging (session #${activeTx.id})`, action: 'RemoteStopTransaction', danger: true, describe: `Stop the charging session #${activeTx.id} on connector ${activeTx.connector_id}.`, payload: () => ({ transactionId: activeTx.id }) }]
      : []),
    { key: 'off', label: 'Make unavailable', action: 'ChangeAvailability', danger: true, describe: 'Take the whole charger out of service. Customers can’t start charging until it is made available again.', payload: () => ({ connectorId: 0, type: 'Inoperative' }) },
    { key: 'on', label: 'Make available', action: 'ChangeAvailability', describe: 'Put the whole charger back into service.', payload: () => ({ connectorId: 0, type: 'Operative' }) },
  ];

  async function send(cmd: CommandDef) {
    setSending(true);
    try {
      const r = await cmsService.send(chargerId, cmd.action, cmd.payload());
      const status = (r.response as { status?: string } | null)?.status;
      setResult({ title: `${cmd.label}${status ? ` — ${status}` : ''}`, body: JSON.stringify(r.response, null, 2), ok: !status || ['Accepted', 'Unlocked', 'Scheduled'].includes(status) });
      pushToast(`${cmd.label}: ${status ?? 'done'}`);
    } catch (e) {
      const msg = errorMessage(e, 'Command failed');
      setResult({ title: `${cmd.label} failed`, body: msg, ok: false });
      pushToast(msg, 'error');
    } finally {
      setSending(false);
      setPending(null);
      loadDetail();
      setTimeout(onChanged, 800);
    }
  }

  return (
    <Modal title={`Charger ${chargerId}`} onClose={onClose} size="wide">
      <div className="kv-grid" style={{ marginBottom: 14 }}>
        <div className="kv">
          <span className="k">Connection</span>
          <span className="v">
            <Badge tone={connected ? 'green' : 'grey'} dot>
              {connected ? 'Online' : 'Offline'}
            </Badge>
          </span>
        </div>
        <div className="kv">
          <span className="k">Customer</span>
          <span className="v">{charger?.customer_name ?? '—'}</span>
        </div>
        <div className="kv">
          <span className="k">Vendor / Model</span>
          <span className="v">{[charger?.vendor, charger?.ocpp_model].filter(Boolean).join(' · ') || '—'}</span>
        </div>
        <div className="kv">
          <span className="k">Firmware</span>
          <span className="v">{charger?.firmware || '—'}</span>
        </div>
        <div className="kv">
          <span className="k">Last Seen</span>
          <span className="v">{timeAgo(charger?.last_seen_at ?? null)}</span>
        </div>
        <div className="kv">
          <span className="k">Last Boot</span>
          <span className="v">{charger?.last_boot_at ? fmtDateTime(charger.last_boot_at) : '—'}</span>
        </div>
      </div>

      {charger && charger.connectors.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          {charger.connectors.map((k) => (
            <Badge key={k.connectorId} tone={connected ? CONNECTOR_TONE[k.status] ?? 'grey' : 'grey'}>
              Connector {k.connectorId}: {k.status}
              {k.errorCode && k.errorCode !== 'NoError' ? ` (${k.errorCode})` : ''}
            </Badge>
          ))}
        </div>
      )}

      <div className="tabs">
        <div className={'tab' + (tab === 'control' ? ' active' : '')} onClick={() => setTab('control')}>
          Control
        </div>
        <div className={'tab' + (tab === 'sessions' ? ' active' : '')} onClick={() => setTab('sessions')}>
          Charging Sessions {detail && detail.transactions.length > 0 && <span className="cell-sub">({detail.transactions.length})</span>}
        </div>
        <div className={'tab' + (tab === 'history' ? ' active' : '')} onClick={() => setTab('history')}>
          Command History {detail && detail.commands.length > 0 && <span className="cell-sub">({detail.commands.length})</span>}
        </div>
      </div>

      {tab === 'control' && (
        <div>
          {!admin && <p className="cell-sub">Only admins can send commands to chargers.</p>}
          {admin && !connected && (
            <div className="closure-missing" style={{ marginBottom: 12 }}>
              This charger is offline. Commands can be sent once it connects to the CRM.
            </div>
          )}
          {admin && (
            <>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                <div className="field" style={{ minWidth: 140 }}>
                  <label>Connector</label>
                  <select className="select-input" value={connectorId} onChange={(e) => setConnectorId(Number(e.target.value))}>
                    {connectorIds.map((n) => (
                      <option key={n} value={n}>
                        Connector {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ minWidth: 180 }}>
                  <label>ID tag for remote start</label>
                  <input className="text-input" maxLength={20} value={idTag} onChange={(e) => setIdTag(e.target.value)} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {commands.map((cmd) => (
                  <button
                    key={cmd.key}
                    className={'btn btn-sm ' + (cmd.danger ? 'btn-danger' : 'btn-ghost')}
                    disabled={!connected || sending || (cmd.key === 'start' && !idTag.trim())}
                    onClick={() => setPending(cmd)}
                  >
                    {cmd.label}
                  </button>
                ))}
              </div>

              {pending && (
                <div className={pending.danger ? 'closure-missing' : 'card card-pad'} style={{ marginTop: 14 }}>
                  <strong>{pending.label}?</strong>
                  <div style={{ margin: '4px 0 10px' }}>{pending.describe}</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className={pending.danger ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm'} disabled={sending} onClick={() => send(pending)}>
                      {sending ? 'Sending…' : 'Send command'}
                    </button>
                    <button className="btn btn-ghost btn-sm" disabled={sending} onClick={() => setPending(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {result && (
            <div style={{ marginTop: 14 }}>
              <div className="section-label" style={{ color: result.ok ? undefined : 'var(--red)' }}>
                {result.title}
              </div>
              <pre className="card card-pad" style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: '6px 0 0', maxHeight: 220, overflow: 'auto' }}>
                {result.body}
              </pre>
            </div>
          )}
        </div>
      )}

      {tab === 'sessions' && (
        <table className="data-table">
          <thead>
            <tr>
              <th>Session</th>
              <th>Connector</th>
              <th>ID Tag</th>
              <th>Started</th>
              <th>Stopped</th>
              <th>Energy</th>
            </tr>
          </thead>
          <tbody>
            {detail?.transactions.map((t) => (
              <tr key={t.id}>
                <td>#{t.id}</td>
                <td>{t.connector_id}</td>
                <td>{t.id_tag || '—'}</td>
                <td>{fmtDateTime(t.started_at)}</td>
                <td>{t.stopped_at ? `${fmtDateTime(t.stopped_at)}${t.stop_reason ? ` · ${t.stop_reason}` : ''}` : <Badge tone="blue">In progress</Badge>}</td>
                <td>{t.meter_stop != null ? `${((t.meter_stop - t.meter_start) / 1000).toFixed(2)} kWh` : '—'}</td>
              </tr>
            ))}
            {detail && detail.transactions.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState>No charging sessions recorded yet.</EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}

      {tab === 'history' && (
        <table className="data-table">
          <thead>
            <tr>
              <th>Sent</th>
              <th>Command</th>
              <th>By</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {detail?.commands.map((c) => {
              const status = (c.response as { status?: string } | null)?.status;
              return (
                <tr key={c.id}>
                  <td>{fmtDateTime(c.sent_at)}</td>
                  <td>
                    {c.action}
                    <div className="cell-sub">{JSON.stringify(c.payload)}</div>
                  </td>
                  <td>{c.sent_by_name ?? '—'}</td>
                  <td>{c.error ? <Badge tone="red">{c.error}</Badge> : <Badge tone={status && !['Accepted', 'Unlocked'].includes(status) ? 'amber' : 'green'}>{status ?? 'OK'}</Badge>}</td>
                </tr>
              );
            })}
            {detail && detail.commands.length === 0 && (
              <tr>
                <td colSpan={4}>
                  <EmptyState>No commands sent yet.</EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

