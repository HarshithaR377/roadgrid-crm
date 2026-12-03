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

type Field =
  | 'id' | 'customerId' | 'model' | 'type' | 'power' | 'firmware' | 'status'
  | 'installDate' | 'warrantyStart' | 'warrantyEnd' | 'lastMaintenance' | 'location' | 'address';

const SERIAL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,59}$/;

interface ChargerFormModalProps {
  /** Omit to register a new charger. */
  charger?: Charger;
  /** Pre-selects the customer when adding from a customer profile. */
  defaultCustomerId?: string;
  onClose: () => void;
  onSaved?: (charger: Charger) => void;
}

function addYears(date: string, years: number): string {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString().slice(0, 10);
}

export function ChargerFormModal({ charger, defaultCustomerId, onClose, onSaved }: ChargerFormModalProps) {
  const { customers, refreshAll, getCustomerById } = useCrmData();
  const { pushToast } = useToast();
  const today = new Date().toISOString().slice(0, 10);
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
    warrantyStart: toDateInput(charger?.warrantyStart) || today,
    warrantyEnd: toDateInput(charger?.warrantyEnd) || addYears(today, 2),
    lastMaintenance: toDateInput(charger?.lastMaintenance),
    location: charger?.location ?? getCustomerById(initialCustomer)?.location ?? IndianLocations[0],
    address: charger?.address ?? '',
  });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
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
      id: charger ? undefined : required(form.id, 'Serial number') ?? (SERIAL_RE.test(form.id.trim()) ? undefined : '3–60 characters: letters, digits, . _ -'),
      customerId: required(form.customerId, 'Customer'),
      model: required(form.model, 'Model'),
      power: required(form.power, 'Power rating'),
      firmware: required(form.firmware, 'Firmware'),
      installDate: required(form.installDate, 'Installation date'),
      warrantyStart: required(form.warrantyStart, 'Warranty start'),
      warrantyEnd:
        required(form.warrantyEnd, 'Warranty end') ??
        (form.warrantyEnd < form.warrantyStart ? 'Must be on or after warranty start' : undefined),
      location: required(form.location, 'Location'),
    };
    setErrors(next);
    return !hasErrors(next);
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
        warrantyStart: form.warrantyStart,
        warrantyEnd: form.warrantyEnd,
        lastMaintenance: form.lastMaintenance || null,
        location: form.location.trim(),
        address: form.address.trim(),
      };
      const saved = charger ? await updateCharger(charger.id, payload) : await createCharger({ id: form.id.trim(), ...payload });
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
        <FormField label="Serial Number" required error={errors.id} hint={charger ? "Serial numbers can't be changed" : undefined}>
          <input
            className="text-input"
            value={form.id}
            onChange={set('id')}
            disabled={!!charger}
            placeholder="RG-DC-120-10010"
            maxLength={60}
            autoFocus={!charger}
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
        <FormField label="Firmware Version" required error={errors.firmware}>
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
        <FormField label="Warranty Start" required error={errors.warrantyStart}>
          <input className="text-input" type="date" value={form.warrantyStart} onChange={set('warrantyStart')} />
        </FormField>
        <FormField label="Warranty End" required error={errors.warrantyEnd}>
          <input className="text-input" type="date" value={form.warrantyEnd} min={form.warrantyStart} onChange={set('warrantyEnd')} />
        </FormField>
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
