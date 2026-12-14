import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useCrmData } from '@/context/CrmDataContext';
import { useToast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';
import { Icon, type IconName } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { ActionModal } from '@/components/common/Modal';
import { Avatar } from '@/components/common/Avatar';
import { WarrantyPill } from '@/components/tickets/WarrantyPill';
import { SlaBox } from '@/components/tickets/SlaBox';
import { TicketTimeline } from '@/components/tickets/TicketTimeline';
import { TroubleshootingPanel } from '@/components/tickets/TroubleshootingPanel';
import { FieldServiceReportPanel } from '@/components/tickets/FieldServiceReportPanel';
import { CommunicationPanel } from '@/components/tickets/CommunicationPanel';
import { NotificationLogPanel } from '@/components/tickets/NotificationLogPanel';
import type { ServiceReportInput, Ticket } from '@/types/ticket';
import type { AttachmentPurpose, EscalationLevel, Priority, TicketStatus, TroubleshootResult } from '@/types/common';
import { ESCALATION_LEVELS, PRIORITIES, TICKET_STATUSES } from '@/types/common';
import { fmtDateTime } from '@/utils/date';
import { priorityTone, slaBadgeTone, slaStatus, statusTone } from '@/utils/ticketHelpers';
import {
  addComment,
  assignEngineer,
  changeTicketPriority,
  changeTicketStatus,
  escalateTicket,
  resolveTicket,
  saveServiceNote,
  sendCommunication,
  downloadAttachment,
  deleteTicket,
  updateTroubleshootingStep,
  uploadAttachment,
  saveServiceReport,
} from '@/services/ticketService';
import { UPLOAD_ACCEPT, UPLOAD_ROLES, fmtBytes, validateUploadFile } from '@/utils/attachments';
import { canEditTicketDetails, canSendCustomerUpdates, errorMessage as errorText, isAdmin } from '@/utils/permissions';
import { EditTicketModal } from '@/components/tickets/EditTicketModal';
import { ConfirmDeleteModal } from '@/components/common/ConfirmDeleteModal';

type TabKey = 'history' | 'fieldReport' | 'troubleshooting' | 'communication' | 'notifications';
type ModalKey = 'assign' | 'priority' | 'status' | 'comment' | 'attach' | 'escalate' | 'resolve' | 'edit' | 'delete' | null;

interface ActionDef {
  key: Exclude<ModalKey, null>;
  label: string;
  icon: IconName;
  disabled?: boolean;
  /** Not shown at all for this user's role. */
  hidden?: boolean;
}

export function TicketDetailPage() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const navigate = useNavigate();
  const { getCustomerById, getChargerById, getEngineerById, engineers, refreshAll } = useCrmData();
  const { pushToast } = useToast();
  const { user } = useAuth();
  const canUpload = !!user && UPLOAD_ROLES.includes(user.role);

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [tab, setTab] = useState<TabKey>('history');
  const [modal, setModal] = useState<ModalKey>(null);

  const [engPick, setEngPick] = useState('');
  const [priorityPick, setPriorityPick] = useState<Priority | ''>('');
  const [statusPick, setStatusPick] = useState<TicketStatus | ''>('');
  const [commentText, setCommentText] = useState('');
  const [escLevel, setEscLevel] = useState<EscalationLevel>(ESCALATION_LEVELS[0]);
  const [escReason, setEscReason] = useState('');
  const [escComments, setEscComments] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null); // null = not uploading
  const [dragOver, setDragOver] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { getTicketById } = useCrmData();

  useEffect(() => {
    if (ticketId) setTicket(getTicketById(ticketId) ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId]);

  // Keep the local copy in sync if the global context refreshes (e.g. after another action).
  useEffect(() => {
    if (ticketId) {
      const fresh = getTicketById(ticketId);
      if (fresh) setTicket(fresh);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getTicketById, ticketId]);

  if (!ticket) return <EmptyState>Ticket not found.</EmptyState>;

  const customer = getCustomerById(ticket.customerId);
  const charger = ticket.chargerId ? getChargerById(ticket.chargerId) : undefined;
  const engineer = ticket.assignedEngineerId ? getEngineerById(ticket.assignedEngineerId) : undefined;

  async function afterMutation(updated: Ticket) {
    setTicket(updated);
    await refreshAll();
  }

  async function doAssignEngineer() {
    if (!engPick || !ticket) return;
    const updated = await assignEngineer(ticket.id, engPick);
    await afterMutation(updated);
    setModal(null);
    setEngPick('');
    pushToast(`Engineer assigned to ${ticket.id}`);
  }

  async function doChangePriority() {
    if (!priorityPick || !ticket) return;
    const updated = await changeTicketPriority(ticket.id, priorityPick);
    await afterMutation(updated);
    setModal(null);
    setPriorityPick('');
    pushToast(`Priority updated to ${priorityPick}`);
  }

  async function doChangeStatus() {
    if (!statusPick || !ticket) return;
    try {
      const updated = await changeTicketStatus(ticket.id, statusPick);
      await afterMutation(updated);
      setModal(null);
      setStatusPick('');
      pushToast(`Status updated to ${statusPick}`);
    } catch (err) {
      pushToast(errorText(err, 'Could not change the status'), 'error');
      if (statusPick === 'Resolved') {
        setModal(null);
        setTab('fieldReport');
      }
    }
  }

  async function doAddComment() {
    if (!commentText.trim() || !ticket) return;
    const updated = await addComment(ticket.id, commentText);
    await afterMutation(updated);
    setModal(null);
    setCommentText('');
    pushToast(`Comment added to ${ticket.id}`);
  }

  function pickUploadFile(file: File | undefined) {
    if (!file) return;
    const problem = validateUploadFile(file);
    if (problem) {
      pushToast(problem, 'error');
      return;
    }
    setUploadFile(file);
  }

  function closeUploadModal() {
    if (uploadPct !== null) return; // don't abandon an upload in progress
    setModal(null);
    setUploadFile(null);
  }

  async function doUploadAttachment() {
    if (!ticket || !uploadFile || uploadPct !== null) return;
    setUploadPct(0);
    try {
      const updated = await uploadAttachment(ticket.id, uploadFile, setUploadPct);
      await afterMutation(updated);
      setModal(null);
      setUploadFile(null);
      pushToast(`Uploaded ${uploadFile.name}`);
    } catch (err) {
      pushToast(errorText(err, 'Upload failed'), 'error');
    } finally {
      setUploadPct(null);
    }
  }

  async function doDownloadAttachment(id: string, name: string) {
    setDownloadingId(id);
    try {
      await downloadAttachment(id, name);
    } catch (err) {
      pushToast(errorText(err, 'Download failed'), 'error');
    } finally {
      setDownloadingId(null);
    }
  }

  async function doEscalate() {
    if (!escReason.trim() || !ticket) return;
    const updated = await escalateTicket(ticket.id, { level: escLevel, reason: escReason, comments: escComments });
    await afterMutation(updated);
    setModal(null);
    setEscReason('');
    setEscComments('');
    pushToast(`Ticket escalated to ${escLevel}`);
  }

  async function doMarkResolved() {
    if (!ticket) return;
    try {
      const updated = await resolveTicket(ticket.id);
      await afterMutation(updated);
      setModal(null);
      pushToast(`${ticket.id} marked as Resolved`);
    } catch (err) {
      pushToast(errorText(err, 'Could not resolve the ticket'), 'error');
    }
  }

  async function doSaveReadings(r: ServiceReportInput): Promise<boolean> {
    if (!ticket) return false;
    try {
      const updated = await saveServiceReport(ticket.id, r);
      await afterMutation(updated);
      pushToast('Readings saved');
      return true;
    } catch (err) {
      pushToast(errorText(err, 'Could not save the readings'), 'error');
      return false;
    }
  }

  async function doUploadEvidence(
    file: File,
    purpose: AttachmentPurpose,
    pos?: { latitude: number; longitude: number; accuracyM: number },
  ): Promise<boolean> {
    if (!ticket) return false;
    const updated = await uploadAttachment(ticket.id, file, undefined, { purpose, ...pos });
    await afterMutation(updated);
    pushToast(`Uploaded ${file.name}`);
    return true;
  }

  async function updateTroubleshootStep(i: number, result: TroubleshootResult) {
    if (!ticket) return;
    const updated = await updateTroubleshootingStep(ticket.id, i, result);
    setTicket(updated);
  }

  async function saveDiagnosis(note: { diagnosis: string; rootCause: string; actionTaken: string }) {
    if (!ticket) return;
    const updated = await saveServiceNote(ticket.id, note);
    setTicket(updated);
    pushToast('Service note saved');
  }

  /** Resolves true when the email went out; failures are shown as a toast and the message is kept. */
  async function handleSendCommunication(message: string): Promise<boolean> {
    if (!ticket) return false;
    try {
      const updated = await sendCommunication(ticket.id, message);
      setTicket(updated);
      pushToast(`Update emailed to ${customer?.email || 'the customer'}`);
      return true;
    } catch (err) {
      pushToast(errorText(err, 'The update could not be sent'), 'error');
      return false;
    }
  }

  const ALL_ACTIONS: ActionDef[] = [
    { key: 'assign', label: 'Assign Engineer', icon: 'engineers' },
    { key: 'priority', label: 'Change Priority', icon: 'flag' },
    { key: 'status', label: 'Change Status', icon: 'checkCircle' },
    { key: 'comment', label: 'Add Follow-up Remark', icon: 'edit' },
    { key: 'attach', label: 'Upload Attachment', icon: 'paperclip', disabled: !canUpload },
    { key: 'escalate', label: 'Escalate', icon: 'alert', disabled: ticket.status === 'Resolved' },
    { key: 'resolve', label: 'Mark Resolved', icon: 'checkCircle', disabled: ticket.status === 'Resolved' },
    { key: 'edit', label: 'Edit Details', icon: 'edit', hidden: !canEditTicketDetails(user?.role) },
    { key: 'delete', label: 'Delete Ticket', icon: 'alert', hidden: !isAdmin(user?.role) },
  ];
  const ACTIONS = ALL_ACTIONS.filter((a) => !a.hidden);
  const reportPending = ticket.status !== 'Resolved' && ticket.serviceReport.required && ticket.serviceReport.missing.length > 0;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
        <button className="icon-btn" onClick={() => navigate('/tickets')}>
          <Icon name="chevronLeft" size={16} />
        </button>
        <div style={{ fontSize: 19, fontWeight: 700 }}>{ticket.id}</div>
        <Badge tone={statusTone(ticket.status)}>{ticket.status}</Badge>
        <Badge tone={slaBadgeTone(slaStatus(ticket))} dot>
          SLA: {slaStatus(ticket).label}
        </Badge>
        <Badge tone={priorityTone(ticket.priority)}>{ticket.priority} Priority</Badge>
        {charger && <WarrantyPill charger={charger} />}
      </div>
      <div className="cell-sub" style={{ marginBottom: 16 }}>
        Raised {fmtDateTime(ticket.createdDate)} via {ticket.source} · {ticket.category}
        {ticket.subCategory ? ` → ${ticket.subCategory}` : ''}
      </div>

      <div className="card card-pad" style={{ marginBottom: 18 }}>
        <div className="kv-grid">
          <div className="kv">
            <div className="k">Customer</div>
            <div className="v cell-link" onClick={() => navigate(`/customers/${ticket.customerId}`)}>
              {customer?.name}
            </div>
          </div>
          <div className="kv">
            <div className="k">Contact</div>
            <div className="v">{customer?.phone}</div>
          </div>
          <div className="kv">
            <div className="k">Charger</div>
            <div className="v">{ticket.chargerId || '—'}</div>
          </div>
          <div className="kv">
            <div className="k">Charger Model</div>
            <div className="v">{charger ? charger.model : '—'}</div>
          </div>
          <div className="kv">
            <div className="k">Location</div>
            <div className="v">{charger ? charger.location : customer?.location}</div>
          </div>
          <div className="kv">
            <div className="k">Assigned Engineer</div>
            <div className="v">{engineer ? engineer.name : 'Unassigned'}</div>
          </div>
        </div>
        <div className="divider" />
        <div style={{ fontSize: 13.5 }}>{ticket.description}</div>
        {ticket.attachments.length > 0 && (
          <div className="attachment-list">
            <div className="attachment-section-title">Attachments</div>
            {ticket.attachments.map((a, i) => (
              <div key={a.id ?? i} className="attachment-item">
                <Icon name={a.type === 'photo' || a.type === 'image' ? 'image' : a.type === 'video' ? 'video' : 'file'} size={14} />
                <div className="attachment-meta">
                  <div className="attachment-name" title={a.name}>
                    {a.name}
                  </div>
                  <div className="cell-sub">
                    {a.downloadable
                      ? [a.sizeBytes != null ? fmtBytes(a.sizeBytes) : null, a.uploadedBy, a.createdAt ? fmtDateTime(a.createdAt) : null]
                          .filter(Boolean)
                          .join(' · ')
                          : 'Not uploaded — no file stored'}
                  </div>
                </div>
                {a.downloadable && a.id && (
                  <button className="btn btn-ghost btn-sm" disabled={downloadingId === a.id} onClick={() => doDownloadAttachment(a.id!, a.name)}>
                    <Icon name="download" size={13} />
                    {downloadingId === a.id ? 'Downloading…' : 'Download'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {ticket.escalation && (
          <div className="card card-pad" style={{ marginTop: 12, background: 'var(--red-tint)', border: '1px solid #f0c6c4' }}>
            <div style={{ fontWeight: 700, color: 'var(--red)', fontSize: 12.5, marginBottom: 4 }}>ESCALATED — {ticket.escalation.level}</div>
            <div style={{ fontSize: 13 }}>{ticket.escalation.reason}</div>
            {ticket.escalation.comments && <div className="cell-sub" style={{ marginTop: 4 }}>{ticket.escalation.comments}</div>}
          </div>
        )}
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px', alignItems: 'start' }}>
        <div>
          <div className="tabs">
            {(['history', 'fieldReport', 'troubleshooting', 'communication', 'notifications'] as TabKey[]).map((t) => (
              <div key={t} className={'tab' + (tab === t ? ' active' : '')} onClick={() => setTab(t)}>
                {
                  {
                    history: 'Timeline',
                    fieldReport: 'Field Report',
                    troubleshooting: 'Troubleshooting',
                    communication: 'Communication',
                    notifications: 'Notifications',
                  }[t]
                }
                {t === 'fieldReport' && reportPending && <span className="tab-dot" title="Needed before the ticket can be closed" />}
              </div>
            ))}
          </div>

          {tab === 'history' && (
            <div className="card card-pad">
              <div className="panel-title">Ticket Activity Timeline</div>
              <TicketTimeline events={ticket.timeline} comments={ticket.comments} />
            </div>
          )}

          {tab === 'fieldReport' && (
            <FieldServiceReportPanel
              key={ticket.serviceReport.updatedAt ?? 'new'}
              ticket={ticket}
              canEdit={canUpload}
              onSaveReadings={doSaveReadings}
              onUploadEvidence={doUploadEvidence}
              onDownload={(a) => a.id && doDownloadAttachment(a.id, a.name)}
            />
          )}

          {tab === 'troubleshooting' && (
            <TroubleshootingPanel ticket={ticket} onUpdateStep={updateTroubleshootStep} onSaveDiagnosis={saveDiagnosis} />
          )}

          {tab === 'communication' && (
            <CommunicationPanel
              key={ticket.status}
              ticket={ticket}
              customerEmail={customer?.email}
              canSend={canSendCustomerUpdates(user?.role)}
              onSend={handleSendCommunication}
            />
          )}

          {tab === 'notifications' && <NotificationLogPanel ticket={ticket} />}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <SlaBox ticket={ticket} />
          <div className="card card-pad">
            <div className="panel-title">Quick Actions</div>
            <div className="action-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              {ACTIONS.map((a) => (
                <button
                  key={a.key}
                  className="action-btn"
                  disabled={a.disabled}
                  style={a.disabled ? { opacity: 0.45, cursor: 'not-allowed' } : {}}
                  onClick={() => !a.disabled && setModal(a.key)}
                >
                  <div className="ic">
                    <Icon name={a.icon} size={14} />
                  </div>
                  <div className="lbl">{a.label}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {modal === 'assign' && (
        <ActionModal title="Assign Engineer" onClose={() => setModal(null)} onConfirm={doAssignEngineer} disabled={!engPick} confirmLabel="Assign">
          {engineers.map((e) => (
            <div
              key={e.id}
              className="action-btn"
              style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, borderColor: engPick === e.id ? 'var(--accent)' : 'var(--line)' }}
              onClick={() => setEngPick(e.id)}
            >
              <Avatar name={e.name} />
              <div style={{ flex: 1 }}>
                <div className="lbl">
                  {e.name}{e.specialization && <span className="cell-sub"> ({e.specialization})</span>}
                </div>
                <div className="cell-sub">
                  {e.location} · {e.openTicketsCount} open tickets
                </div>
              </div>
              <Badge tone={e.status === 'Available' ? 'green' : 'amber'}>{e.status}</Badge>
            </div>
          ))}
        </ActionModal>
      )}

      {modal === 'priority' && (
        <ActionModal title="Change Priority" onClose={() => setModal(null)} onConfirm={doChangePriority} disabled={!priorityPick} confirmLabel="Update Priority">
          <div className="chip-row">
            {PRIORITIES.map((p) => (
              <div key={p} className={'chip' + (priorityPick === p ? ' active' : '')} onClick={() => setPriorityPick(p)}>
                {p}
              </div>
            ))}
          </div>
        </ActionModal>
      )}

      {modal === 'status' && (
        <ActionModal title="Change Status" onClose={() => setModal(null)} onConfirm={doChangeStatus} disabled={!statusPick} confirmLabel="Update Status">
          <div className="chip-row">
            {TICKET_STATUSES.map((s) => (
              <div key={s} className={'chip' + (statusPick === s ? ' active' : '')} onClick={() => setStatusPick(s)}>
                {s}
              </div>
            ))}
          </div>
        </ActionModal>
      )}

      {modal === 'comment' && (
        <ActionModal title="Add Follow-up Remark" onClose={() => setModal(null)} onConfirm={doAddComment} disabled={!commentText.trim()} confirmLabel="Save Remark">
          <textarea
            className="text-input"
            style={{ width: '100%' }}
            rows={4}
            placeholder="Enter follow-up remarks…"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
          />
        </ActionModal>
      )}

      {modal === 'attach' && (
        <ActionModal
          title="Upload Attachment"
          onClose={closeUploadModal}
          onConfirm={doUploadAttachment}
          disabled={!uploadFile || uploadPct !== null}
          confirmLabel={uploadPct !== null ? `Uploading… ${uploadPct}%` : 'Upload'}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={UPLOAD_ACCEPT}
            style={{ display: 'none' }}
            onChange={(e) => {
              pickUploadFile(e.target.files?.[0]);
              e.target.value = ''; // allow re-picking the same file
            }}
          />
          <div
            className={'upload-drop' + (dragOver ? ' drag-over' : '')}
            role="button"
            tabIndex={0}
            onClick={() => uploadPct === null && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && uploadPct === null) fileInputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (uploadPct === null) pickUploadFile(e.dataTransfer.files?.[0]);
            }}
          >
            <Icon name="paperclip" size={22} />
            {uploadFile ? (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{uploadFile.name}</div>
                <div className="cell-sub">{fmtBytes(uploadFile.size)} · click to choose a different file</div>
              </div>
            ) : (
              <div style={{ marginTop: 8 }}>Drop a file here or click to choose one.</div>
            )}
            <div className="cell-sub" style={{ marginTop: 6 }}>
              JPG, PNG, WEBP, PDF, TXT, CSV, XLSX, DOCX · max 10 MB
            </div>
          </div>
          {uploadPct !== null && (
            <div className="upload-progress" role="progressbar" aria-valuenow={uploadPct} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${uploadPct}%` }} />
            </div>
          )}
        </ActionModal>
      )}

      {modal === 'escalate' && (
        <ActionModal title="Escalate Ticket" onClose={() => setModal(null)} onConfirm={doEscalate} disabled={!escReason.trim()} confirmLabel="Escalate">
          <div className="field" style={{ marginBottom: 12 }}>
            <label>Escalation Level</label>
            <select className="select-input" value={escLevel} onChange={(e) => setEscLevel(e.target.value as EscalationLevel)}>
              {ESCALATION_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 12 }}>
            <label>Escalation Reason</label>
            <textarea className="text-input" rows={2} value={escReason} onChange={(e) => setEscReason(e.target.value)} placeholder="Why does this need escalation?" />
          </div>
          <div className="field">
            <label>Comments</label>
            <textarea className="text-input" rows={2} value={escComments} onChange={(e) => setEscComments(e.target.value)} placeholder="Additional context (optional)" />
          </div>
        </ActionModal>
      )}

      {modal === 'resolve' && (
        <ActionModal
          title="Mark Ticket Resolved"
          onClose={() => setModal(null)}
          onConfirm={reportPending ? () => { setModal(null); setTab('fieldReport'); } : doMarkResolved}
          confirmLabel={reportPending ? 'Open Field Report' : 'Mark Resolved'}
        >
          {reportPending && (
            <div className="closure-missing" style={{ marginBottom: 12 }}>
              <Icon name="alert" size={14} />
              <div>
                <b>This ticket can’t be closed yet.</b> The engineer still has to record: {ticket.serviceReport.missing.join(', ')}.
              </div>
            </div>
          )}
          <div className="cell-sub" style={{ marginBottom: 10 }}>
            This will move {ticket.id} to <b>Resolved</b> and email the customer automatically. Make sure diagnosis and action taken are recorded under
            Troubleshooting.
          </div>
          <div className="kv-grid">
            <div className="kv">
              <div className="k">Root Cause</div>
              <div className="v">{ticket.rootCause || 'Not recorded yet'}</div>
            </div>
            <div className="kv">
              <div className="k">Action Taken</div>
              <div className="v">{ticket.actionTaken || 'Not recorded yet'}</div>
            </div>
          </div>
        </ActionModal>
      )}

      {modal === 'edit' && (
        <EditTicketModal
          ticket={ticket}
          onClose={() => setModal(null)}
          onSaved={async (updated) => {
            await afterMutation(updated);
            setModal(null);
            pushToast(`${ticket.id} updated`);
          }}
        />
      )}

      {modal === 'delete' && (
        <ConfirmDeleteModal
          title="Delete Ticket"
          confirmLabel="Delete Permanently"
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await deleteTicket(ticket.id);
            pushToast(`${ticket.id} deleted`);
            navigate('/tickets');
            await refreshAll();
          }}
        >
          <div className="cell-sub">
            Permanently delete <b>{ticket.id}</b> with its timeline, comments, troubleshooting, attachments and service-history entry? This
            cannot be undone. To keep the record, mark the ticket Resolved instead.
          </div>
        </ConfirmDeleteModal>
      )}
    </div>
  );
}
