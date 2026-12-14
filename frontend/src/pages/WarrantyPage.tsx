import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { WarrantyRecord, WarrantyTransaction, WarrantyPaymentStatus } from '@/types/warranty';
import type { BadgeTone } from '@/types/common';
import { getWarrantyRecords, getWarrantyTransactions } from '@/services/warrantyService';
import { useCrmData } from '@/context/CrmDataContext';
import { useAuth } from '@/context/AuthContext';
import { Badge } from '@/components/common/Badge';
import { Icon } from '@/components/common/Icon';
import { EmptyState } from '@/components/common/EmptyState';
import { EditWarrantyModal, WarrantyTransactionModal } from '@/components/forms/WarrantyModals';
import { fmtDate } from '@/utils/date';
import { canEditRecords, canExport } from '@/utils/permissions';
import { WARRANTY_BASIS_LABEL } from '@/utils/chargerRules';

const STATUS_FILTERS = ['All', 'Active', 'Expiring Soon', 'Expired'] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const PAYMENT_TONE: Record<WarrantyPaymentStatus, BadgeTone> = { Pending: 'amber', Paid: 'green', Failed: 'red', Refunded: 'grey' };
const inr = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const ymdDate = (v: string | null) => (v ? fmtDate(`${v}T00:00:00`) : '—');

