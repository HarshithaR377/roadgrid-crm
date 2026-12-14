import React, { useEffect, useState } from 'react';
import { FormField } from './FormField';
import { EMAIL_RE, PHONE_RE, required, type FieldErrors } from './formUtils';
import { IndianLocations, type CustomerType } from '@/types/common';
import { findDuplicateCustomer, type DuplicateCustomer } from '@/services/customerService';

export type CustomerField = 'name' | 'customerType' | 'company' | 'phone' | 'email' | 'location' | 'vehicleMake' | 'vehicleModel';
export type CustomerFormValue = Record<CustomerField, string>;

export const VEHICLE_MAKES = ['Tata', 'MG', 'Mahindra', 'Hyundai', 'Kia', 'BYD', 'Citroen', 'BMW', 'Mercedes-Benz', 'Volvo', 'Ather', 'Ola', 'TVS', 'Bajaj'];

export function emptyCustomer(): CustomerFormValue {
  return { name: '', customerType: 'Individual', company: '', phone: '', email: '', location: IndianLocations[0], vehicleMake: '', vehicleModel: '' };
}

export function validateCustomerFields(v: CustomerFormValue): FieldErrors<CustomerField> {
  return {
    name: required(v.name, 'Name'),
    company: v.customerType === 'Corporate' ? required(v.company, 'Company name') : undefined,
    phone: required(v.phone, 'Phone') ?? (PHONE_RE.test(v.phone.trim()) ? undefined : 'Enter a valid phone number'),
    email: required(v.email, 'Email') ?? (EMAIL_RE.test(v.email.trim()) ? undefined : 'Enter a valid email'),
    location: required(v.location, 'Location'),
  };
}

export function customerPayload(v: CustomerFormValue) {
  return {
    name: v.name.trim(),
    customerType: v.customerType as CustomerType,
    company: v.company.trim(),
    phone: v.phone.trim(),
    email: v.email.trim(),
    location: v.location.trim(),
    vehicleMake: v.vehicleMake.trim(),
    vehicleModel: v.vehicleModel.trim(),
  };
}

/**
 * Looks for an existing customer with the same phone number (any format) or email while the user types.
 * `checking` is true until the latest lookup has answered.
 */
export function useDuplicateCustomer(phone: string, email: string, exceptId?: string) {
  const [duplicate, setDuplicate] = useState<DuplicateCustomer | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const digits = phone.replace(/\D/g, '');
    const mail = EMAIL_RE.test(email.trim()) ? email.trim() : '';
    if (digits.length < 6 && !mail) {
      setDuplicate(null);
      setChecking(false);
      return;
    }
    let live = true;
    setChecking(true);
    const timer = window.setTimeout(() => {
      findDuplicateCustomer({ phone: digits.length >= 6 ? phone : undefined, email: mail || undefined, exceptId })
        .then((d) => live && setDuplicate(d))
        .catch(() => live && setDuplicate(null))
        .finally(() => live && setChecking(false));
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [phone, email, exceptId]);
  return { duplicate, checking };
}

interface CustomerFieldsProps {
  value: CustomerFormValue;
  onChange: (next: CustomerFormValue) => void;
  errors: FieldErrors<CustomerField>;
  duplicate: DuplicateCustomer | null;
  /** Shown in the duplicate warning, e.g. "Use this customer". */
  duplicateAction?: { label: string; onClick: (dup: DuplicateCustomer) => void };
  autoFocus?: boolean;
}

export function CustomerFields({ value, onChange, errors, duplicate, duplicateAction, autoFocus }: CustomerFieldsProps) {
  const set = (key: CustomerField) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...value, [key]: e.target.value });
  const locations = IndianLocations.includes(value.location as (typeof IndianLocations)[number])
    ? [...IndianLocations]
    : [value.location, ...IndianLocations];
  const corporate = value.customerType === 'Corporate';

  return (
    <>
      {duplicate && (
        <div className="dup-warning" role="alert">
          <div>
            <b>Already registered:</b> {duplicate.name} ({duplicate.id}) has this {duplicate.field === 'phone' ? 'phone number' : 'email'}.
            Add the charger to that customer instead of creating a new one.
          </div>
          {duplicateAction && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => duplicateAction.onClick(duplicate)}>
              {duplicateAction.label}
            </button>
          )}
        </div>
      )}
      <div className="form-grid">
        <FormField label="Customer Type" required>
          <div className="seg-toggle" role="radiogroup" aria-label="Customer type">
            {(['Individual', 'Corporate'] as CustomerType[]).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={value.customerType === t}
                className={'seg' + (value.customerType === t ? ' active' : '')}
                onClick={() => onChange({ ...value, customerType: t })}
              >
                {t}
              </button>
            ))}
          </div>
        </FormField>
        <FormField label={corporate ? 'Contact Person' : 'Customer Name'} required error={errors.name}>
          <input className="text-input" value={value.name} onChange={set('name')} maxLength={120} autoFocus={autoFocus} />
        </FormField>
        <FormField label="Company" required={corporate} hint={corporate ? undefined : 'Optional'} error={errors.company}>
          <input className="text-input" value={value.company} onChange={set('company')} maxLength={160} />
        </FormField>
        <FormField label="Phone" required error={errors.phone}>
          <input className="text-input" value={value.phone} onChange={set('phone')} placeholder="+91 90000 00000" maxLength={30} />
        </FormField>
        <FormField label="Email" required error={errors.email}>
          <input className="text-input" type="email" value={value.email} onChange={set('email')} />
        </FormField>
        <FormField label="Location" required error={errors.location}>
          <select className="select-input" value={value.location} onChange={set('location')}>
            {locations.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Vehicle Make" hint="Optional">
          <input className="text-input" list="vehicle-makes" value={value.vehicleMake} onChange={set('vehicleMake')} placeholder="Tata" maxLength={60} />
          <datalist id="vehicle-makes">
            {VEHICLE_MAKES.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </FormField>
        <FormField label="Vehicle Model" hint="Optional">
          <input className="text-input" value={value.vehicleModel} onChange={set('vehicleModel')} placeholder="Nexon EV" maxLength={60} />
        </FormField>
      </div>
    </>
  );
}
