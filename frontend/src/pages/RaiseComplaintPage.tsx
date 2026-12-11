import React, { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Charger } from '@/types/charger';
import type { Customer } from '@/types/customer';
import type { Ticket } from '@/types/ticket';
import type { AttachmentType, ChargerType, ComplaintCategory, Priority, TicketSource } from '@/types/common';
import { COMPLAINT_CATEGORIES, IndianLocations, PRIORITIES, TICKET_SOURCES } from '@/types/common';
import { CHARGER_MODELS, SLA_HOURS } from '@/data/constants';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { Avatar } from '@/components/common/Avatar';
import { FormField } from '@/components/forms/FormField';
import { EMAIL_RE, PHONE_RE, hasErrors, required, type FieldErrors } from '@/components/forms/formUtils';
import { useCrmData } from '@/context/CrmDataContext';
import { useToast } from '@/context/ToastContext';
import { createCharger } from '@/services/chargerService';
import { createCustomer } from '@/services/customerService';
import { createTicket, uploadAttachment } from '@/services/ticketService';
import { warrantyInfo } from '@/utils/warranty';
import { priorityTone, statusTone } from '@/utils/ticketHelpers';
import { UPLOAD_ACCEPT, validateUploadFile } from '@/utils/attachments';
import { errorMessage } from '@/utils/permissions';

/**
 * Raise Complaint — a three-step breadcrumb flow:
 *
 *   1 Charger  ›  2 Customer  ›  3 Complaint
 *
 * Step 1: pick an existing charger, or enter a new one.
 * Step 2: an existing charger already has its owner, so the customer is shown, not picked.
 *         For a new charger, pick an existing customer or enter a new one.
 * Step 3: the complaint (always new). Submit saves, in order: the new customer, the new charger, the ticket.
 * Nothing is saved before Submit, so Cancel leaves no half-made records behind.
 */

type Mode = 'existing' | 'new';
type ChargerField = 'id' | 'model' | 'type' | 'power' | 'firmware' | 'installDate' | 'warrantyStart' | 'warrantyEnd' | 'location' | 'address';
type CustomerField = 'name' | 'company' | 'phone' | 'email' | 'location';
type ComplaintField = 'category' | 'description';

const STEPS = ['Charger', 'Customer', 'Complaint'] as const;
const SERIAL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,59}$/;

interface PendingFile {
  name: string;
  type: AttachmentType;
  file: File;
}

function addYears(date: string, years: number): string {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString().slice(0, 10);
}

function includes(q: string, ...values: (string | null | undefined)[]) {
  const needle = q.trim().toLowerCase();
  return !needle || values.some((v) => v?.toLowerCase().includes(needle));
}

