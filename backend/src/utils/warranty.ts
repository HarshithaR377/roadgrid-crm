import type { WarrantyBasis } from '../types';

/** Warranty periods offered when a charger is registered or its warranty is edited. */
export const WARRANTY_YEAR_OPTIONS = [1, 2, 3, 5] as const;

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})/;

/** A date as YYYY-MM-DD. Accepts YYYY-MM-DD, a full ISO timestamp or a Date (calendar date in local time). */
export function toYmd(value: string | Date): string {
  if (typeof value === 'string') {
    const m = YMD_RE.exec(value);
    if (m && value.length === 10) return value;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`Not a date: ${String(value)}`);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** YYYY-MM-DD plus whole years. 29 February becomes 28 February in a year that has no 29th. */
export function addYearsYmd(ymd: string, years: number): string {
  const m = YMD_RE.exec(ymd);
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${ymd}`);
  const y = Number(m[1]) + years;
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
  const day = Math.min(Number(m[3]), lastDay);
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export interface WarrantyTerms {
  warrantyBasis: WarrantyBasis;
  /** null = the dates were entered by hand (older chargers, or a custom agreement). */
  warrantyYears: number | null;
  invoiceDate: string | null;
  installDate: string;
}

/**
 * Works out the warranty window from its terms: it starts on the invoice date or the installation
 * date and ends `warrantyYears` later. Returns null when the terms don't set a period
 * (the caller keeps the hand-entered dates then).
 */
export function computeWarranty(t: WarrantyTerms): { warrantyStart: string; warrantyEnd: string } | null {
  if (t.warrantyYears == null) return null;
  const startSource = t.warrantyBasis === 'invoice' ? t.invoiceDate : t.installDate;
  if (!startSource) return null;
  const warrantyStart = toYmd(startSource);
  return { warrantyStart, warrantyEnd: addYearsYmd(warrantyStart, t.warrantyYears) };
}
