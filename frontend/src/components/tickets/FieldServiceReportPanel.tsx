import React, { useRef, useState } from 'react';
import type { ServiceReport, ServiceReportInput, Ticket } from '@/types/ticket';
import type { Attachment, AttachmentPurpose } from '@/types/common';
import { Icon } from '@/components/common/Icon';
import { Badge } from '@/components/common/Badge';
import { fmtDateTime } from '@/utils/date';
import { UPLOAD_MAX_BYTES } from '@/utils/attachments';

/** Readings the engineer records; the first seven are mandatory before the ticket can be closed. */
const READINGS: { key: keyof ServiceReportInput; label: string; unit: string; required: boolean }[] = [
  { key: 'neVoltage', label: 'NE Voltage (Neutral–Earth)', unit: 'V', required: true },
  { key: 'npVoltage', label: 'NP Voltage (Neutral–Phase)', unit: 'V', required: true },
  { key: 'inputVoltage', label: 'Input Voltage', unit: 'V', required: true },
  { key: 'outputVoltage', label: 'Output Voltage', unit: 'V', required: true },
  { key: 'outputCurrent', label: 'Output Current', unit: 'A', required: true },
  { key: 'outputPowerKw', label: 'Output Power', unit: 'kW', required: true },
  { key: 'earthResistance', label: 'Earth Resistance', unit: 'Ω', required: true },
  { key: 'temperatureC', label: 'Charger Temperature', unit: '°C', required: false },
];

const PHOTOS: { purpose: AttachmentPurpose; label: string; help: string; capture: 'user' | 'environment' }[] = [
  { purpose: 'selfie', label: 'Selfie with the charger', help: 'Taken on site; the GPS location is recorded with it.', capture: 'user' },
  { purpose: 'frs', label: 'FRS report photo', help: 'Photo of the signed Field Repair Service report.', capture: 'environment' },
  { purpose: 'working', label: 'Charger installed & working', help: 'Photo showing the charger installed and charging.', capture: 'environment' },
];

const PHOTO_ACCEPT = '.jpg,.jpeg,.png,.webp';

interface Position {
  latitude: number;
  longitude: number;
  accuracyM: number;
}

