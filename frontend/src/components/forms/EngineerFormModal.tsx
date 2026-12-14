import React, { useState } from 'react';
import { ActionModal } from '@/components/common/Modal';
import { useToast } from '@/context/ToastContext';
import { useCrmData } from '@/context/CrmDataContext';
import { createEngineer, updateEngineer } from '@/services/engineerService';
import type { Engineer } from '@/types/engineer';
import { ENGINEER_SPECIALIZATIONS, IndianLocations, type EngineerAvailability, type EngineerSpecialization } from '@/types/common';
import { errorMessage } from '@/utils/permissions';
import { FormField } from './FormField';
import { PHONE_RE, hasErrors, required, type FieldErrors } from './formUtils';

type Field = 'name' | 'empId' | 'location' | 'specialization' | 'status' | 'phone';

interface EngineerFormModalProps {
  /** Omit to add a new engineer. */
  engineer?: Engineer;
  onClose: () => void;
  onSaved?: (engineer: Engineer) => void;
}

export function EngineerFormModal({ engineer, onClose, onSaved }: EngineerFormModalProps) {
  const { refreshAll } = useCrmData();
  const { pushToast } = useToast();
  const [form, setForm] = useState<Record<Field, string>>({
    name: engineer?.name ?? '',
    empId: engineer?.empId ?? '',
    location: engineer?.location ?? IndianLocations[0],
    specialization: engineer?.specialization ?? '',
    status: engineer?.status ?? 'Available',
    phone: engineer?.phone ?? '',
  });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [saving, setSaving] = useState(false);

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function validate(): boolean {
    const next: FieldErrors<Field> = {
      name: required(form.name, 'Name'),
      empId: required(form.empId, 'Employee ID'),
      location: required(form.location, 'Location'),
      phone: required(form.phone, 'Phone') ?? (PHONE_RE.test(form.phone.trim()) ? undefined : 'Enter a valid phone number'),
    };
    setErrors(next);
    return !hasErrors(next);
  }

  async function save() {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        empId: form.empId.trim(),
        location: form.location.trim(),
        specialization: (form.specialization || null) as EngineerSpecialization | null,
        status: form.status as EngineerAvailability,
        phone: form.phone.trim(),
      };
      const saved = engineer ? await updateEngineer(engineer.id, payload) : await createEngineer(payload);
      await refreshAll();
      pushToast(engineer ? `Engineer ${saved.name} updated` : `Engineer ${saved.name} added (${saved.id})`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not save engineer'), 'error');
      setSaving(false);
    }
  }

  const locations = IndianLocations.includes(form.location as (typeof IndianLocations)[number])
    ? [...IndianLocations]
    : [form.location, ...IndianLocations];

  return (
    <ActionModal
      title={engineer ? `Edit Engineer · ${engineer.id}` : 'Add Service Engineer'}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving}
      confirmLabel={saving ? 'Saving…' : engineer ? 'Save Changes' : 'Add Engineer'}
      size="default"
    >
      <div className="form-grid">
        <FormField label="Full Name" required error={errors.name}>
          <input className="text-input" value={form.name} onChange={set('name')} maxLength={120} autoFocus />
        </FormField>
        <FormField label="Employee ID" required error={errors.empId}>
          <input className="text-input" value={form.empId} onChange={set('empId')} placeholder="RG-EMP-1200" maxLength={40} />
        </FormField>
        <FormField label="Phone" required error={errors.phone}>
          <input className="text-input" value={form.phone} onChange={set('phone')} placeholder="+91 98450 00000" maxLength={30} />
        </FormField>
        <FormField label="Base Location" required error={errors.location}>
          <select className="select-input" value={form.location} onChange={set('location')}>
            {locations.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Specialization" hint="Optional">
          <select className="select-input" value={form.specialization} onChange={set('specialization')}>
            <option value="">Not specified</option>
            {ENGINEER_SPECIALIZATIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Availability" required>
          <select className="select-input" value={form.status} onChange={set('status')}>
            <option value="Available">Available</option>
            <option value="Busy">Busy</option>
          </select>
        </FormField>
      </div>
    </ActionModal>
  );
}
