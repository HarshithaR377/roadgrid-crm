import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canExport, errorMessage } from '@/utils/permissions';
import { exportData, type ExportFormat, type ExportResource } from '@/services/exportService';

interface ExportMenuProps {
  resource: ExportResource;
  /** Current filters and sort, passed straight through to the export endpoint. */
  params?: Record<string, string | number | boolean | undefined | null>;
}

/** "Export" button with CSV / Excel choices. Hidden for roles that may not export. */
export function ExportMenu({ resource, params }: ExportMenuProps) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!canExport(user?.role)) return null;

  async function run(format: ExportFormat) {
    setOpen(false);
    setBusy(format);
    try {
      await exportData(resource, format, params);
    } catch (err) {
      pushToast(errorMessage(err, 'Export failed'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="export-menu" ref={ref}>
      <button className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Icon name="download" size={14} /> {busy ? 'Exporting…' : 'Export'}
      </button>
      {open && (
        <div className="export-pop" role="menu">
          <button role="menuitem" onClick={() => run('csv')}>
            CSV (.csv)
          </button>
          <button role="menuitem" onClick={() => run('xlsx')}>
            Excel (.xlsx)
          </button>
        </div>
      )}
    </div>
  );
}
