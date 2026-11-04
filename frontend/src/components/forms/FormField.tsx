import React from 'react';

interface FormFieldProps {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}

/** Label + input + inline error, using the existing .field styles. */
export function FormField({ label, required, error, hint, children }: FormFieldProps) {
  return (
    <div className="field">
      <label>
        {label} {required && <span className="req">*</span>}
      </label>
      {children}
      {error ? <div className="field-error">{error}</div> : hint ? <div className="cell-sub">{hint}</div> : null}
    </div>
  );
}
