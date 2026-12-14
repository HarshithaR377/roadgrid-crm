import React, { useState } from 'react';
import { ActionModal } from '@/components/common/Modal';
import { useToast } from '@/context/ToastContext';
import { useCrmData } from '@/context/CrmDataContext';
import { createCharger, updateCharger } from '@/services/chargerService';
import type { Charger } from '@/types/charger';
import { CHARGER_STATUSES, IndianLocations, type ChargerStatus, type ChargerType } from '@/types/common';
import { CHARGER_MODELS } from '@/data/constants';
import { errorMessage } from '@/utils/permissions';
import { FormField } from './FormField';
import { hasErrors, required, toDateInput, type FieldErrors } from './formUtils';
import { WarrantyFields } from './WarrantyFields';
import {
  SERIAL_EXAMPLE,
  SERIAL_LENGTH,
  newWarrantyValue,
  normalizeSerial,
  serialProblem,
  todayYmd,
  warrantyPayload,
  warrantyProblems,
  type WarrantyFormValue,
} from '@/utils/chargerRules';

type Field =
  | 'id' | 'customerId' | 'model' | 'type' | 'power' | 'firmware' | 'status'
  | 'installDate' | 'lastMaintenance' | 'location' | 'address';

/** The warranty terms of an existing charger, as the form edits them. */
export function warrantyValueOf(charger: Charger): WarrantyFormValue {
  return {
    basis: charger.warrantyBasis ?? 'installation',
    invoiceDate: toDateInput(charger.invoiceDate),
    years: charger.warrantyYears ? String(charger.warrantyYears) : '',
    customStart: toDateInput(charger.warrantyStart),
    customEnd: toDateInput(charger.warrantyEnd),
  };
}

interface ChargerFormModalProps {
  /** Omit to register a new charger. */
  charger?: Charger;
  /** Pre-selects the customer when adding from a customer profile. */
  defaultCustomerId?: string;
  onClose: () => void;
  onSaved?: (charger: Charger) => void;
}

