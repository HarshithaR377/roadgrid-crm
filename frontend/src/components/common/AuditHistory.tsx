import React, { useEffect, useState } from 'react';
import { Badge } from './Badge';
import type { BadgeTone } from '@/types/common';
import { EmptyState } from './EmptyState';
import { getEntityHistory } from '@/services/auditService';
import type { AuditAction, AuditChanges, AuditEntity, AuditLogEntry } from '@/types/audit';
import { errorMessage } from '@/utils/permissions';

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  create: 'Created',
  update: 'Updated',
  delete: 'Deleted',
  deactivate: 'Deactivated',
  assign: 'Assigned',
  status_change: 'Status changed',
  priority_change: 'Priority changed',
  escalate: 'Escalated',
  resolve: 'Resolved',
  close: 'Closed',
  replace: 'Replaced',
};

export function auditActionTone(action: AuditAction): BadgeTone {
  if (action === 'create') return 'green';
  if (action === 'delete' || action === 'deactivate') return 'red';
  if (action === 'escalate' || action === 'replace') return 'amber';
  return 'blue';
}

/** "install_date" → "Install date" */
function fieldLabel(column: string): string {
  const s = column.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** The changed fields of one audit entry as "Field: old → new" lines. */
export function AuditChangeList({ changes, action }: { changes: AuditChanges; action: AuditAction }) {
  const entries = Object.entries(changes);
  if (entries.length === 0) return <span className="cell-sub">No field changes recorded</span>;
  return (
    <div className="audit-changes">
      {entries.map(([field, { from, to }]) => (
        <div key={field}>
          <span className="audit-field">{fieldLabel(field)}:</span>{' '}
          {action === 'create' ? (
            <span>{show(to)}</span>
          ) : action === 'delete' ? (
            <span className="audit-from">{show(from)}</span>
          ) : (
            <>
              <span className="audit-from">{show(from)}</span> → <span>{show(to)}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Change history of one record (History tab on the customer and charger detail views). */
export function AuditHistory({ entityType, entityId }: { entityType: AuditEntity; entityId: string }) {
  const [entries, setEntries] = useState<AuditLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setEntries(null);
    getEntityHistory(entityType, entityId)
      .then((rows) => live && setEntries(rows))
      .catch((err) => live && setError(errorMessage(err, 'Could not load history')));
    return () => {
      live = false;
    };
  }, [entityType, entityId]);

  if (error) return <div className="cell-sub" style={{ color: 'var(--red)' }}>{error}</div>;
  if (!entries) return <EmptyState>Loading…</EmptyState>;
  if (entries.length === 0) return <EmptyState>No changes recorded yet.</EmptyState>;
  return (
    <div className="audit-list">
      {entries.map((e) => (
        <div key={e.id} className="audit-item">
          <div className="audit-head">
            <Badge tone={auditActionTone(e.action)}>{AUDIT_ACTION_LABELS[e.action] ?? e.action}</Badge>
            <span>
              by <b>{e.actorName}</b>
              {e.actorRole && <span className="cell-sub"> ({e.actorRole.replace('_', ' ').toLowerCase()})</span>}
            </span>
            <span className="cell-sub" style={{ marginLeft: 'auto' }}>
              {fmtDateTime(e.createdAt)}
            </span>
          </div>
          <AuditChangeList changes={e.changes} action={e.action} />
        </div>
      ))}
    </div>
  );
}

export { fmtDateTime as fmtAuditTime };
