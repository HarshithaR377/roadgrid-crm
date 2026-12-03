// Small helpers shared by the create/edit form modals. These checks are for fast feedback only;
// the backend validates every field again with Zod.

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_RE = /^[0-9+()\-\s]{5,30}$/;

export function required(value: string, label: string): string | undefined {
  return value.trim() ? undefined : `${label} is required`;
}

/** ISO datetime from the API → value for <input type="date">. */
export function toDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  // The API sends calendar dates as the UTC instant of local midnight (e.g. 1 Dec in IST is
  // "2026-11-30T18:30:00.000Z"), so read the date in local time; slicing the string gave the day before.
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Password rule shown in the forms — kept identical to the backend PASSWORD schema. */
export function passwordProblem(pw: string): string | undefined {
  if (pw.length < 8) return 'At least 8 characters';
  if (!/[A-Za-z]/.test(pw)) return 'Must contain a letter';
  if (!/[0-9]/.test(pw)) return 'Must contain a digit';
  return undefined;
}

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean);
}
