import React, { useState } from 'react';
import type { Ticket } from '@/types/ticket';
import type { TroubleshootResult } from '@/types/common';

interface TroubleshootingPanelProps {
  ticket: Ticket;
  onUpdateStep: (index: number, result: TroubleshootResult) => void;
  onSaveDiagnosis: (note: { diagnosis: string; rootCause: string; actionTaken: string }) => void;
}

export function TroubleshootingPanel({ ticket, onUpdateStep, onSaveDiagnosis }: TroubleshootingPanelProps) {
  const [diagnosis, setDiagnosis] = useState(ticket.diagnosis || '');
  const [rootCause, setRootCause] = useState(ticket.rootCause || '');
  const [actionTaken, setActionTaken] = useState(ticket.actionTaken || '');

  return (
    <div className="card card-pad">
      <div className="panel-title">Troubleshooting — {ticket.category}</div>
      {ticket.troubleshooting.map((s, i) => (
        <div className="checklist-row" key={i}>
          <div className="step-label">{s.step}</div>
          <div className="seg-group">
            {(['Passed', 'Failed', 'Not Applicable'] as TroubleshootResult[]).map((opt) => (
              <button
                key={opt}
                className={s.result === opt ? (opt === 'Passed' ? 'active-pass' : opt === 'Failed' ? 'active-fail' : 'active-na') : ''}
                onClick={() => onUpdateStep(i, opt)}
              >
                {opt === 'Not Applicable' ? 'N/A' : opt}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="divider" />
      <div className="form-grid">
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label>Diagnosis</label>
          <textarea className="text-input" rows={2} value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder="What did the engineer find?" />
        </div>
        <div className="field">
          <label>Root Cause</label>
          <input className="text-input" value={rootCause} onChange={(e) => setRootCause(e.target.value)} placeholder="Underlying cause" />
        </div>
        <div className="field">
          <label>Action Taken</label>
          <input className="text-input" value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} placeholder="Repair / fix performed" />
        </div>
      </div>
      <button className="btn btn-primary btn-sm" style={{ marginTop: 12 }} onClick={() => onSaveDiagnosis({ diagnosis, rootCause, actionTaken })}>
        Save Service Note
      </button>
    </div>
  );
}