export function WarrantyPage() {
  const { tickets, chargers, getCustomerById, getChargerById } = useCrmData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'transactions' ? 'transactions' : 'records';
  const statusParam = params.get('status') as StatusFilter | null;
  const filter: StatusFilter = statusParam && STATUS_FILTERS.includes(statusParam) ? statusParam : 'All';
  const payParam = params.get('payment') as WarrantyPaymentStatus | null;

  const [records, setRecords] = useState<WarrantyRecord[]>([]);
  const [txns, setTxns] = useState<WarrantyTransaction[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [txnModal, setTxnModal] = useState<{ txn?: WarrantyTransaction; chargerId?: string } | null>(null);
  const canEdit = canEditRecords(user?.role);
  const canSeeTxns = canExport(user?.role); // ADMIN, MANAGER, SUPPORT_AGENT

  useEffect(() => {
    getWarrantyRecords().then(setRecords);
  }, [tickets, chargers]);
  useEffect(() => {
    if (canSeeTxns) getWarrantyTransactions().then(setTxns).catch(() => setTxns([]));
  }, [canSeeTxns, chargers]);

  function setParam(key: string, value: string | null) {
    setParams((p) => {
      if (value === null) p.delete(key);
      else p.set(key, value);
      return p;
    }, { replace: true });
  }

  const rows = records.filter((r) => filter === 'All' || r.status === filter);
  const counts = {
    Active: records.filter((r) => r.status === 'Active').length,
    'Expiring Soon': records.filter((r) => r.status === 'Expiring Soon').length,
    Expired: records.filter((r) => r.status === 'Expired').length,
  };
  const txnRows = txns.filter((t) => !payParam || t.paymentStatus === payParam);
  const paidTotal = txns.filter((t) => t.paymentStatus === 'Paid').reduce((s, t) => s + t.amount, 0);
  const editingCharger = editing ? getChargerById(editing) : undefined;

  const statCard = (label: string, value: React.ReactNode, color: string, onClick: () => void, active: boolean) => (
    <div className={'card stat-card stat-card-link' + (active ? ' stat-card-active' : '')} onClick={onClick} role="link">
      <div className="value" style={{ color }}>
        {value}
      </div>
      <div className="label">{label}</div>
    </div>
  );

  return (
    <div>
      <div className="tabs" style={{ marginBottom: 16 }}>
        <div className={'tab' + (tab === 'records' ? ' active' : '')} onClick={() => setParam('tab', null)}>
          Warranty Records
        </div>
        {canSeeTxns && (
          <div className={'tab' + (tab === 'transactions' ? ' active' : '')} onClick={() => setParam('tab', 'transactions')}>
            Warranty Transactions {txns.length > 0 && <span className="cell-sub">({txns.length})</span>}
          </div>
        )}
      </div>

      {tab === 'records' && (
        <>
          <div className="grid stat-grid" style={{ marginBottom: 18 }}>
            {statCard('Active Warranty', counts.Active, '#0E8A63', () => setParam('status', filter === 'Active' ? null : 'Active'), filter === 'Active')}
            {statCard('Expiring Soon', counts['Expiring Soon'], 'var(--amber)', () => setParam('status', filter === 'Expiring Soon' ? null : 'Expiring Soon'), filter === 'Expiring Soon')}
            {statCard('Expired', counts.Expired, 'var(--red)', () => setParam('status', filter === 'Expired' ? null : 'Expired'), filter === 'Expired')}
          </div>
          <div className="toolbar">
            <div className="chip-row">
              {STATUS_FILTERS.map((f) => (
                <div key={f} className={'chip' + (filter === f ? ' active' : '')} onClick={() => setParam('status', f === 'All' ? null : f)}>
                  {f}
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Charger</th>
                  <th>Customer</th>
                  <th>Starts From</th>
                  <th>Period</th>
                  <th>Warranty Start</th>
                  <th>Warranty Expiry</th>
                  <th>Status</th>
                  <th>Days Remaining</th>
                  {canEdit && <th />}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={canEdit ? 9 : 8}>
                      <EmptyState>No warranty records match this filter.</EmptyState>
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.chargerId} onClick={() => navigate(`/customers/${r.customerId}`)}>
                    <td className="cell-link">
                      {r.chargerId}
                      <div className="cell-sub">{r.model}</div>
                    </td>
                    <td>{getCustomerById(r.customerId)?.name}</td>
                    <td>
                      {WARRANTY_BASIS_LABEL[r.warrantyBasis] ?? '—'}
                      {r.warrantyBasis === 'invoice' && r.invoiceDate && <div className="cell-sub">{fmtDate(r.invoiceDate)}</div>}
                    </td>
                    <td>{r.warrantyYears ? `${r.warrantyYears} yr` : <span className="cell-sub">Custom</span>}</td>
                    <td>{fmtDate(r.warrantyStart)}</td>
                    <td>{fmtDate(r.warrantyEnd)}</td>
                    <td>
                      <Badge tone={r.status === 'Active' ? 'green' : r.status === 'Expiring Soon' ? 'amber' : 'red'}>{r.status}</Badge>
                    </td>
                    <td>{r.daysLeft >= 0 ? `${r.daysLeft} days` : `${Math.abs(r.daysLeft)} days ago`}</td>
                    {canEdit && (
                      <td style={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setEditing(r.chargerId)} title="Edit warranty">
                          <Icon name="edit" size={13} /> Edit
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => setTxnModal({ chargerId: r.chargerId })}
                          title="Record an online warranty purchase for this charger"
                        >
                          <Icon name="plus" size={13} /> Purchase
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'transactions' && canSeeTxns && (
        <>
          <div className="grid stat-grid" style={{ marginBottom: 18 }}>
            {statCard('All Purchases', txns.length, 'var(--ink)', () => setParam('payment', null), !payParam)}
            {(['Paid', 'Pending', 'Failed', 'Refunded'] as WarrantyPaymentStatus[]).map((s) =>
              statCard(
                s,
                txns.filter((t) => t.paymentStatus === s).length,
                s === 'Paid' ? '#0E8A63' : s === 'Pending' ? 'var(--amber)' : s === 'Failed' ? 'var(--red)' : 'var(--ink-soft)',
                () => setParam('payment', payParam === s ? null : s),
                payParam === s,
              ),
            )}
          </div>
          <div className="toolbar">
            <div className="cell-sub">Paid total: <b>{inr(paidTotal)}</b></div>
            {canEdit && (
              <button className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setTxnModal({})}>
                <Icon name="plus" size={13} /> Record Purchase
              </button>
            )}
          </div>
          <div className="card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Transaction</th>
                  <th>Charger / Customer</th>
                  <th>Plan</th>
                  <th>Amount</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Warranty Extended</th>
                </tr>
              </thead>
              <tbody>
                {txnRows.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState>
                        {txns.length === 0 ? 'No warranty purchases recorded yet.' : 'No transactions with this payment status.'}
                      </EmptyState>
                    </td>
                  </tr>
                )}
                {txnRows.map((t) => (
                  <tr key={t.id} onClick={canEdit ? () => setTxnModal({ txn: t }) : undefined}>
                    <td>
                      <span className="cell-link">{t.txnNumber}</span>
                      <div className="cell-sub">{ymdDate(t.purchasedAt)}</div>
                    </td>
                    <td>
                      {t.chargerId}
                      <div className="cell-sub">{getCustomerById(t.customerId)?.name ?? t.customerId}</div>
                    </td>
                    <td>{t.planYears} yr</td>
                    <td>{inr(t.amount)}</td>
                    <td>
                      {t.paymentMode}
                      {t.paymentRef && <div className="cell-sub">{t.paymentRef}</div>}
                    </td>
                    <td>
                      <Badge tone={PAYMENT_TONE[t.paymentStatus]}>{t.paymentStatus}</Badge>
                    </td>
                    <td>{t.extendedTo ? `${ymdDate(t.extendedFrom)} → ${ymdDate(t.extendedTo)}` : <span className="cell-sub">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {editingCharger && <EditWarrantyModal charger={editingCharger} onClose={() => setEditing(null)} />}
      {txnModal && (
        <WarrantyTransactionModal
          txn={txnModal.txn}
          defaultChargerId={txnModal.chargerId}
          onClose={() => setTxnModal(null)}
          onSaved={(saved) => {
            setTxns((list) => [saved, ...list.filter((x) => x.id !== saved.id)]);
            if (!txnModal.txn) setParam('tab', 'transactions');
          }}
        />
      )}
    </div>
  );
}

