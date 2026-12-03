import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Customer } from '@/types/customer';
import type { Charger } from '@/types/charger';
import type { Engineer } from '@/types/engineer';
import type { Ticket } from '@/types/ticket';
import { getCustomers } from '@/services/customerService';
import { getChargers } from '@/services/chargerService';
import { getEngineers } from '@/services/engineerService';
import { getTickets } from '@/services/ticketService';

interface CrmDataContextValue {
  customers: Customer[];
  chargers: Charger[];
  engineers: Engineer[];
  tickets: Ticket[];
  loading: boolean;
  error: string | null;
  /** Re-fetches everything from the service layer. Call after any mutation so all screens stay in sync. */
  refreshAll: () => Promise<void>;
  /** Goes up by one after every refreshAll, so paginated list screens know to re-fetch their page. */
  dataVersion: number;
  getCustomerById: (id: string) => Customer | undefined;
  getChargerById: (id: string) => Charger | undefined;
  getEngineerById: (id: string) => Engineer | undefined;
  getTicketById: (id: string) => Ticket | undefined;
}

const CrmDataContext = createContext<CrmDataContextValue | null>(null);

export function CrmDataProvider({ children }: { children: React.ReactNode }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [chargers, setChargers] = useState<Charger[]>([]);
  const [engineers, setEngineers] = useState<Engineer[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const refreshAll = useCallback(async () => {
    try {
      setError(null);
      const [c, ch, e, t] = await Promise.all([getCustomers(), getChargers(), getEngineers(), getTickets()]);
      setCustomers(c);
      setChargers(ch);
      setEngineers(e);
      setTickets(t);
      setDataVersion((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load CRM data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const getCustomerById = useCallback((id: string) => customers.find((c) => c.id === id), [customers]);
  const getChargerById = useCallback((id: string) => chargers.find((c) => c.id === id), [chargers]);
  const getEngineerById = useCallback((id: string) => engineers.find((e) => e.id === id), [engineers]);
  const getTicketById = useCallback((id: string) => tickets.find((t) => t.id === id), [tickets]);

  const value = useMemo<CrmDataContextValue>(
    () => ({
      customers,
      chargers,
      engineers,
      tickets,
      loading,
      error,
      refreshAll,
      dataVersion,
      getCustomerById,
      getChargerById,
      getEngineerById,
      getTicketById,
    }),
    [customers, chargers, engineers, tickets, loading, error, refreshAll, dataVersion, getCustomerById, getChargerById, getEngineerById, getTicketById],
  );

  return <CrmDataContext.Provider value={value}>{children}</CrmDataContext.Provider>;
}

export function useCrmData(): CrmDataContextValue {
  const ctx = useContext(CrmDataContext);
  if (!ctx) throw new Error('useCrmData must be used within a CrmDataProvider');
  return ctx;
}
