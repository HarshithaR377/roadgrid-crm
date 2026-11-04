import React, { useState } from 'react';
import { ActionModal } from '@/components/common/Modal';
import { useToast } from '@/context/ToastContext';
import { useCrmData } from '@/context/CrmDataContext';
import { createUser, updateUser, type UpdateUserInput, type UserRecord } from '@/services/userService';
import type { UserRole } from '@/services/authService';
import { errorMessage } from '@/utils/permissions';
import { FormField } from './FormField';
import { EMAIL_RE, hasErrors, passwordProblem, required, type FieldErrors } from './formUtils';

type Field = 'name' | 'email' | 'role' | 'engineerId' | 'password';

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  SUPPORT_AGENT: 'Support Agent',
  MANAGER: 'Manager',
  ENGINEER: 'Engineer',
};

interface UserFormModalProps {
  /** Omit to create a new login. */
  user?: UserRecord;
  /** Engineer ids that already have a login (excluding this user), so they aren't offered twice. */
  takenEngineerIds: string[];
  onClose: () => void;
  onSaved: (user: UserRecord) => void;
}

export function UserFormModal({ user, takenEngineerIds, onClose, onSaved }: UserFormModalProps) {
  const { engineers } = useCrmData();
  const { pushToast } = useToast();
  const [form, setForm] = useState<Record<Field, string>>({
    name: user?.name ?? '',
    email: user?.email ?? '',
    role: user?.role ?? 'SUPPORT_AGENT',
    engineerId: user?.engineerId ?? '',
    password: '',
  });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [saving, setSaving] = useState(false);

  const set = (key: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const isEngineer = form.role === 'ENGINEER';
  const engineerOptions = engineers.filter((e) => !takenEngineerIds.includes(e.id));

  function validate(): boolean {
    const next: FieldErrors<Field> = {
      name: required(form.name, 'Name'),
      email: required(form.email, 'Email') ?? (EMAIL_RE.test(form.email.trim()) ? undefined : 'Enter a valid email'),
      engineerId: isEngineer && !form.engineerId ? 'Pick the engineer this login belongs to' : undefined,
      // Required for a new user; optional on edit (blank = keep the current password).
      password: !user || form.password ? passwordProblem(form.password) : undefined,
    };
    setErrors(next);
    return !hasErrors(next);
  }

  async function save() {
    if (!validate()) return;
    setSaving(true);
    try {
      const role = form.role as UserRole;
      const engineerId = isEngineer ? form.engineerId : null;
      let saved: UserRecord;
      if (user) {
        const patch: UpdateUserInput = { name: form.name.trim(), email: form.email.trim(), role, engineerId };
        if (form.password) patch.password = form.password;
        saved = await updateUser(user.id, patch);
      } else {
        saved = await createUser({ name: form.name.trim(), email: form.email.trim(), password: form.password, role, engineerId });
      }
      pushToast(user ? `User ${saved.email} updated` : `User ${saved.email} created`);
      onSaved(saved);
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not save user'), 'error');
      setSaving(false);
    }
  }

  return (
    <ActionModal
      title={user ? `Edit User · ${user.email}` : 'Create User'}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving}
      confirmLabel={saving ? 'Saving…' : user ? 'Save Changes' : 'Create User'}
      size="default"
    >
      <div className="form-grid">
        <FormField label="Full Name" required error={errors.name}>
          <input className="text-input" value={form.name} onChange={set('name')} maxLength={120} autoFocus />
        </FormField>
        <FormField label="Email (login)" required error={errors.email}>
          <input className="text-input" type="email" value={form.email} onChange={set('email')} autoComplete="off" />
        </FormField>
        <FormField label="Role" required>
          <select className="select-input" value={form.role} onChange={set('role')}>
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </FormField>
        {isEngineer && (
          <FormField label="Linked Engineer" required error={errors.engineerId} hint="Engineers only see tickets assigned to this record">
            <select className="select-input" value={form.engineerId} onChange={set('engineerId')}>
              <option value="">Select an engineer…</option>
              {engineerOptions.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.id})
                </option>
              ))}
            </select>
          </FormField>
        )}
        <FormField
          label={user ? 'New Password' : 'Password'}
          required={!user}
          error={errors.password}
          hint={user ? 'Leave blank to keep the current password' : 'At least 8 characters, with a letter and a digit'}
        >
          <input className="text-input" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
        </FormField>
      </div>
    </ActionModal>
  );
}