export function RaiseComplaintPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { customers, chargers, refreshAll, getCustomerById } = useCrmData();
  const { pushToast } = useToast();
  const today = new Date().toISOString().slice(0, 10);

  // A charger passed in the link (e.g. "Raise complaint" on a charger) starts on step 2.
  const presetCharger = chargers.find((c) => c.id === params.get('charger')) ?? null;

  const [step, setStep] = useState(presetCharger ? 1 : 0);

  // ---- Step 1: charger ----
  const [chargerMode, setChargerMode] = useState<Mode>('existing');
  const [chargerQuery, setChargerQuery] = useState('');
  const [chargerId, setChargerId] = useState(presetCharger?.id ?? '');
  const [newCharger, setNewCharger] = useState<Record<ChargerField, string>>({
    id: '',
    model: '',
    type: 'AC',
    power: '',
    firmware: '',
    installDate: today,
    warrantyStart: today,
    warrantyEnd: addYears(today, 2),
    location: IndianLocations[0],
    address: '',
  });
  const [chargerErrors, setChargerErrors] = useState<FieldErrors<ChargerField | 'pick'>>({});

  // ---- Step 2: customer ----
  const [customerMode, setCustomerMode] = useState<Mode>('existing');
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [newCustomer, setNewCustomer] = useState<Record<CustomerField, string>>({
    name: '',
    company: '',
    phone: '',
    email: '',
    location: IndianLocations[0],
  });
  const [customerErrors, setCustomerErrors] = useState<FieldErrors<CustomerField | 'pick'>>({});

  // ---- Step 3: complaint ----
  const [category, setCategory] = useState<ComplaintCategory | ''>('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('Medium');
  const [source, setSource] = useState<TicketSource>('Phone Call');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileKind, setFileKind] = useState<AttachmentType>('photo');
  const [complaintErrors, setComplaintErrors] = useState<FieldErrors<ComplaintField>>({});

  // ---- Submit ----
  const [submitting, setSubmitting] = useState(false);
  // Records already created by an earlier Submit that failed later on, so a retry does not duplicate them.
  const [savedCustomerId, setSavedCustomerId] = useState<string | null>(null);
  const [savedChargerId, setSavedChargerId] = useState<string | null>(null);
  const [created, setCreated] = useState<{ ticket: Ticket; customer: Customer | null } | null>(null);

  const existingCharger: Charger | null = chargerMode === 'existing' ? chargers.find((c) => c.id === chargerId) ?? null : null;
  // An existing charger already belongs to a customer: that is the complaint's customer.
  const ownerCustomer = existingCharger ? getCustomerById(existingCharger.customerId) ?? null : null;
  const pickedCustomer = customerMode === 'existing' ? customers.find((c) => c.id === customerId) ?? null : null;

  const chargerMatches = useMemo(
    () =>
      chargers
        .filter((c) => c.status !== 'Replaced')
        .filter((c) => includes(chargerQuery, c.id, c.model, c.location, c.address, getCustomerById(c.customerId)?.name))
        .slice(0, 50),
    [chargers, chargerQuery, getCustomerById],
  );
  const customerMatches = useMemo(
    () => customers.filter((c) => includes(customerQuery, c.name, c.company, c.phone, c.email, c.id)).slice(0, 50),
    [customers, customerQuery],
  );

  const setCh = (key: ChargerField) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setNewCharger((f) => ({ ...f, [key]: e.target.value }));
  const setCu = (key: CustomerField) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setNewCustomer((f) => ({ ...f, [key]: e.target.value }));

  function onModelChange(value: string) {
    // Picking a standard model fills in its type and power rating.
    const known = CHARGER_MODELS.find((m) => m.label === value);
    setNewCharger((f) => ({ ...f, model: value, ...(known ? { type: known.type, power: known.power } : {}) }));
  }

  // ---------- validation per step ----------
  function validateCharger(): boolean {
    let next: FieldErrors<ChargerField | 'pick'>;
    if (chargerMode === 'existing') {
      next = { pick: chargerId ? undefined : 'Select a charger from the list, or switch to New Charger' };
    } else {
      const serial = newCharger.id.trim();
      next = {
        id:
          required(serial, 'Serial number') ??
          (SERIAL_RE.test(serial) ? undefined : '3–60 characters: letters, digits, . _ -') ??
          (chargers.some((c) => c.id.toLowerCase() === serial.toLowerCase()) ? 'This serial is already registered. Pick it under Existing.' : undefined),
        model: required(newCharger.model, 'Model'),
        power: required(newCharger.power, 'Power rating'),
        firmware: required(newCharger.firmware, 'Firmware'),
        installDate: required(newCharger.installDate, 'Installation date'),
        warrantyStart: required(newCharger.warrantyStart, 'Warranty start'),
        warrantyEnd:
          required(newCharger.warrantyEnd, 'Warranty end') ??
          (newCharger.warrantyEnd < newCharger.warrantyStart ? 'Must be on or after warranty start' : undefined),
        location: required(newCharger.location, 'Location'),
      };
    }
    setChargerErrors(next);
    return !hasErrors(next);
  }

  function validateCustomer(): boolean {
    if (existingCharger) return !!ownerCustomer;
    let next: FieldErrors<CustomerField | 'pick'>;
    if (customerMode === 'existing') {
      next = { pick: customerId ? undefined : 'Select a customer from the list, or switch to New Customer' };
    } else {
      next = {
        name: required(newCustomer.name, 'Name'),
        company: required(newCustomer.company, 'Company'),
        phone: required(newCustomer.phone, 'Phone') ?? (PHONE_RE.test(newCustomer.phone.trim()) ? undefined : 'Enter a valid phone number'),
        email: required(newCustomer.email, 'Email') ?? (EMAIL_RE.test(newCustomer.email.trim()) ? undefined : 'Enter a valid email'),
        location: required(newCustomer.location, 'Location'),
      };
    }
    setCustomerErrors(next);
    return !hasErrors(next);
  }

  function validateComplaint(): boolean {
    const next: FieldErrors<ComplaintField> = {
      category: category ? undefined : 'Select a complaint category',
      description: required(description, 'Complaint description'),
    };
    setComplaintErrors(next);
    return !hasErrors(next);
  }

  function next() {
    if (step === 0 && validateCharger()) {
      // A new charger can't have an owner yet; a new charger also takes the customer's location by default.
      if (chargerMode === 'new') setCustomerErrors({});
      setStep(1);
    } else if (step === 1 && validateCustomer()) {
      setStep(2);
    }
  }

  // ---------- attachments ----------
  function addFile(kind: AttachmentType) {
    setFileKind(kind);
    window.setTimeout(() => fileInput.current?.click(), 0);
  }
  function onFilePicked(file: File | undefined) {
    if (!file) return;
    const problem = validateUploadFile(file);
    if (problem) return pushToast(problem, 'error');
    setFiles((items) => [...items, { name: file.name, type: fileKind, file }]);
  }

  // ---------- submit ----------
  async function submit() {
    if (submitting || !validateCharger() || !validateCustomer() || !validateComplaint() || !category) return;
    setSubmitting(true);
    try {
      // 1. Customer
      let custId: string;
      let customer: Customer | null = null;
      if (existingCharger) {
        custId = existingCharger.customerId;
        customer = ownerCustomer;
      } else if (customerMode === 'existing') {
        custId = customerId;
        customer = pickedCustomer;
      } else if (savedCustomerId) {
        custId = savedCustomerId;
      } else {
        customer = await createCustomer({
          name: newCustomer.name.trim(),
          company: newCustomer.company.trim(),
          phone: newCustomer.phone.trim(),
          email: newCustomer.email.trim(),
          location: newCustomer.location.trim(),
        });
        custId = customer.id;
        setSavedCustomerId(custId);
      }

      // 2. Charger
      let chgId: string;
      if (existingCharger) {
        chgId = existingCharger.id;
      } else if (savedChargerId) {
        chgId = savedChargerId;
      } else {
        const charger = await createCharger({
          id: newCharger.id.trim(),
          customerId: custId,
          model: newCharger.model.trim(),
          type: newCharger.type as ChargerType,
          power: newCharger.power.trim(),
          firmware: newCharger.firmware.trim(),
          status: 'Online',
          installDate: newCharger.installDate,
          warrantyStart: newCharger.warrantyStart,
          warrantyEnd: newCharger.warrantyEnd,
          lastMaintenance: null,
          location: newCharger.location.trim(),
          address: newCharger.address.trim(),
        });
        chgId = charger.id;
        setSavedChargerId(chgId);
      }

      // 3. Complaint
      let ticket = await createTicket({ customerId: custId, chargerId: chgId, category, description, priority, source });

      // The ticket exists from here on; a failed file can be uploaded again from the ticket page.
      const failed: string[] = [];
      for (const f of files) {
        try {
          ticket = await uploadAttachment(ticket.id, f.file);
        } catch (err) {
          failed.push(`${f.name} (${errorMessage(err, 'upload failed')})`);
        }
      }
      if (failed.length) {
        pushToast(`Ticket ${ticket.id} created, but ${failed.length} attachment(s) failed: ${failed.join(', ')}. Upload them from the ticket page.`, 'error');
      }
      await refreshAll().catch(() => undefined);
      setCreated({ ticket, customer: customer ?? getCustomerById(custId) ?? null });
      setStep(3);
    } catch (err) {
      pushToast(errorMessage(err, 'Could not register the complaint. Please try again.'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // ---------- small pieces ----------
  const chargerLabel = existingCharger ? existingCharger.id : newCharger.id.trim() || 'New charger';
  const customerLabel = existingCharger
    ? ownerCustomer?.name ?? existingCharger.customerId
    : customerMode === 'existing'
      ? pickedCustomer?.name ?? ''
      : newCustomer.name.trim() || 'New customer';

  const breadcrumbs = (
    <div className="stepper" aria-label="Raise complaint steps">
      {STEPS.map((label, i) => {
        const state = step === 3 || i < step ? 'done' : i === step ? 'active' : '';
        return (
          <React.Fragment key={label}>
            <div
              className={`step ${state}`}
              onClick={() => step !== 3 && i < step && setStep(i)}
              title={i < step && step !== 3 ? `Back to ${label}` : undefined}
            >
              <span className="num">{state === 'done' ? <Icon name="check" size={13} /> : i + 1}</span>
              {label}
            </div>
            {i < STEPS.length - 1 && (
              <span className="step-sep">
                <Icon name="chevronRight" size={15} />
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );

  const summary = step > 0 && step < 3 && (
    <div className="summary-strip">
      <Badge tone="green">Charger: {chargerLabel}</Badge>
      {step > 1 && customerLabel && <Badge tone="blue">Customer: {customerLabel}</Badge>}
    </div>
  );

  const modeToggle = (mode: Mode, setMode: (m: Mode) => void, newLabel: string) => (
    <div className="mode-toggle" role="tablist">
      <button type="button" className={mode === 'existing' ? 'active' : ''} onClick={() => setMode('existing')}>
        Existing
      </button>
      <button type="button" className={mode === 'new' ? 'active' : ''} onClick={() => setMode('new')}>
        {newLabel}
      </button>
    </div>
  );

  const locationOptions = (value: string) =>
    IndianLocations.includes(value as (typeof IndianLocations)[number]) ? [...IndianLocations] : [value, ...IndianLocations];

  return (
    <div style={{ maxWidth: 980 }}>
      {breadcrumbs}
      {summary}

      <div className="card card-pad">
        {/* ---------------- Step 1: Charger ---------------- */}
        {step === 0 && (
          <>
            <div className="panel-title">Which charger is the complaint about?</div>
            {modeToggle(chargerMode, (m) => { setChargerMode(m); setChargerErrors({}); }, 'New Charger')}

            {chargerMode === 'existing' ? (
              <>
                <div className="search-box" style={{ width: '100%' }}>
                  <Icon name="search" size={15} />
                  <input
                    autoFocus
                    placeholder="Search by serial number, model, location or customer…"
                    value={chargerQuery}
                    onChange={(e) => setChargerQuery(e.target.value)}
                  />
                </div>
                {chargerErrors.pick && <div className="field-error" style={{ marginTop: 8 }}>{chargerErrors.pick}</div>}
                <div className="pick-list">
                  {chargerMatches.map((c) => {
                    const w = warrantyInfo(c);
                    return (
                      <div
                        key={c.id}
                        className={'pick-row' + (c.id === chargerId ? ' selected' : '')}
                        onClick={() => { setChargerId(c.id); setChargerErrors({}); }}
                      >
                        <Icon name="chargers" size={18} />
                        <div className="grow">
                          <div className="t">{c.id}</div>
                          <div className="cell-sub">
                            {c.model} · {getCustomerById(c.customerId)?.name ?? c.customerId} · {c.location}
                          </div>
                        </div>
                        <Badge tone={w.status === 'Active' ? 'green' : w.status === 'Expiring Soon' ? 'amber' : 'red'}>{w.status}</Badge>
                        {c.id === chargerId && <Icon name="checkCircle" size={18} style={{ color: 'var(--accent)' }} />}
                      </div>
                    );
                  })}
                  {chargerMatches.length === 0 && (
                    <div className="empty-state" style={{ padding: 30 }}>No charger matches. Switch to “New Charger” to register it.</div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="form-grid">
                  <FormField label="Serial Number" required error={chargerErrors.id}>
                    <input className="text-input" value={newCharger.id} onChange={setCh('id')} placeholder="RG-DC-120-10010" maxLength={60} autoFocus />
                  </FormField>
                  <FormField label="Product Model" required error={chargerErrors.model}>
                    <input className="text-input" list="rc-charger-models" value={newCharger.model} onChange={(e) => onModelChange(e.target.value)} maxLength={120} />
                    <datalist id="rc-charger-models">
                      {CHARGER_MODELS.map((m) => (
                        <option key={m.key} value={m.label} />
                      ))}
                    </datalist>
                  </FormField>
                  <FormField label="Charger Type" required>
                    <select className="select-input" value={newCharger.type} onChange={setCh('type')}>
                      <option value="AC">AC</option>
                      <option value="DC">DC</option>
                    </select>
                  </FormField>
                  <FormField label="Power Rating" required error={chargerErrors.power}>
                    <input className="text-input" value={newCharger.power} onChange={setCh('power')} placeholder="60 kW" maxLength={40} />
                  </FormField>
                  <FormField label="Firmware Version" required error={chargerErrors.firmware}>
                    <input className="text-input" value={newCharger.firmware} onChange={setCh('firmware')} placeholder="v4.2.1" maxLength={40} />
                  </FormField>
                  <FormField label="Installation Date" required error={chargerErrors.installDate}>
                    <input className="text-input" type="date" value={newCharger.installDate} onChange={setCh('installDate')} />
                  </FormField>
                  <FormField label="Warranty Start" required error={chargerErrors.warrantyStart}>
                    <input className="text-input" type="date" value={newCharger.warrantyStart} onChange={setCh('warrantyStart')} />
                  </FormField>
                  <FormField label="Warranty End" required error={chargerErrors.warrantyEnd}>
                    <input className="text-input" type="date" value={newCharger.warrantyEnd} min={newCharger.warrantyStart} onChange={setCh('warrantyEnd')} />
                  </FormField>
                  <FormField label="Location" required error={chargerErrors.location}>
                    <select className="select-input" value={newCharger.location} onChange={setCh('location')}>
                      {locationOptions(newCharger.location).map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>
                <div style={{ marginTop: 14 }}>
                  <FormField label="Full Address" hint="Optional — site address of the charger">
                    <textarea className="text-input" rows={2} value={newCharger.address} onChange={setCh('address')} maxLength={300} />
                  </FormField>
                </div>
                <div className="cell-sub" style={{ marginTop: 10 }}>
                  The charger is saved when you submit the complaint, together with its customer.
                </div>
              </>
            )}
          </>
        )}

        {/* ---------------- Step 2: Customer ---------------- */}
        {step === 1 && (
          <>
            <div className="panel-title">Who owns the charger?</div>
            {existingCharger ? (
              ownerCustomer ? (
                <div className="pick-row selected" style={{ cursor: 'default' }}>
                  <Avatar name={ownerCustomer.name} />
                  <div className="grow">
                    <div className="t">{ownerCustomer.name}</div>
                    <div className="cell-sub">
                      {ownerCustomer.company} · {ownerCustomer.phone} · {ownerCustomer.email} · {ownerCustomer.id}
                    </div>
                  </div>
                  <Icon name="checkCircle" size={18} style={{ color: 'var(--accent)' }} />
                </div>
              ) : (
                <div className="field-error">The owner of charger {existingCharger.id} could not be found.</div>
              )
            ) : (
              <>
                {modeToggle(customerMode, (m) => { setCustomerMode(m); setCustomerErrors({}); }, 'New Customer')}
                {customerMode === 'existing' ? (
                  <>
                    <div className="search-box" style={{ width: '100%' }}>
                      <Icon name="search" size={15} />
                      <input
                        autoFocus
                        placeholder="Search by name, company, phone or email…"
                        value={customerQuery}
                        onChange={(e) => setCustomerQuery(e.target.value)}
                      />
                    </div>
                    {customerErrors.pick && <div className="field-error" style={{ marginTop: 8 }}>{customerErrors.pick}</div>}
                    <div className="pick-list">
                      {customerMatches.map((c) => (
                        <div
                          key={c.id}
                          className={'pick-row' + (c.id === customerId ? ' selected' : '')}
                          onClick={() => {
                            setCustomerId(c.id);
                            setCustomerErrors({});
                          }}
                        >
                          <Avatar name={c.name} />
                          <div className="grow">
                            <div className="t">{c.name}</div>
                            <div className="cell-sub">
                              {c.company} · {c.phone} · {c.location}
                            </div>
                          </div>
                          {c.id === customerId && <Icon name="checkCircle" size={18} style={{ color: 'var(--accent)' }} />}
                        </div>
                      ))}
                      {customerMatches.length === 0 && (
                        <div className="empty-state" style={{ padding: 30 }}>No customer matches. Switch to “New Customer” to add one.</div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="form-grid">
                    <FormField label="Customer Name" required error={customerErrors.name}>
                      <input className="text-input" value={newCustomer.name} onChange={setCu('name')} maxLength={120} autoFocus />
                    </FormField>
                    <FormField label="Company" required error={customerErrors.company}>
                      <input className="text-input" value={newCustomer.company} onChange={setCu('company')} maxLength={160} />
                    </FormField>
                    <FormField label="Phone" required error={customerErrors.phone}>
                      <input className="text-input" value={newCustomer.phone} onChange={setCu('phone')} placeholder="+91 90000 00000" maxLength={30} />
                    </FormField>
                    <FormField label="Email" required error={customerErrors.email}>
                      <input className="text-input" type="email" value={newCustomer.email} onChange={setCu('email')} />
                    </FormField>
                    <FormField label="Location" required error={customerErrors.location}>
                      <select className="select-input" value={newCustomer.location} onChange={setCu('location')}>
                        {locationOptions(newCustomer.location).map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </div>
                )}
              </>
            )}
            {existingCharger && (
              <div className="cell-sub" style={{ marginTop: 10 }}>
                An existing charger is already registered to this customer. To use another customer, go back and pick a different charger.
              </div>
            )}
          </>
        )}

        {/* ---------------- Step 3: Complaint ---------------- */}
        {step === 2 && (
          <>
            <div className="panel-title">New complaint</div>
            <div className="form-grid">
              <FormField label="Complaint Category" required error={complaintErrors.category}>
                <select className="select-input" value={category} onChange={(e) => setCategory(e.target.value as ComplaintCategory)}>
                  <option value="">Select category…</option>
                  {COMPLAINT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Priority">
                <select className="select-input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p} ({SLA_HOURS[p]} h response)
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Source">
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
              <FormField label="Complaint Description" required error={complaintErrors.description}>
                <textarea
                  className="text-input"
                  rows={4}
                  placeholder="Describe the issue in detail…"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </FormField>
            </div>
            <div className="field" style={{ marginTop: 14 }}>
              <label>Attachments</label>
              <input
                ref={fileInput}
                type="file"
                accept={UPLOAD_ACCEPT}
                style={{ display: 'none' }}
                onChange={(e) => {
                  onFilePicked(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div className="chip-row">
                <div className="chip" onClick={() => addFile('photo')}>
                  <Icon name="image" size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
                  Add Photo
                </div>
                <div className="chip" onClick={() => addFile('doc')}>
                  <Icon name="file" size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
                  Add Document
                </div>
              </div>
              {files.length > 0 && (
                <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {files.map((f, i) => (
                    <span key={i} className="badge badge-grey" style={{ cursor: 'pointer' }} title="Remove" onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}>
                      <Icon name={f.type === 'photo' ? 'image' : 'file'} size={12} />
                      {f.name} ✕
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* ---------------- Done ---------------- */}
        {step === 3 && created && (
          <>
            <div className="confirm-hero">
              <div className="ic-wrap">
                <Icon name="checkCircle" size={28} />
              </div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Complaint registered successfully</div>
              <div className="cell-sub">
                {created.customer?.email
                  ? `A confirmation email is being sent to ${created.customer.email}.`
                  : 'This customer has no email on file, so no confirmation email can be sent.'}
              </div>
            </div>
            <div className="card card-pad" style={{ marginTop: 16, background: 'var(--bg)' }}>
              <div className="kv-grid">
                <div className="kv">
                  <div className="k">Ticket ID</div>
                  <div className="v">{created.ticket.id}</div>
                </div>
                <div className="kv">
                  <div className="k">Customer</div>
                  <div className="v">{created.customer?.name ?? created.ticket.customerId}</div>
                </div>
                <div className="kv">
                  <div className="k">Charger</div>
                  <div className="v">{created.ticket.chargerId}</div>
                </div>
                <div className="kv">
                  <div className="k">Complaint</div>
                  <div className="v">{created.ticket.category}</div>
                </div>
                <div className="kv">
                  <div className="k">Priority</div>
                  <div className="v">
                    <Badge tone={priorityTone(created.ticket.priority)}>{created.ticket.priority}</Badge>
                  </div>
                </div>
                <div className="kv">
                  <div className="k">Status</div>
                  <div className="v">
                    <Badge tone={statusTone(created.ticket.status)}>{created.ticket.status}</Badge>
                  </div>
                </div>
                <div className="kv">
                  <div className="k">Expected Response</div>
                  <div className="v">{SLA_HOURS[created.ticket.priority]} hour(s)</div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ---------------- Buttons ---------------- */}
        <div className="wizard-foot">
          {step < 3 ? (
            <>
              <button className="btn btn-ghost" onClick={() => navigate(-1)} disabled={submitting}>
                Cancel
              </button>
              {step > 0 && (
                <button className="btn btn-ghost" onClick={() => setStep(step - 1)} disabled={submitting}>
                  Back
                </button>
              )}
              {step < 2 ? (
                <button className="btn btn-primary" onClick={next}>
                  Next <Icon name="arrowRight" size={14} />
                </button>
              ) : (
                <button className="btn btn-accent" onClick={submit} disabled={submitting}>
                  {submitting ? 'Registering…' : 'Register Complaint'}
                </button>
              )}
            </>
          ) : (
            <>
              <button className="btn btn-ghost" onClick={() => navigate('/raise-complaint')}>
                Raise Another
              </button>
              <button className="btn btn-primary" onClick={() => created && navigate(`/tickets/${encodeURIComponent(created.ticket.id)}`)}>
                View Ticket
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
