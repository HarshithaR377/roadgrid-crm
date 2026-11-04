import React from 'react';
import { Icon } from './Icon';

interface ModalProps {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'default' | 'wide' | 'narrow';
}

export function Modal({ title, onClose, children, footer, size = 'default' }: ModalProps) {
  const sizeClass = size === 'wide' ? ' wide' : size === 'narrow' ? ' narrow' : '';
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${sizeClass}`}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

interface ConfirmModalProps {
  title: React.ReactNode;
  onClose: () => void;
  onConfirm: () => void;
  confirmLabel?: string;
  disabled?: boolean;
  /** Red confirm button, for deletes and other destructive actions. */
  danger?: boolean;
  size?: ModalProps['size'];
  children: React.ReactNode;
}

/** Small modal with a standard Cancel / Confirm footer — used by all ticket quick-actions. */
export function ActionModal({ title, onClose, onConfirm, confirmLabel = 'Save', disabled, danger, size = 'narrow', children }: ConfirmModalProps) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      size={size}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className={danger ? 'btn btn-danger' : 'btn btn-primary'} disabled={disabled} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
