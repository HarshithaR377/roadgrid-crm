import React, { useState } from 'react';
import { ActionModal } from '@/components/common/Modal';
import { useToast } from '@/context/ToastContext';
import { useCrmData } from '@/context/CrmDataContext';
import { updateCharger } from '@/services/chargerService';
import { createWarrantyTransaction, updateWarrantyTransaction } from '@/services/warrantyService';
import type { Charger } from '@/types/charger';
import { WARRANTY_PAYMENT_STATUSES, type WarrantyPaymentStatus, type WarrantyTransaction } from '@/types/warranty';
import { errorMessage } from '@/utils/permissions';
import { fmtDate } from '@/utils/date';
import { WARRANTY_YEAR_OPTIONS, todayYmd, warrantyPayload, warrantyProblems, type WarrantyFormValue } from '@/utils/chargerRules';
import { FormField } from './FormField';
import { WarrantyFields } from './WarrantyFields';
import { warrantyValueOf } from './ChargerFormModal';
import { hasErrors, toDateInput } from './formUtils';

/** Edit Warranty: change where the warranty starts from, the invoice date and the period (dates are recalculated). */
export function EditWarrantyModal({ charger, onClose, onSaved }: { charger: Charger; onClose: () => void; onSaved?: () => void }) {
  const { refreshAll, getCustomerById } = useCrmData();
  const { pushToast } = useToast();
  const [value, setValue] = useState<WarrantyFormValue>(warrantyValueOf(charger));
  const [installDate, setInstallDate] = useState(toDateInput(charger.installDate));
  const [errors, setErrors] = useState<{ invoiceDate?: string; dates?: string }>({});
  const [saving, setSaving] = useState(false);

  async function save() {
    const problems = warrantyProblems(value, installDate);
    setErrors(problems);
    if (hasErrors(problems)) return;
    setSaving(true);
    try {
      await updateCharger(charger.id, { installDate, ...warrantyPayload(value) });
      await refreshAll();
      pushToast(`Warranty of ${charger.id} updated`);
      onSaved?.();
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not update the warranty'), 'error');
      setSaving(false);
    }
  }

  return (
    <ActionModal
      title={`Edit Warranty · ${charger.id}`}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving}
      confirmLabel={saving ? 'Saving…' : 'Save Warranty'}
      size="wide"
    >
      <div className="cell-sub" style={{ marginBottom: 12 }}>
        {charger.model} · {getCustomerById(charger.customerId)?.name ?? charger.customerId}. Currently covered{' '}
        {fmtDate(charger.warrantyStart)} – {fmtDate(charger.warrantyEnd)}.
      </div>
      <div className="form-grid">
        <FormField label="Installation Date" required>
          <input className="text-input" type="date" value={installDate} onChange={(e) => setInstallDate(e.target.value)} />
        </FormField>
        <WarrantyFields value={value} onChange={setValue} installDate={installDate} errors={errors} allowCustom />
      </div>
    </ActionModal>
  );
}

const PAYMENT_MODES = ['UPI', 'Card', 'Net Banking', 'Wallet', 'Bank Transfer', 'Cash', 'Cheque'];

interface TxnModalProps {
  /** Omit to record a new purchase. */
  txn?: WarrantyTransaction;
  /** Pre-selects the charger for a new purchase. */
  defaultChargerId?: string;
  onClose: () => void;
  onSaved: (t: WarrantyTransaction) => void;
}

