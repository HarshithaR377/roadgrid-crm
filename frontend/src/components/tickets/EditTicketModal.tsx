import React, { useState } from 'react';
import { ActionModal } from '@/components/common/Modal';
import { FormField } from '@/components/forms/FormField';
import { useToast } from '@/context/ToastContext';
import { updateTicket } from '@/services/ticketService';
import type { Ticket } from '@/types/ticket';
import { COMPLAINT_CATEGORIES, TICKET_SOURCES, type ComplaintCategory, type TicketSource } from '@/types/common';
import { errorMessage } from '@/utils/permissions';

interface EditTicketModalProps {
  ticket: Ticket;
  onClose: () => void;
  onSaved: (ticket: Ticket) => void | Promise<void>;
}

/** Edits what the complaint is about. Status, priority and assignment keep their own quick actions. */
export function EditTicketModal({ ticket, onClose, onSaved }: EditTicketModalProps) {
  const { pushToast } = useToast();
  const [description, setDescription] = useState(ticket.description);
  const [category, setCategory] = useState<ComplaintCategory>(ticket.category);
  const [subCategory, setSubCategory] = useState(ticket.subCategory);
  const [source, setSource] = useState<TicketSource>(ticket.source);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!description.trim()) {
      setError('Description is required');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateTicket(ticket.id, {
        description: description.trim(),
        category,
        subCategory: subCategory.trim() || 'General',
        source,
      });
      await onSaved(updated);
    } catch (err) {
      pushToast(errorMessage(err, 'Could not update ticket'), 'error');
      setSaving(false);
    }
  }

  return (
    <ActionModal
      title={`Edit Ticket · ${ticket.id}`}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving}
      confirmLabel={saving ? 'Saving…' : 'Save Changes'}
      size="default"
    >
      <div className="form-grid">
        <FormField label="Category" required>
          <select className="select-input" value={category} onChange={(e) => setCategory(e.target.value as ComplaintCategory)}>
            {COMPLAINT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Sub-category">
          <input className="text-input" value={subCategory} onChange={(e) => setSubCategory(e.target.value)} maxLength={120} />
        </FormField>
        <FormField label="Source" required>
          <select className="select-input" value={source} onChange={(e) => setSource(e.target.value as TicketSource)}>
            {TICKET_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <div style={{ marginTop: 14 }}>
        <FormField label="Description" required error={error}>
          <textarea
            className="text-input"
            rows={4}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setError(undefined);
            }}
            maxLength={5000}
          />
        </FormField>
      </div>
      {category !== ticket.category && (
        <div className="cell-sub" style={{ marginTop: 10 }}>
          Changing the category keeps the existing troubleshooting checklist.
        </div>
      )}
    </ActionModal>
  );
}