export function ChargerFormModal({ charger, defaultCustomerId, onClose, onSaved }: ChargerFormModalProps) {
  const { customers, refreshAll, getCustomerById } = useCrmData();
  const { pushToast } = useToast();
  const today = todayYmd();
  const initialCustomer = charger?.customerId ?? defaultCustomerId ?? '';

  const [form, setForm] = useState<Record<Field, string>>({
    id: charger?.id ?? '',
    customerId: initialCustomer,
    model: charger?.model ?? '',
    type: charger?.type ?? 'AC',
    power: charger?.power ?? '',
    firmware: charger?.firmware ?? '',
    status: charger?.status ?? 'Online',
    installDate: toDateInput(charger?.installDate) || today,
    lastMaintenance: toDateInput(charger?.lastMaintenance),
    location: charger?.location ?? getCustomerById(initialCustomer)?.location ?? IndianLocations[0],
    address: charger?.address ?? '',
  });
  const [warranty, setWarranty] = useState<WarrantyFormValue>(charger ? warrantyValueOf(charger) : newWarrantyValue());
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [warrantyErrors, setWarrantyErrors] = useState<{ invoiceDate?: string; dates?: string }>({});
  const [saving, setSaving] = useState(false);

  const update = (key: Field, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    update(key, e.target.value);

  function onModelChange(value: string) {
    // Picking one of the standard models fills in its type and power rating.
    const known = CHARGER_MODELS.find((m) => m.label === value);
    setForm((f) => ({ ...f, model: value, ...(known ? { type: known.type, power: known.power } : {}) }));
  }

  function onCustomerChange(id: string) {
    const cust = getCustomerById(id);
    setForm((f) => ({ ...f, customerId: id, location: !charger && cust ? cust.location : f.location }));
  }

  function validate(): boolean {
    const next: FieldErrors<Field> = {
      id: charger ? undefined : serialProblem(form.id),
      customerId: required(form.customerId, 'Customer'),
      model: required(form.model, 'Model'),
      power: required(form.power, 'Power rating'),
      installDate: required(form.installDate, 'Installation date'),
      location: required(form.location, 'Location'),
    };
    const wErrors = warrantyProblems(warranty, form.installDate);
    setErrors(next);
    setWarrantyErrors(wErrors);
    return !hasErrors(next) && !hasErrors(wErrors);
  }

  async function save() {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = {
        customerId: form.customerId,
        model: form.model.trim(),
        type: form.type as ChargerType,
        power: form.power.trim(),
        firmware: form.firmware.trim(),
        status: form.status as ChargerStatus,
        installDate: form.installDate,
        ...warrantyPayload(warranty),
        lastMaintenance: form.lastMaintenance || null,
        location: form.location.trim(),
        address: form.address.trim(),
      };
      const saved = charger ? await updateCharger(charger.id, payload) : await createCharger({ id: normalizeSerial(form.id), ...payload });
      await refreshAll();
      pushToast(charger ? `Charger ${saved.id} updated` : `Charger ${saved.id} registered`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not save charger'), 'error');
      setSaving(false);
    }
  }

  const locations = IndianLocations.includes(form.location as (typeof IndianLocations)[number])
    ? [...IndianLocations]
    : [form.location, ...IndianLocations];

  return (
    <ActionModal
      title={charger ? `Edit Charger · ${charger.id}` : 'Register Charger'}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving}
      confirmLabel={saving ? 'Saving…' : charger ? 'Save Changes' : 'Register Charger'}
      size="wide"
    >
      <div className="form-grid">
        <FormField
          label="Serial Number"
          required
          error={errors.id}
          hint={charger ? "Serial numbers can't be changed" : `${normalizeSerial(form.id).length}/${SERIAL_LENGTH} letters and digits`}
        >
          <input
            className="text-input"
            value={form.id}
            onChange={(e) => update('id', charger ? e.target.value : normalizeSerial(e.target.value))}
            disabled={!!charger}
            placeholder={SERIAL_EXAMPLE}
            maxLength={charger ? 60 : SERIAL_LENGTH}
            autoFocus={!charger}
            style={{ fontFamily: 'monospace', letterSpacing: 0.5 }}
          />
        </FormField>
        <FormField label="Customer" required error={errors.customerId}>
          <select className="select-input" value={form.customerId} onChange={(e) => onCustomerChange(e.target.value)}>
            <option value="">Select a customer…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.id})
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Product Model" required error={errors.model}>
          <input className="text-input" list="charger-models" value={form.model} onChange={(e) => onModelChange(e.target.value)} maxLength={120} />
          <datalist id="charger-models">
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
          <input className="text-input" value={form.power} onChange={set('power')} placeholder="60 kW" maxLength={40} />
        </FormField>
        <FormField label="Firmware Version" hint="Optional" error={errors.firmware}>
          <input className="text-input" value={form.firmware} onChange={set('firmware')} placeholder="v4.2.1" maxLength={40} />
        </FormField>
        <FormField label="Status" required hint={form.status === 'Replaced' ? 'A replaced charger keeps this status' : undefined}>
          <select className="select-input" value={form.status} onChange={set('status')} disabled={form.status === 'Replaced'}>
            {(form.status === 'Replaced' ? (['Replaced'] as ChargerStatus[]) : CHARGER_STATUSES).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Installation Date" required error={errors.installDate}>
          <input className="text-input" type="date" value={form.installDate} onChange={set('installDate')} />
        </FormField>
        <FormField label="Last Maintenance" hint="Optional">
          <input className="text-input" type="date" value={form.lastMaintenance} onChange={set('lastMaintenance')} />
        </FormField>
        <WarrantyFields
          value={warranty}
          onChange={setWarranty}
          installDate={form.installDate}
          errors={warrantyErrors}
          allowCustom={!!charger && !charger.warrantyYears}
        />
        <FormField label="Location" required error={errors.location}>
          <select className="select-input" value={form.location} onChange={set('location')}>
            {locations.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <div style={{ marginTop: 14 }}>
        <FormField label="Full Address" hint="Optional — site address shown on the charger detail">
          <textarea className="text-input" rows={2} value={form.address} onChange={set('address')} maxLength={300} />
        </FormField>
      </div>
    </ActionModal>
  );
}
