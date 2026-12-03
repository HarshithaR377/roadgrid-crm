import React, { useState } from 'react';
import { FormField } from '@/components/forms/FormField';
import { passwordProblem } from '@/components/forms/formUtils';
import { changePassword } from '@/services/authService';
import { useToast } from '@/context/ToastContext';
import { errorMessage } from '@/utils/permissions';

/** Settings → "Change Password" for the signed-in user (every role). */
export function ChangePasswordCard() {
  const { pushToast } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = {
      current: current ? undefined : 'Required',
      next: passwordProblem(next) ?? (next && next === current ? 'Must be different from the current password' : undefined),
      confirm: confirm === next ? undefined : 'Does not match the new password',
    };
    setErrors(found);
    if (found.current || found.next || found.confirm) return;
    setSaving(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      pushToast('Password changed. Other devices have been signed out.');
    } catch (err) {
      const msg = errorMessage(err, 'Could not change the password');
      if (/current password/i.test(msg)) setErrors({ current: msg });
      else pushToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="section-head">
        <h2>Change Password</h2>
      </div>
      <form className="card card-pad change-password" onSubmit={submit}>
        <FormField label="Current password" required error={errors.current}>
          <input className="text-input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </FormField>
        <FormField label="New password" required error={errors.next} hint="At least 8 characters, with a letter and a digit">
          <input className="text-input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </FormField>
        <FormField label="Confirm new password" required error={errors.confirm}>
          <input className="text-input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </FormField>
        <div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? 'Saving…' : 'Change password'}
          </button>
        </div>
      </form>
    </>
  );
}
