import React, { createContext, useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RaiseTicketModal } from '@/components/tickets/RaiseTicketModal';

interface RaiseTicketContextValue {
  openRaiseTicket: (chargerId?: string | null) => void;
}

const RaiseTicketContext = createContext<RaiseTicketContextValue | null>(null);

export function RaiseTicketProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [chargerId, setChargerId] = useState<string | null>(null);
  const navigate = useNavigate();

  function openRaiseTicket(id?: string | null) {
    setChargerId(id ?? null);
    setOpen(true);
  }

  return (
    <RaiseTicketContext.Provider value={{ openRaiseTicket }}>
      {children}
      {open && (
        <RaiseTicketModal
          initialChargerId={chargerId}
          onClose={() => setOpen(false)}
          onCreated={(ticketId) => {
            setOpen(false);
            navigate(`/tickets/${ticketId}`);
          }}
        />
      )}
    </RaiseTicketContext.Provider>
  );
}

export function useRaiseTicket(): RaiseTicketContextValue {
  const ctx = useContext(RaiseTicketContext);
  if (!ctx) throw new Error('useRaiseTicket must be used within a RaiseTicketProvider');
  return ctx;
}
