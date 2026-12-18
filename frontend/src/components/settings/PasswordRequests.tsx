import React, { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/common/Badge';
import { ROLE_LABELS } from '@/components/forms/UserFormModal';
import { useToast } from '@/context/ToastContext';
import {
  approvePasswordRequest,
  getPasswordRequests,
  rejectPasswordRequest,
  type PasswordResetRequest,
} from '@/services/userService';
import { errorMessage } from '@/utils/permissions';
import { fmtDate } from '@/utils/date';

/**
 * Admin-only: new passwords chosen on the Forgot password page. Nothing changes until an admin
 * approves; only approve requests you can confirm came from that person (e.g. they called you).
 * Hidden when there is nothing waiting.
 */
export function PasswordRequests({ onDecided }: { onDecided?: () => void }) {
  const { pushToast } = useToast();
  const [requests, setRequests] = useState<PasswordResetRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRequests(await getPasswordRequests());
    } catch (err) {
      pushToast(errorMessage(err, 'Could not load password requests'), 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(r: PasswordResetRequest, approve: boolean) {
    setBusyId(r.id);
    try {
      pushToast(await (approve ? approvePasswordRequest(r.id) : rejectPasswordRequest(r.id)));
      onDecided?.();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not update the request'), 'error');
    } finally {
      setBusyId(null);
      await load();
    }
  }

  if (requests.length === 0) return null;

  return (
    <>
      <div className="section-head" id="password-requests">
        <h2>Password Reset Requests</h2>
        <Badge tone="amber">{requests.length} waiting</Badge>
      </div>
      <div className="card">
        <div className="cell-sub" style={{ padding: '12px 16px 0' }}>
          These people chose a new password on the Forgot password page. Approve only if you're sure the request came from them, for
          example they told you in person or by phone. Requests expire after 24 hours.
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Requested</th>
                <th style={{ width: 190 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td>{r.email}</td>
                  <td>
                    <Badge tone={r.role === 'ADMIN' ? 'purple' : r.role === 'ENGINEER' ? 'blue' : 'grey'}>{ROLE_LABELS[r.role]}</Badge>
                  </td>
                  <td className="cell-sub">{fmtDate(r.requestedAt)} {new Date(r.requestedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                  <td>
                    <div className="row-actions">
                      <button className="btn btn-primary btn-sm" disabled={busyId === r.id} onClick={() => decide(r, true)}>
                        {busyId === r.id ? 'Working…' : 'Approve'}
                      </button>
                      <button className="btn btn-danger btn-sm" disabled={busyId === r.id} onClick={() => decide(r, false)}>
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
