import type { WarrantyBasis } from '@/types/common';

/** Every new ROADGRID serial number has exactly this many letters/digits, e.g. 042500402R02005. */
export const SERIAL_LENGTH = 15;
export const SERIAL_EXAMPLE = '042500402R02005';

/** Serial as it is stored: spaces removed, capitals. */
export function normalizeSerial(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/** Why a NEW serial number is not accepted, or undefined when it is fine. Same rule as the server. */
export function serialProblem(value: string): string | undefined {
  const v = normalizeSerial(value);
  if (!v) return 'Serial number is required';
  if (!/^[A-Z0-9]+$/.test(v)) return 'Only letters and digits';
  if (v.length !== SERIAL_LENGTH) return `Must be exactly ${SERIAL_LENGTH} characters (now ${v.length})`;
  return undefined;
}

export const WARRANTY_YEAR_OPTIONS = [1, 2, 3, 5] as const;
export const DEFAULT_WARRANTY_YEARS = 2;

export const WARRANTY_BASIS_LABEL: Record<WarrantyBasis, string> = {
  invoice: 'Invoice Date',
  installation: 'Installation Date',
};

/** Today's date as YYYY-MM-DD in local time. */
export function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** YYYY-MM-DD plus whole years (29 Feb → 28 Feb when needed). Same rule as the server. */
export function addYearsYmd(ymd: string, years: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return '';
  const y = Number(m[1]) + years;
  const month = Number(m[2]);
  const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
  const day = Math.min(Number(m[3]), lastDay);
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The warranty terms as a form edits them. years = '' means custom dates entered by hand. */
export interface WarrantyFormValue {
  basis: WarrantyBasis;
  invoiceDate: string; // YYYY-MM-DD or ''
  years: string; // '1' | '2' | '3' | '5' | '' (custom)
  /** Only used for custom dates. */
  customStart: string;
  customEnd: string;
}

export function newWarrantyValue(): WarrantyFormValue {
  return { basis: 'installation', invoiceDate: '', years: String(DEFAULT_WARRANTY_YEARS), customStart: '', customEnd: '' };
}

/** Start and end the form will save, or '' when not yet known (e.g. invoice date missing). */
export function computedWarranty(v: WarrantyFormValue, installDate: string): { start: string; end: string } {
  if (!v.years) return { start: v.customStart, end: v.customEnd };
  const start = v.basis === 'invoice' ? v.invoiceDate : installDate;
  if (!start) return { start: '', end: '' };
  return { start, end: addYearsYmd(start, Number(v.years)) };
}

export function warrantyProblems(v: WarrantyFormValue, installDate: string): { invoiceDate?: string; dates?: string } {
  if (v.basis === 'invoice' && !v.invoiceDate) return { invoiceDate: 'Invoice date is required' };
  if (!v.years) {
    if (!v.customStart || !v.customEnd) return { dates: 'Enter the warranty start and end' };
    if (v.customEnd < v.customStart) return { dates: 'End must be on or after start' };
  } else if (!computedWarranty(v, installDate).start) {
    return { dates: 'Enter the installation date' };
  }
  return {};
}

/** The fields sent to the API. */
export function warrantyPayload(v: WarrantyFormValue) {
  return {
    warrantyBasis: v.basis,
    invoiceDate: v.invoiceDate || null,
    warrantyYears: v.years ? Number(v.years) : null,
    ...(v.years ? {} : { warrantyStart: v.customStart, warrantyEnd: v.customEnd }),
  };
}
