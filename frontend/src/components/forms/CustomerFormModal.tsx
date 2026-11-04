import React, { useState } from 'react';
import { ActionModal } from '@/components/common/Modal';
import { useToast } from '@/context/ToastContext';
import { useCrmData } from '@/context/CrmDataContext';
import { createCustomer, updateCustomer } from '@/services/customerService';
import type { Customer } from '@/types/customer';
import { IndianLocations } from '@/types/common';
import { errorMessage } from '@/utils/permissions';
import { FormField } from './FormField';
import { EMAIL_RE, PHONE_RE, hasErrors, required, type FieldErrors } from './formUtils';

type Field = 'name' | 'company' | 'phone' | 'email' | 'location';

interface CustomerFormModalProps {
  /** Omit to create a new customer. */
  customer?: Customer;
  onClose: () => void;
  onSaved?: (customer: Customer) => void;
}

export function CustomerFormModal({ customer, onClose, onSaved }: CustomerFormModalProps) {
  const { refreshAll } = useCrmData();
  const { pushToast } = useToast();
  const [form, setForm] = useState<Record<Field, string>>({
    name: customer?.name ?? '',
    company: customer?.company ?? '',
    phone: customer?.phone ?? '',
    email: customer?.email ?? '',
    location: customer?.location ?? IndianLocations[0],
  });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [saving, setSaving] = useState(false);

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function validate(): boolean {
    const next: FieldErrors<Field> = {
      name: required(form.name, 'Name'),
      company: required(form.company, 'Company'),
      phone: required(form.phone, 'Phone') ?? (PHONE_RE.test(form.phone.trim()) ? undefined : 'Enter a valid phone number'),
      email: required(form.email, 'Email') ?? (EMAIL_RE.test(form.email.trim()) ? undefined : 'Enter a valid email'),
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
        name: form.name.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        location: form.location.trim(),
      };
      const saved = customer ? await updateCustomer(customer.id, payload) : await createCustomer(payload);
      await refreshAll();
      pushToast(customer ? `Customer ${saved.name} updated` : `Customer ${saved.name} created (${saved.id})`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not save customer'), 'error');
      setSaving(false);
    }
  }

  // Keep existing values that aren't in the standard list selectable when editing.
  const locations = IndianLocations.includes(form.location as (typeof IndianLocations)[number])
    ? [...IndianLocations]
    : [form.location, ...IndianLocations];

  return (
    <ActionModal
      title={customer ? `Edit Customer · ${customer.id}` : 'Add Customer'}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving}
      confirmLabel={saving ? 'Saving…' : customer ? 'Save Changes' : 'Create Customer'}
      size="default"
    >
      <div className="form-grid">
        <FormField label="Customer Name" required error={errors.name}>
          <input className="text-input" value={form.name} onChange={set('name')} maxLength={120} autoFocus />
        </FormField>
        <FormField label="Company" required error={errors.company}>
          <input className="text-input" value={form.company} onChange={set('company')} maxLength={160} />
        </FormField>
        <FormField label="Phone" required error={errors.phone}>
          <input className="text-input" value={form.phone} onChange={set('phone')} placeholder="+91 90000 00000" maxLength={30} />
        </FormField>
        <FormField label="Email" required error={errors.email}>
          <input className="text-input" type="email" value={form.email} onChange={set('email')} />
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
    </ActionModal>
  );
}
