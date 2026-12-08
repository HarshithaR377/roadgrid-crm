import React, { useRef, useState } from 'react';
import type { Charger } from '@/types/charger';
import type { Customer } from '@/types/customer';
import type { Attachment, AttachmentType, ComplaintCategory, Priority, TicketSource } from '@/types/common';
import { COMPLAINT_CATEGORIES, PRIORITIES, TICKET_SOURCES } from '@/types/common';
import { Modal } from '@/components/common/Modal';
import { Badge } from '@/components/common/Badge';
import { Avatar } from '@/components/common/Avatar';
import { Icon } from '@/components/common/Icon';
import { useCrmData } from '@/context/CrmDataContext';
import { useToast } from '@/context/ToastContext';
import { createTicket, uploadAttachment } from '@/services/ticketService';
import { warrantyInfo } from '@/utils/warranty';
import { priorityTone, statusTone } from '@/utils/ticketHelpers';
import { SLA_HOURS } from '@/data/constants';
import type { Ticket } from '@/types/ticket';
import { UPLOAD_ACCEPT, validateUploadFile } from '@/utils/attachments';
import { errorMessage } from '@/utils/permissions';

type Step = 'search' | 'form' | 'confirm';

interface PendingAttachment extends Attachment {
  file: File;
}

interface RaiseTicketModalProps {
  initialChargerId?: string | null;
  onClose: () => void;
  onCreated: (ticketId: string) => void;
}

