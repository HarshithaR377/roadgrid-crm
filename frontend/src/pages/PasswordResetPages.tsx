import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { requestPasswordReset, resetPassword } from '@/services/authService';
import { passwordProblem } from '@/components/forms/formUtils';

const PASSWORD_HINT = 'At least 8 characters, with a letter and a digit.';

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
      <div className="card card-pad" style={{ width: '100%', maxWidth: 380 }}>
        <h3 style={{ marginTop: 0 }}>{title}</h3>
        <p style={{ color: 'var(--ink-faint)', fontSize: 13, marginTop: -8 }}>{subtitle}</p>
        {children}
        <div style={{ textAlign: 'center', marginTop: 14, fontSize: 13 }}>
          <Link to="/" className="cell-link">
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

/** #/forgot-password — the user chooses a new password; an admin approves it before it works. */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password) ?? (password !== confirm ? 'The two passwords do not match' : null);
    if (problem) return setError(problem);
    setError(null);
    setSubmitting(true);
    try {
      setDone(await requestPasswordReset(email, password, confirm));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Shell title="Forgot password" subtitle={`Choose a new password. An administrator must approve it before you can use it. ${PASSWORD_HINT}`}>
      {done ? (
        <div className="cell-sub" style={{ fontSize: 13, lineHeight: 1.5 }} role="status">
          {done}
        </div>
      ) : (
        <form onSubmit={submit}>
          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor="fp-email">Email</label>
            <input id="fp-email" type="email" className="text-input" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="fp-new">New password</label>
            <input id="fp-new" type="password" className="text-input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor="fp-confirm">Confirm new password</label>
            <input id="fp-confirm" type="password" className="text-input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          {error && <div style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>{error}</div>}
          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%' }}>
            {submitting ? 'Sending…' : 'Request new password'}
          </button>
        </form>
      )}
    </Shell>
  );
}

/** #/reset-password?token=… — the link from the reset email. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password) ?? (password !== confirm ? 'The two passwords do not match' : null);
    if (problem) return setError(problem);
    setError(null);
    setSubmitting(true);
    try {
      setDone(await resetPassword(token, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <Shell title="Reset password" subtitle="This page needs the link from your reset email.">
        <Link to="/forgot-password" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
          Request a new link
        </Link>
      </Shell>
    );
  }

  return (
    <Shell title="Set a new password" subtitle={PASSWORD_HINT}>
      {done ? (
        <div className="cell-sub" style={{ fontSize: 13 }} role="status">
          {done}
        </div>
      ) : (
        <form onSubmit={submit}>
          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="rp-new">New password</label>
            <input id="rp-new" type="password" className="text-input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </div>
          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor="rp-confirm">Confirm new password</label>
            <input id="rp-confirm" type="password" className="text-input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          {error && (
            <div style={{ color: 'var(--red)', fontSize: 13, marginBottom: 12 }}>
              {error}
              {/expired|invalid/i.test(error) && (
                <>
                  {' '}
                  <Link to="/forgot-password" className="cell-link">
                    Request a new link
                  </Link>
                </>
              )}
            </div>
          )}
          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%' }}>
            {submitting ? 'Saving…' : 'Set new password'}
          </button>
        </form>
      )}
    </Shell>
  );
}
