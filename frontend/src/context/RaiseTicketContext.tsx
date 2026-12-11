import React, { createContext, useContext } from 'react';
import { useNavigate } from 'react-router-dom';

interface RaiseTicketContextValue {
  /** Opens the Raise Complaint page (Charger › Customer › Complaint), with a charger pre-selected if given. */
  openRaiseTicket: (chargerId?: string | null) => void;
}

const RaiseTicketContext = createContext<RaiseTicketContextValue | null>(null);

export function RaiseTicketProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();

  function openRaiseTicket(id?: string | null) {
    navigate(id ? `/raise-complaint?charger=${encodeURIComponent(id)}` : '/raise-complaint');
  }

  return <RaiseTicketContext.Provider value={{ openRaiseTicket }}>{children}</RaiseTicketContext.Provider>;
}

export function useRaiseTicket(): RaiseTicketContextValue {
  const ctx = useContext(RaiseTicketContext);
  if (!ctx) throw new Error('useRaiseTicket must be used within a RaiseTicketProvider');
  return ctx;
}
