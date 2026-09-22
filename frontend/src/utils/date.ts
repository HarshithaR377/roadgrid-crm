// ===================== Date helpers =====================
// The rest of the app stores dates as ISO strings (as a real REST API would
// return them). These helpers convert to/from Date objects for display and
// for the mock-data generator.

/** Simulated "current time" for the whole demo dataset, so SLA/aging math is stable. */
export const NOW = new Date('2026-08-28T15:30:00');

export function fmtDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return (
    d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ', ' +
    d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
  );
}

export function fmtTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function daysAgo(n: number, hour?: number, min?: number): Date {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  if (hour !== undefined) d.setHours(hour, min || 0, 0, 0);
  return d;
}

export function addMinutes(d: Date | string, m: number): Date {
  const date = typeof d === 'string' ? new Date(d) : d;
  return new Date(date.getTime() + m * 60000);
}

export function daysBetween(a: Date | string, b: Date | string): number {
  const da = typeof a === 'string' ? new Date(a) : a;
  const db = typeof b === 'string' ? new Date(b) : b;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

export function iso(d: Date): string {
  return d.toISOString();
}
