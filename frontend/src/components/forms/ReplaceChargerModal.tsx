import React, { useState } from 'react';
import { ActionModal } from '@/components/common/Modal';
import { useToast } from '@/context/ToastContext';
import { useCrmData } from '@/context/CrmDataContext';
import { replaceCharger } from '@/services/chargerService';
import type { Charger } from '@/types/charger';
import type { ChargerType } from '@/types/common';
import { CHARGER_MODELS } from '@/data/constants';
import { errorMessage } from '@/utils/permissions';
import { fmtDate } from '@/utils/date';
import { FormField } from './FormField';
import { hasErrors, required, toDateInput, type FieldErrors } from './formUtils';

import { SERIAL_EXAMPLE, SERIAL_LENGTH, normalizeSerial, serialProblem } from '@/utils/chargerRules';

type Field = 'newSerial' | 'model' | 'type' | 'power' | 'firmware' | 'installDate' | 'reason';

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface ReplaceChargerModalProps {
  charger: Charger;
  onClose: () => void;
  /** Called with the new unit after a successful replacement. */
  onReplaced: (newCharger: Charger) => void;
}

/**
 * Replace a faulty unit: step 1 collects the new unit's details, step 2 shows exactly what will
 * happen and asks for confirmation before anything is saved.
 */
export function ReplaceChargerModal({ charger, onClose, onReplaced }: ReplaceChargerModalProps) {
  const { refreshAll, getCustomerById } = useCrmData();
  const { pushToast } = useToast();
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [form, setForm] = useState<Record<Field, string>>({
    newSerial: '',
    model: charger.model,
    type: charger.type,
    power: charger.power,
    firmware: charger.firmware,
    installDate: localToday(),
    reason: '',
  });
  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function onModelChange(value: string) {
    const known = CHARGER_MODELS.find((m) => m.label === value);
    setForm((f) => ({ ...f, model: value, ...(known ? { type: known.type, power: known.power } : {}) }));
  }

  const oldInstall = toDateInput(charger.installDate);
  const oldWarrantyEnd = toDateInput(charger.warrantyEnd);
  // Mirrors the server: the new unit is covered until the old unit's warranty end (never before its install date).
  const newWarrantyEnd = oldWarrantyEnd > form.installDate ? oldWarrantyEnd : form.installDate;
  const warrantyCarried = oldWarrantyEnd > form.installDate;

  function validate(): boolean {
    const serial = normalizeSerial(form.newSerial);
    const next: FieldErrors<Field> = {
      newSerial: serialProblem(serial) ?? (serial === charger.id ? 'Must differ from the old serial' : undefined),
      model: required(form.model, 'Model'),
      power: required(form.power, 'Power rating'),
      installDate: required(form.installDate, 'Install date') ?? (form.installDate < oldInstall ? `Can't be before ${fmtDate(charger.installDate)}` : undefined),
      reason: form.reason.trim().length < 3 ? 'Give a short reason (at least 3 characters)' : undefined,
    };
    setErrors(next);
    return !hasErrors(next);
  }

  async function confirm() {
    setSaving(true);
    try {
      const { newCharger } = await replaceCharger(charger.id, {
        newSerial: normalizeSerial(form.newSerial),
        model: form.model.trim(),
        type: form.type as ChargerType,
        power: form.power.trim(),
        firmware: form.firmware.trim(),
        installDate: form.installDate,
        reason: form.reason.trim(),
      });
      await refreshAll();
      pushToast(`${charger.id} replaced by ${newCharger.id}`);
      onReplaced(newCharger);
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not replace the charger'), 'error');
      setSaving(false);
      setStep('form');
    }
  }

  if (step === 'confirm') {
    const customer = getCustomerById(charger.customerId);
    return (
      <ActionModal
        title={`Confirm replacement · ${charger.id}`}
        onClose={() => !saving && setStep('form')}
        onConfirm={confirm}
        disabled={saving}
        confirmLabel={saving ? 'Replacing…' : 'Replace charger'}
        danger
        size="default"
      >
        <p className="cell-sub" style={{ marginTop: 0 }}>This will, in one step:</p>
        <ul className="replace-summary">
          <li>
            Mark <b>{charger.id}</b> as <b>Replaced</b>. It keeps its ticket and service history and can no longer change status.
          </li>
          <li>
            Register <b>{normalizeSerial(form.newSerial)}</b> ({form.model.trim()}, {form.power.trim()}
            {form.firmware.trim() ? `, firmware ${form.firmware.trim()}` : ''}) for{' '}
            <b>{customer?.name ?? charger.customerId}</b> at {charger.address || charger.location}, installed {fmtDate(form.installDate)}, status Online.
          </li>
          <li>
            Warranty:{' '}
            {warrantyCarried ? (
              <>
                carries over the remaining cover — valid until <b>{fmtDate(newWarrantyEnd)}</b> (the old unit's end date).
              </>
            ) : (
              <>
                the old unit's warranty ended on {fmtDate(charger.warrantyEnd)}, so the new unit starts <b>out of warranty</b>. Edit it afterwards
                if a new warranty was agreed.
              </>
            )}
          </li>
          <li>Reason recorded in the audit log: “{form.reason.trim()}”.</li>
        </ul>
        <p className="cell-sub" style={{ marginBottom: 0 }}>
          Open tickets stay on {charger.id}. This can't be undone from the app.
        </p>
      </ActionModal>
    );
  }

  return (
    <ActionModal
      title={`Replace Charger · ${charger.id}`}
      onClose={onClose}
      onConfirm={() => validate() && setStep('confirm')}
      confirmLabel="Review replacement"
      size="wide"
    >
      <p className="cell-sub" style={{ marginTop: 0 }}>
        The new unit is registered for the same customer and site. Model, type, power and firmware start as the old unit's — change them if
        the replacement is different.
      </p>
      <div className="form-grid">
        <FormField
          label="New Serial Number"
          required
          error={errors.newSerial}
          hint={`${normalizeSerial(form.newSerial).length}/${SERIAL_LENGTH} letters and digits`}
        >
          <input
            className="text-input"
            value={form.newSerial}
            onChange={(e) => setForm((f) => ({ ...f, newSerial: normalizeSerial(e.target.value) }))}
            placeholder={SERIAL_EXAMPLE}
            maxLength={SERIAL_LENGTH}
            autoFocus
            style={{ fontFamily: 'monospace', letterSpacing: 0.5 }}
          />
        </FormField>
        <FormField label="Install Date" required error={errors.installDate}>
          <input className="text-input" type="date" value={form.installDate} min={oldInstall} onChange={set('installDate')} />
        </FormField>
        <FormField label="Product Model" required error={errors.model}>
          <input className="text-input" list="replace-models" value={form.model} onChange={(e) => onModelChange(e.target.value)} maxLength={120} />
          <datalist id="replace-models">
            {CHARGER_MODELS.map((m) => (
              <option key={m.key} value={m.label} />
            ))}
          </datalist>
        </FormField>
        <FormField label="Charger Type" required>
          <select className="select-input" value={form.type} onChange={set('type')}>
            <option value="AC">AC</option>
            <option value="DC">DC</option>
          </select>
        </FormField>
        <FormField label="Power Rating" required error={errors.power}>
          <input className="text-input" value={form.power} onChange={set('power')} maxLength={40} />
        </FormField>
        <FormField label="Firmware Version" hint="Optional" error={errors.firmware}>
          <input className="text-input" value={form.firmware} onChange={set('firmware')} maxLength={40} />
        </FormField>
      </div>
      <div style={{ marginTop: 14 }}>
        <FormField label="Reason for replacement" required error={errors.reason} hint="Saved in the audit log, e.g. “Power module failure, not repairable on site”">
          <textarea className="text-input" rows={2} value={form.reason} onChange={set('reason')} maxLength={500} />
        </FormField>
      </div>
      <div className="cell-sub" style={{ marginTop: 10 }}>
        Warranty for the new unit: {warrantyCarried ? `until ${fmtDate(newWarrantyEnd)} (remaining cover carried over)` : 'none — the old warranty has ended'}
      </div>
    </ActionModal>
  );
}
