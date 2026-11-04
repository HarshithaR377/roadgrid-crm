import React, { useState } from 'react';
import { ActionModal } from './Modal';
import { useToast } from '@/context/ToastContext';
import { errorMessage } from '@/utils/permissions';

interface ConfirmDeleteModalProps {
  title: React.ReactNode;
  children: React.ReactNode;
  confirmLabel?: string;
  /** Disables the confirm button, e.g. when the record is known to still be referenced. */
  disabled?: boolean;
  /** Runs the delete. On failure the error is shown as a toast and the dialog stays open. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

/** Confirmation step required before every delete / deactivate action. */
export function ConfirmDeleteModal({ title, children, confirmLabel = 'Delete', disabled, onConfirm, onClose }: ConfirmDeleteModalProps) {
  const { pushToast } = useToast();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      await onConfirm();
    } catch (err) {
      pushToast(errorMessage(err, 'Delete failed'), 'error');
      setBusy(false);
    }
  }

  return (
    <ActionModal
      title={title}
      danger
      disabled={busy || disabled}
      confirmLabel={busy ? 'Working…' : confirmLabel}
      onClose={() => !busy && onClose()}
      onConfirm={run}
    >
      {children}
    </ActionModal>
  );
}