/** Record an online warranty purchase, or update its payment details. A Paid purchase extends the warranty. */
export function WarrantyTransactionModal({ txn, defaultChargerId, onClose, onSaved }: TxnModalProps) {
  const { chargers, getCustomerById, getChargerById, refreshAll } = useCrmData();
  const { pushToast } = useToast();
  const [form, setForm] = useState({
    chargerId: txn?.chargerId ?? defaultChargerId ?? '',
    planYears: String(txn?.planYears ?? 1),
    amount: txn ? String(txn.amount) : '',
    paymentMode: txn?.paymentMode ?? 'UPI',
    paymentStatus: (txn?.paymentStatus ?? 'Pending') as WarrantyPaymentStatus,
    paymentRef: txn?.paymentRef ?? '',
    purchasedAt: txn?.purchasedAt ?? todayYmd(),
    notes: txn?.notes ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const charger = form.chargerId ? getChargerById(form.chargerId) : undefined;
  const locked = !!txn?.extendedTo; // already extended: the plan length is fixed

  async function save() {
    const amount = Number(form.amount);
    const next = {
      chargerId: form.chargerId ? undefined : 'Select the charger',
      amount: form.amount.trim() === '' || Number.isNaN(amount) || amount < 0 ? 'Enter the amount paid' : undefined,
      paymentMode: form.paymentMode.trim() ? undefined : 'Payment mode is required',
      purchasedAt: form.purchasedAt ? undefined : 'Purchase date is required',
    };
    setErrors(next);
    if (hasErrors(next)) return;
    setSaving(true);
    try {
      const body = {
        planYears: Number(form.planYears),
        amount,
        paymentMode: form.paymentMode.trim(),
        paymentStatus: form.paymentStatus,
        paymentRef: form.paymentRef.trim(),
        purchasedAt: form.purchasedAt,
        notes: form.notes.trim(),
      };
      const saved = txn
        ? await updateWarrantyTransaction(txn.id, locked ? { ...body, planYears: undefined } : body)
        : await createWarrantyTransaction({ chargerId: form.chargerId, ...body });
      await refreshAll();
      pushToast(
        saved.extendedTo && !txn?.extendedTo
          ? `${saved.txnNumber} saved · warranty extended to ${fmtDate(`${saved.extendedTo}T00:00:00`)}`
          : `${saved.txnNumber} saved`,
      );
      onSaved(saved);
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not save the transaction'), 'error');
      setSaving(false);
    }
  }

  return (
    <ActionModal
      title={txn ? `Warranty Transaction · ${txn.txnNumber}` : 'Record Warranty Purchase'}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving}
      confirmLabel={saving ? 'Saving…' : txn ? 'Save Changes' : 'Record Purchase'}
      size="wide"
    >
      <div className="form-grid">
        <FormField label="Charger" required error={errors.chargerId}>
          <select className="select-input" value={form.chargerId} onChange={set('chargerId')} disabled={!!txn}>
            <option value="">Select a charger…</option>
            {chargers
              .filter((c) => c.status !== 'Replaced' || c.id === form.chargerId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} · {getCustomerById(c.customerId)?.name ?? c.customerId}
                </option>
              ))}
          </select>
        </FormField>
        <FormField label="Plan" required hint={locked ? 'Fixed: this purchase already extended the warranty' : undefined}>
          <select className="select-input" value={form.planYears} onChange={set('planYears')} disabled={locked}>
            {WARRANTY_YEAR_OPTIONS.map((y) => (
              <option key={y} value={String(y)}>
                {y} {y === 1 ? 'year' : 'years'} extended warranty
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Amount (₹)" required error={errors.amount}>
          <input className="text-input" type="number" min={0} step="0.01" value={form.amount} onChange={set('amount')} placeholder="4999" />
        </FormField>
        <FormField label="Purchase Date" required error={errors.purchasedAt}>
          <input className="text-input" type="date" value={form.purchasedAt} onChange={set('purchasedAt')} />
        </FormField>
        <FormField label="Payment Mode" required error={errors.paymentMode}>
          <input className="text-input" list="payment-modes" value={form.paymentMode} onChange={set('paymentMode')} maxLength={40} />
          <datalist id="payment-modes">
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </FormField>
        <FormField label="Payment Status" required>
          <select className="select-input" value={form.paymentStatus} onChange={set('paymentStatus')}>
            {WARRANTY_PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Transaction / Payment Reference" hint="Optional, e.g. the gateway payment id">
          <input className="text-input" value={form.paymentRef} onChange={set('paymentRef')} maxLength={120} />
        </FormField>
      </div>
      <div style={{ marginTop: 14 }}>
        <FormField label="Notes" hint="Optional">
          <textarea className="text-input" rows={2} value={form.notes} onChange={set('notes')} maxLength={1000} />
        </FormField>
      </div>
      <div className="cell-sub" style={{ marginTop: 10 }}>
        {txn?.extendedTo
          ? `This purchase extended the warranty from ${fmtDate(`${txn.extendedFrom}T00:00:00`)} to ${fmtDate(`${txn.extendedTo}T00:00:00`)}. Marking it Refunded gives that back.`
          : charger
            ? `When the payment is Paid, the warranty (now ending ${fmtDate(charger.warrantyEnd)}) is extended by the plan length.`
            : 'When the payment is Paid, the charger’s warranty is extended by the plan length.'}
      </div>
    </ActionModal>
  );
}
