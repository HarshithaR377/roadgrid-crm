// Mirrors the backend allowlist in backend/src/middleware/upload.ts — checked here only for fast feedback.
export const UPLOAD_ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf,.txt,.csv,.xlsx,.docx';
export const UPLOAD_EXTENSIONS = UPLOAD_ACCEPT.split(',').map((e) => e.slice(1));
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const UPLOAD_ROLES = ['ADMIN', 'SUPPORT_AGENT', 'ENGINEER'];
export const UPLOAD_TYPES_LABEL = 'JPG, PNG, WEBP, PDF, TXT, CSV, XLSX, DOCX';

export function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Returns an error message if the file can't be uploaded, otherwise null. */
export function validateUploadFile(file: File): string | null {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
  if (!UPLOAD_EXTENSIONS.includes(ext)) return `File type not allowed. Allowed: ${UPLOAD_TYPES_LABEL}.`;
  if (file.size > UPLOAD_MAX_BYTES) return 'File is too large. Maximum size is 10 MB.';
  if (file.size === 0) return 'The selected file is empty.';
  return null;
}
