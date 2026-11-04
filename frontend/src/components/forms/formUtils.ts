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
  return iso ? iso.slice(0, 10) : '';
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
