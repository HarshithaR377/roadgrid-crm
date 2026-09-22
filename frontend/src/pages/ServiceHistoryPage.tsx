import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ServiceHistoryRecord } from '@/types/serviceHistory';
import { getServiceHistory } from '@/services/serviceHistoryService';
import { useCrmData } from '@/context/CrmDataContext';
import { EmptyState } from '@/components/common/EmptyState';
import { fmtDate } from '@/utils/date';

export function ServiceHistoryPage() {
  const { tickets, getCustomerById, getEngineerById } = useCrmData();
  const navigate = useNavigate();
  const [rows, setRows] = useState<ServiceHistoryRecord[]>([]);

  useEffect(() => {
    getServiceHistory().then(setRows);
  }, [tickets]);

  return (
    <div className="card">
      <table className="data-table">
        <thead>
          <tr>
            <th>Ticket</th>
            <th>Customer</th>
            <th>Charger</th>
            <th>Category</th>
            <th>Engineer</th>
            <th>Diagnosis</th>
            <th>Action Taken</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={8}>
                <EmptyState>No completed service records yet.</EmptyState>
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.ticketId} onClick={() => navigate(`/tickets/${r.ticketId}`)}>
              <td className="cell-link">{r.ticketId}</td>
              <td>{getCustomerById(r.customerId)?.name}</td>
              <td>{r.chargerId}</td>
              <td>{r.category}</td>
              <td>{r.engineerId ? getEngineerById(r.engineerId)?.name : '—'}</td>
              <td className="cell-sub">{r.diagnosis}</td>
              <td className="cell-sub">{r.actionTaken}</td>
              <td className="cell-sub">{fmtDate(r.date)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
