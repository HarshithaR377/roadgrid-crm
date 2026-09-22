import type { Customer } from '@/types/customer';
import type { Charger } from '@/types/charger';
import type { Engineer } from '@/types/engineer';
import type { Ticket } from '@/types/ticket';
import { CUSTOMERS_SEED } from './customers.seed';
import { buildChargers } from './chargers.seed';
import { ENGINEERS_SEED } from './engineers.seed';
import { buildTickets } from './tickets.seed';
import { warrantyInfo } from '@/utils/warranty';

/**
 * This module stands in for a real backend's persistence layer.
 * Every function in `src/services` reads and writes through here.
 * Swapping the services to call a real REST API later means this
 * file (and only this file) goes away.
 */

function buildInitialState() {
  const chargers: Charger[] = buildChargers().map((ch) => {
    const customer = CUSTOMERS_SEED.find((c) => c.id === ch.customerId)!;
    return { ...ch, location: customer.location };
  });

  const customers: Customer[] = CUSTOMERS_SEED.map((c) => ({
    ...c,
    chargerIds: chargers.filter((ch) => ch.customerId === c.id).map((ch) => ch.id),
    activeTickets: 0,
    warrantyStatus: 'N/A',
    lastServiceDate: null,
  }));

  const engineers: Engineer[] = ENGINEERS_SEED.map((e) => ({ ...e, openTicketsCount: 0, totalTickets: 0 }));

  const tickets: Ticket[] = buildTickets(CUSTOMERS_SEED, chargers, engineers);

  return { customers, chargers, engineers, tickets };
}

const state = buildInitialState();

/** Recompute denormalized counters after any ticket mutation — mirrors what SQL views/joins would do on a real backend. */
export function recomputeDerivedFields(): void {
  state.customers.forEach((c) => {
    const custTickets = state.tickets.filter((t) => t.customerId === c.id);
    c.activeTickets = custTickets.filter((t) => !['Resolved', 'Closed'].includes(t.status)).length;

    const custChargers = state.chargers.filter((ch) => ch.customerId === c.id);
    const worst = custChargers.reduce<'Active' | 'Expiring Soon' | 'Expired'>((acc, ch) => {
      const w = warrantyInfo(ch);
      if (w.status === 'Expired') return 'Expired';
      if (w.status === 'Expiring Soon' && acc !== 'Expired') return 'Expiring Soon';
      return acc;
    }, 'Active');
    c.warrantyStatus = custChargers.length ? worst : 'N/A';

    const resolvedDates = custTickets
      .filter((t) => t.status === 'Resolved' || t.status === 'Closed')
      .map((t) => new Date(t.createdDate).getTime());
    c.lastServiceDate = resolvedDates.length ? new Date(Math.max(...resolvedDates)).toISOString() : null;
  });

  state.engineers.forEach((e) => {
    const engTickets = state.tickets.filter((t) => t.assignedEngineerId === e.id);
    e.openTicketsCount = engTickets.filter((t) => !['Resolved', 'Closed'].includes(t.status)).length;
    e.totalTickets = engTickets.length;
  });
}

recomputeDerivedFields();

export const db = state;