export function RaiseTicketModal({ initialChargerId, onClose, onCreated }: RaiseTicketModalProps) {
  const { customers, chargers, refreshAll } = useCrmData();
  const { pushToast } = useToast();

  const initialCharger = initialChargerId ? chargers.find((c) => c.id === initialChargerId) ?? null : null;
  const initialCustomer = initialCharger ? customers.find((c) => c.id === initialCharger.customerId) ?? null : null;

  const [step, setStep] = useState<Step>(initialCustomer ? 'form' : 'search');
  const [query, setQuery] = useState('');
  const [customer, setCustomer] = useState<Customer | null>(initialCustomer);
  const [chargerId, setChargerId] = useState(initialCharger ? initialCharger.id : '');
  const [category, setCategory] = useState<ComplaintCategory | ''>('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('Medium');
  const [source, setSource] = useState<TicketSource>('Phone Call');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const [attachmentKind, setAttachmentKind] = useState<AttachmentType>('photo');
  const [createdTicket, setCreatedTicket] = useState<Ticket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ charger?: string; category?: string; description?: string }>({});

  const matches: Customer[] =
    query.length > 0
      ? customers
          .filter(
            (c) =>
              c.name.toLowerCase().includes(query.toLowerCase()) ||
              c.company.toLowerCase().includes(query.toLowerCase()) ||
              c.phone.includes(query),
          )
          .slice(0, 6)
      : [];

  const chargerOptions: Charger[] = customer ? chargers.filter((c) => c.customerId === customer.id) : [];
  const selectedCharger = chargerId ? chargers.find((c) => c.id === chargerId) ?? null : null;
  const warranty = selectedCharger ? warrantyInfo(selectedCharger) : null;

  function selectCustomer(c: Customer) {
    setCustomer(c);
    setStep('form');
    const chs = chargers.filter((ch) => ch.customerId === c.id);
    if (chs.length === 1) setChargerId(chs[0].id);
  }

  function validate(): boolean {
    const e: typeof errors = {};
    if (!chargerId) e.charger = 'Select the charger';
    if (!category) e.category = 'Select complaint category';
    if (!description.trim()) e.description = 'Enter complaint description';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleAddAttachment(kind: AttachmentType) {
    setAttachmentKind(kind);
    window.setTimeout(() => attachmentInputRef.current?.click(), 0);
  }

  function handleAttachmentSelected(file: File | undefined) {
    if (!file) return;
    // Same type/size rules as the backend, so a bad file is caught before the ticket is created.
    const problem = validateUploadFile(file);
    if (problem) {
      pushToast(problem, 'error');
      return;
    }
    setAttachments((items) => [...items, { name: file.name, type: attachmentKind, file }]);
  }

  async function handleSubmit() {
    if (!validate() || !customer || !category) return;
    setSubmitting(true);

    let ticket: Ticket;
    try {
      ticket = await createTicket({
        customerId: customer.id,
        chargerId: chargerId || null,
        category,
        description,
        priority,
        source,
      });
    } catch (err) {
      pushToast(errorMessage(err, 'Could not create ticket. Please try again.'), 'error');
      setSubmitting(false);
      return;
    }

    // The ticket exists from here on, so always move to the confirmation step — retrying the
    // form would otherwise create a duplicate ticket. Failed files can be re-uploaded on the ticket.
    const failed: string[] = [];
    for (const attachment of attachments) {
      try {
        ticket = await uploadAttachment(ticket.id, attachment.file);
      } catch (err) {
        failed.push(`${attachment.name} (${errorMessage(err, 'upload failed')})`);
      }
    }
    if (failed.length) {
      pushToast(`Ticket ${ticket.id} created, but ${failed.length} attachment(s) failed: ${failed.join(', ')}. Upload them from the ticket page.`, 'error');
    }

    await refreshAll().catch(() => undefined);
    setCreatedTicket(ticket);
    setStep('confirm');
    setSubmitting(false);
  }

  return (
    <Modal
      title={step === 'confirm' ? 'Complaint Registered' : 'Raise New Complaint'}
      onClose={onClose}
      size="wide"
      footer={
        <>
          {step === 'form' && (
            <>
              <button className="btn btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={submitting} onClick={handleSubmit}>
                {submitting ? 'Creating…' : 'Create Ticket'}
              </button>
            </>
          )}
          {step === 'search' && (
            <button className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
          )}
          {step === 'confirm' && (
            <>
              <button className="btn btn-primary" onClick={() => createdTicket && onCreated(createdTicket.id)}>
                View Ticket
              </button>
            </>
          )}
        </>
      }
    >
      {step === 'search' && (
        <div>
          <div className="field">
            <label>Search customer by name, company or phone number</label>
            <div className="search-box" style={{ width: '100%' }}>
              <Icon name="search" size={15} />
              <input
                autoFocus
                placeholder="e.g. Balaji Distributors, or +91 90080…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            {matches.map((c) => (
              <div
                key={c.id}
                className="action-btn"
                style={{ marginBottom: 8, flexDirection: 'row', alignItems: 'center' }}
                onClick={() => selectCustomer(c)}
              >
                <Avatar name={c.name} />
                <div>
                  <div className="lbl">{c.name}</div>
                  <div className="cell-sub">
                    {c.company} · {c.phone} · {c.location}
                  </div>
                </div>
              </div>
            ))}
            {query && matches.length === 0 && <div className="empty-state">No matching customer found. Try a different name or number.</div>}
            {!query && <div className="empty-state">Start typing to search the customer database.</div>}
          </div>
        </div>
      )}

      {step === 'form' && customer && (
        <div>
          <div className="panel-title">Customer Information</div>
          <div className="card card-pad" style={{ marginBottom: 18, background: 'var(--bg)' }}>
            <div className="kv-grid">
              <div className="kv">
                <div className="k">Customer</div>
                <div className="v">{customer.name}</div>
              </div>
              <div className="kv">
                <div className="k">Customer ID</div>
                <div className="v">{customer.id}</div>
              </div>
              <div className="kv">
                <div className="k">Phone</div>
                <div className="v">{customer.phone}</div>
              </div>
              <div className="kv">
                <div className="k">Company</div>
                <div className="v">{customer.company}</div>
              </div>
            </div>
            <button
              className="btn btn-ghost btn-sm"
              style={{ marginTop: 10 }}
              onClick={() => {
                setStep('search');
                setCustomer(null);
                setChargerId('');
              }}
            >
              Change Customer
            </button>
          </div>

          <div className="panel-title">Charger Information</div>
          <div className="form-grid" style={{ marginBottom: 18 }}>
            <div className="field">
              <label>
                Registered Charger <span className="req">*</span>
              </label>
              <select className="select-input" value={chargerId} onChange={(e) => setChargerId(e.target.value)}>
                <option value="">Select charger…</option>
                {chargerOptions.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.id} — {ch.model}
                  </option>
                ))}
              </select>
              {errors.charger && <span style={{ color: 'var(--red)', fontSize: 11.5 }}>{errors.charger}</span>}
            </div>
            {selectedCharger && warranty && (
              <>
                <div className="field">
                  <label>Charger Type</label>
                  <div className="text-input" style={{ background: 'var(--bg)' }}>
                    {selectedCharger.type} · {selectedCharger.power}
                  </div>
                </div>
                <div className="field">
                  <label>Installation Location</label>
                  <div className="text-input" style={{ background: 'var(--bg)' }}>
                    {selectedCharger.address || selectedCharger.location}
                  </div>
                </div>
                <div className="field">
                  <label>Installation Date</label>
                  <div className="text-input" style={{ background: 'var(--bg)' }}>
                    {new Date(selectedCharger.installDate).toLocaleDateString()}
                  </div>
                </div>
                <div className="field">
                  <label>Warranty Status</label>
                  <div style={{ paddingTop: 6 }}>
                    <Badge tone={warranty.status === 'Active' ? 'green' : warranty.status === 'Expiring Soon' ? 'amber' : 'red'}>
                      {warranty.status}
                    </Badge>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="panel-title">Complaint Information</div>
          <div className="form-grid">
            <div className="field">
              <label>
                Complaint Category <span className="req">*</span>
              </label>
              <select className="select-input" value={category} onChange={(e) => setCategory(e.target.value as ComplaintCategory)}>
                <option value="">Select category…</option>
                {COMPLAINT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {errors.category && <span style={{ color: 'var(--red)', fontSize: 11.5 }}>{errors.category}</span>}
            </div>
            <div className="field">
              <label>Priority</label>
              <select className="select-input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Source</label>
              <select className="select-input" value={source} onChange={(e) => setSource(e.target.value as TicketSource)}>
                {TICKET_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field" style={{ marginTop: 14 }}>
            <label>
              Complaint Description <span className="req">*</span>
            </label>
            <textarea
              className="text-input"
              rows={3}
              placeholder="Describe the issue in detail…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {errors.description && <span style={{ color: 'var(--red)', fontSize: 11.5 }}>{errors.description}</span>}
          </div>

          <div className="field" style={{ marginTop: 14 }}>
            <label>Attachments</label>
            <input
              ref={attachmentInputRef}
              type="file"
              accept={UPLOAD_ACCEPT}
              style={{ display: 'none' }}
              onChange={(event) => {
                handleAttachmentSelected(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <div className="chip-row">
              <div className="chip" onClick={() => handleAddAttachment('photo')}>
                <Icon name="image" size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
                Add Photo
              </div>
              <div className="chip" onClick={() => handleAddAttachment('doc')}>
                <Icon name="file" size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
                Add Document
              </div>
            </div>
            {attachments.length > 0 && (
              <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {attachments.map((a, i) => (
                  <span key={i} className="badge badge-grey">
                    <Icon name={a.type === 'photo' ? 'image' : a.type === 'video' ? 'video' : 'file'} size={12} />
                    {a.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {step === 'confirm' && createdTicket && customer && (
        <div>
          <div className="confirm-hero">
            <div className="ic-wrap">
              <Icon name="checkCircle" size={28} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Complaint registered successfully</div>
            <div className="cell-sub">A new ticket has been created and logged into the system.</div>
            <div className="cell-sub" style={{ marginTop: 4 }}>
              {customer.email
                ? `A confirmation email is being sent to ${customer.email} automatically.`
                : 'This customer has no email on file, so no confirmation email can be sent.'}
            </div>
          </div>
          <div className="card card-pad" style={{ marginTop: 16, background: 'var(--bg)' }}>
            <div className="kv-grid">
              <div className="kv">
                <div className="k">Ticket ID</div>
                <div className="v">{createdTicket.id}</div>
              </div>
              <div className="kv">
                <div className="k">Customer</div>
                <div className="v">{customer.name}</div>
              </div>
              <div className="kv">
                <div className="k">Charger</div>
                <div className="v">{createdTicket.chargerId}</div>
              </div>
              <div className="kv">
                <div className="k">Complaint</div>
                <div className="v">{createdTicket.category}</div>
              </div>
              <div className="kv">
                <div className="k">Priority</div>
                <div className="v">
                  <Badge tone={priorityTone(createdTicket.priority)}>{createdTicket.priority}</Badge>
                </div>
              </div>
              <div className="kv">
                <div className="k">Current Status</div>
                <div className="v">
                  <Badge tone={statusTone(createdTicket.status)}>{createdTicket.status}</Badge>
                </div>
              </div>
              <div className="kv">
                <div className="k">Expected Response Time</div>
                <div className="v">{SLA_HOURS[createdTicket.priority]} hour(s)</div>
              </div>
              <div className="kv">
                <div className="k">Assigned Engineer</div>
                <div className="v">Not yet assigned</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
