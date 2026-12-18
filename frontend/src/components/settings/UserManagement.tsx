import React, { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/common/Badge';
import { Icon } from '@/components/common/Icon';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDeleteModal } from '@/components/common/ConfirmDeleteModal';
import { ROLE_LABELS, UserFormModal } from '@/components/forms/UserFormModal';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { deactivateUser, getUsers, updateUser, type UserRecord } from '@/services/userService';
import { errorMessage } from '@/utils/permissions';
import { fmtDate } from '@/utils/date';
import { PasswordRequests } from './PasswordRequests';

/** Admin-only: create, edit, reset password, deactivate and reactivate logins. */
export function UserManagement() {
  const { user: me } = useAuth();
  const { pushToast } = useToast();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<UserRecord | 'new' | null>(null);
  const [deactivating, setDeactivating] = useState<UserRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setUsers(await getUsers());
    } catch (err) {
      pushToast(errorMessage(err, 'Could not load users'), 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function reactivate(u: UserRecord) {
    setBusyId(u.id);
    try {
      await updateUser(u.id, { isActive: true });
      await load();
      pushToast(`${u.email} reactivated`);
    } catch (err) {
      pushToast(errorMessage(err, 'Could not reactivate user'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  const takenEngineerIds = (exceptId?: string) =>
    users.filter((u) => u.engineerId && u.id !== exceptId).map((u) => u.engineerId as string);

  return (
    <>
      <PasswordRequests />

      <div className="section-head">
        <h2>User Management</h2>
        <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>
          <Icon name="plus" size={14} /> Create User
        </button>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Linked Engineer</th>
                <th>Status</th>
                <th>Created</th>
                <th style={{ width: 170 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState>Loading users…</EmptyState>
                  </td>
                </tr>
              )}
              {!loading && users.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState>No users yet.</EmptyState>
                  </td>
                </tr>
              )}
              {users.map((u) => (
                <tr key={u.id} style={u.isActive ? undefined : { opacity: 0.6 }}>
                  <td>
                    {u.name}
                    {u.id === me?.id && <span className="cell-sub"> (you)</span>}
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <Badge tone={u.role === 'ADMIN' ? 'purple' : u.role === 'ENGINEER' ? 'blue' : 'grey'}>{ROLE_LABELS[u.role]}</Badge>
                  </td>
                  <td className="cell-sub">{u.engineerName ? `${u.engineerName} (${u.engineerId})` : '—'}</td>
                  <td>
                    <Badge tone={u.isActive ? 'green' : 'red'} dot>
                      {u.isActive ? 'Active' : 'Deactivated'}
                    </Badge>
                  </td>
                  <td className="cell-sub">{fmtDate(u.createdAt)}</td>
                  <td>
                    <div className="row-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing(u)}>
                        <Icon name="edit" size={13} /> Edit
                      </button>
                      {u.isActive ? (
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={u.id === me?.id}
                          title={u.id === me?.id ? 'You cannot deactivate your own account' : undefined}
                          onClick={() => setDeactivating(u)}
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button className="btn btn-ghost btn-sm" disabled={busyId === u.id} onClick={() => reactivate(u)}>
                          {busyId === u.id ? 'Working…' : 'Reactivate'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <UserFormModal
          user={editing === 'new' ? undefined : editing}
          takenEngineerIds={takenEngineerIds(editing === 'new' ? undefined : editing.id)}
          onClose={() => setEditing(null)}
          onSaved={() => load()}
        />
      )}

      {deactivating && (
        <ConfirmDeleteModal
          title="Deactivate User"
          confirmLabel="Deactivate"
          onClose={() => setDeactivating(null)}
          onConfirm={async () => {
            await deactivateUser(deactivating.id);
            await load();
            pushToast(`${deactivating.email} deactivated`);
            setDeactivating(null);
          }}
        >
          <div className="cell-sub">
            <b>{deactivating.name}</b> ({deactivating.email}) will be signed out and can no longer log in. Their name stays on past tickets
            and uploads. You can reactivate them at any time.
          </div>
        </ConfirmDeleteModal>
      )}
    </>
  );
}