/** The device's current position. Browsers only allow this on https (or localhost) and after the user agrees. */
function currentPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('This device or browser cannot share its location.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracyM: Math.round(p.coords.accuracy) }),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? 'Location access was blocked. Allow location for this site in the browser settings, then take the selfie again.'
              : 'Could not get the GPS location. Move to an open area and try again.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

interface Props {
  ticket: Ticket;
  canEdit: boolean;
  onSaveReadings: (r: ServiceReportInput) => Promise<boolean>;
  onUploadEvidence: (file: File, purpose: AttachmentPurpose, pos?: Position) => Promise<boolean>;
  onDownload: (a: Attachment) => void;
}

export function FieldServiceReportPanel({ ticket, canEdit, onSaveReadings, onUploadEvidence, onDownload }: Props) {
  const report: ServiceReport = ticket.serviceReport;
  const locked = ticket.status === 'Resolved';
  const editable = canEdit && !locked;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(READINGS.map((r) => [r.key, report[r.key as keyof ServiceReport] == null ? '' : String(report[r.key as keyof ServiceReport])])),
  );
  const [other, setOther] = useState(report.otherReadings);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<AttachmentPurpose | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inputs = useRef<Partial<Record<AttachmentPurpose, HTMLInputElement | null>>>({});

  const evidence = (p: AttachmentPurpose) => ticket.attachments.filter((a) => a.purpose === p && a.downloadable);
  const missing = report.missing;
  const done = report.required ? 10 - missing.length : null;

  async function saveReadings() {
    const payload: ServiceReportInput = { otherReadings: other.trim() };
    for (const r of READINGS) {
      const raw = values[r.key].trim();
      if (raw === '') (payload as Record<string, unknown>)[r.key] = null;
      else {
        const n = Number(raw);
        if (Number.isNaN(n)) {
          setProblem(`${r.label} must be a number`);
          return;
        }
        (payload as Record<string, unknown>)[r.key] = n;
      }
    }
    setProblem(null);
    setSaving(true);
    await onSaveReadings(payload);
    setSaving(false);
  }

  async function pick(purpose: AttachmentPurpose, file: File | undefined) {
    if (!file) return;
    setProblem(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) return setProblem('Upload a photo (JPG, PNG or WEBP).');
    if (file.size > UPLOAD_MAX_BYTES) return setProblem('The photo is larger than 10 MB.');
    setBusy(purpose);
    try {
      let pos: Position | undefined;
      if (purpose === 'selfie') pos = await currentPosition();
      await onUploadEvidence(file, purpose, pos);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card card-pad">
      <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        Field Service Report
        {report.required ? (
          missing.length ? (
            <Badge tone="amber">{done}/10 complete — needed to close</Badge>
          ) : (
            <Badge tone="green">Complete — ticket can be closed</Badge>
          )
        ) : (
          <Badge tone="grey">Not required — no engineer assigned</Badge>
        )}
      </div>
      {report.required && missing.length > 0 && (
        <div className="closure-missing">
          <Icon name="alert" size={14} />
          <div>
            <b>Still needed before the ticket can be closed:</b> {missing.join(', ')}.
          </div>
        </div>
      )}
      {problem && <div className="field-error" style={{ marginBottom: 10 }}>{problem}</div>}

      <div className="section-label">Evidence photos</div>
      <div className="evidence-grid">
        {PHOTOS.map((p) => {
          const items = evidence(p.purpose);
          const ok = items.some((a) => p.purpose !== 'selfie' || (a.latitude != null && a.longitude != null));
          return (
            <div key={p.purpose} className={'evidence-card' + (ok ? ' ok' : '')}>
              <div className="evidence-head">
                <Icon name={ok ? 'checkCircle' : 'image'} size={15} />
                <b>{p.label}</b>
              </div>
              <div className="cell-sub">{p.help}</div>
              {items.map((a) => (
                <div key={a.id} className="evidence-item">
                  <button type="button" className="link-btn" onClick={() => onDownload(a)} title="Download">
                    {a.name}
                  </button>
                  <div className="cell-sub">
                    {[a.uploadedBy, a.createdAt ? fmtDateTime(a.createdAt) : null].filter(Boolean).join(' · ')}
                  </div>
                  {a.latitude != null && a.longitude != null && (
                    <div className="cell-sub">
                      <Icon name="map" size={11} /> GPS {a.latitude.toFixed(5)}, {a.longitude.toFixed(5)}
                      {a.gpsAccuracyM != null ? ` (±${Math.round(a.gpsAccuracyM)} m)` : ''}
                    </div>
                  )}
                </div>
              ))}
              {editable && (
                <>
                  <input
                    ref={(el) => {
                      inputs.current[p.purpose] = el;
                    }}
                    type="file"
                    accept={PHOTO_ACCEPT}
                    capture={p.capture}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      void pick(p.purpose, e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy !== null}
                    onClick={() => inputs.current[p.purpose]?.click()}
                  >
                    <Icon name="paperclip" size={13} />
                    {busy === p.purpose ? (p.purpose === 'selfie' ? 'Getting GPS & uploading…' : 'Uploading…') : items.length ? 'Add another' : 'Upload photo'}
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="section-label" style={{ marginTop: 18 }}>Technical readings</div>
      <div className="form-grid">
        {READINGS.map((r) => (
          <div className="field" key={r.key}>
            <label>
              {r.label} ({r.unit}) {r.required && <span className="req">*</span>}
            </label>
            <input
              className="text-input"
              type="number"
              step="any"
              inputMode="decimal"
              value={values[r.key]}
              disabled={!editable}
              onChange={(e) => setValues((v) => ({ ...v, [r.key]: e.target.value }))}
            />
          </div>
        ))}
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label>Other operating parameters / remarks</label>
          <textarea
            className="text-input"
            rows={2}
            value={other}
            disabled={!editable}
            onChange={(e) => setOther(e.target.value)}
            placeholder="e.g. frequency 50 Hz, connector temperature, error codes cleared, OCPP connection OK"
            maxLength={2000}
          />
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
        {editable && (
          <button className="btn btn-primary btn-sm" onClick={saveReadings} disabled={saving}>
            {saving ? 'Saving…' : 'Save Readings'}
          </button>
        )}
        {report.updatedAt && (
          <span className="cell-sub">
            Last saved by {report.updatedBy || '—'} · {fmtDateTime(report.updatedAt)}
          </span>
        )}
        {locked && <span className="cell-sub">The ticket is resolved; the report is read-only.</span>}
      </div>
    </div>
  );
}
