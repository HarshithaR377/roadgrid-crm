import React from 'react';
import { FormField } from './FormField';
import { fmtDate } from '@/utils/date';
import {
  WARRANTY_BASIS_LABEL,
  WARRANTY_YEAR_OPTIONS,
  computedWarranty,
  type WarrantyFormValue,
} from '@/utils/chargerRules';
import type { WarrantyBasis } from '@/types/common';

interface WarrantyFieldsProps {
  value: WarrantyFormValue;
  onChange: (next: WarrantyFormValue) => void;
  /** The charger's installation date (YYYY-MM-DD); the warranty can start from it. */
  installDate: string;
  errors?: { invoiceDate?: string; dates?: string };
  /** Offer "Custom dates" (kept for older chargers whose warranty was entered by hand). */
  allowCustom?: boolean;
}

/**
 * Warranty terms: starts on the Invoice Date or Installation Date and lasts the chosen period.
 * Start and expiry are worked out and shown read-only.
 */
export function WarrantyFields({ value, onChange, installDate, errors = {}, allowCustom = false }: WarrantyFieldsProps) {
  const set = (patch: Partial<WarrantyFormValue>) => onChange({ ...value, ...patch });
  const { start, end } = computedWarranty(value, installDate);
  const custom = !value.years;

  return (
    <>
      <FormField label="Warranty Starts From" required>
        <select className="select-input" value={value.basis} onChange={(e) => set({ basis: e.target.value as WarrantyBasis })}>
          {(Object.keys(WARRANTY_BASIS_LABEL) as WarrantyBasis[]).map((b) => (
            <option key={b} value={b}>
              {WARRANTY_BASIS_LABEL[b]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField
        label="Invoice Date"
        required={value.basis === 'invoice'}
        error={errors.invoiceDate}
        hint={value.basis === 'invoice' ? undefined : 'Optional'}
      >
        <input className="text-input" type="date" value={value.invoiceDate} onChange={(e) => set({ invoiceDate: e.target.value })} />
      </FormField>
      <FormField label="Warranty Period" required>
        <select
          className="select-input"
          value={value.years}
          onChange={(e) => set({ years: e.target.value, ...(e.target.value ? {} : { customStart: start, customEnd: end }) })}
        >
          {WARRANTY_YEAR_OPTIONS.map((y) => (
            <option key={y} value={String(y)}>
              {y} {y === 1 ? 'year' : 'years'}
            </option>
          ))}
          {(allowCustom || custom) && <option value="">Custom dates</option>}
        </select>
      </FormField>
      {custom ? (
        <>
          <FormField label="Warranty Start" required error={errors.dates}>
            <input className="text-input" type="date" value={value.customStart} onChange={(e) => set({ customStart: e.target.value })} />
          </FormField>
          <FormField label="Warranty Expiry" required>
            <input
              className="text-input"
              type="date"
              value={value.customEnd}
              min={value.customStart}
              onChange={(e) => set({ customEnd: e.target.value })}
            />
          </FormField>
        </>
      ) : (
        <>
          <FormField label="Warranty Start" hint={`Auto: ${WARRANTY_BASIS_LABEL[value.basis].toLowerCase()}`} error={errors.dates}>
            <input className="text-input" value={start ? fmtDate(`${start}T00:00:00`) : '—'} readOnly tabIndex={-1} aria-readonly />
          </FormField>
          <FormField label="Warranty Expiry" hint={`Auto: start + ${value.years} ${value.years === '1' ? 'year' : 'years'}`}>
            <input className="text-input" value={end ? fmtDate(`${end}T00:00:00`) : '—'} readOnly tabIndex={-1} aria-readonly />
          </FormField>
        </>
      )}
    </>
  );
}
