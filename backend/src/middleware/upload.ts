import path from 'path';
import { Request, Response } from 'express';
import multer from 'multer';
import { ApiError } from '../utils/ApiError';
import type { AttachmentType } from '../types';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB per file

interface AllowedFileType {
  mimeTypes: string[];
  /** Canonical MIME type we store and serve, regardless of what the browser claimed. */
  storedMime: string;
  attachmentType: AttachmentType;
  /** Returns true if the file's first bytes match this format. */
  sniff: (buf: Buffer) => boolean;
}

const startsWith = (buf: Buffer, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);

// xlsx / docx are ZIP containers ("PK\x03\x04").
const isZip = (buf: Buffer) => startsWith(buf, [0x50, 0x4b, 0x03, 0x04]);
// Plain text / CSV have no magic bytes; reject anything containing NUL bytes (i.e. binary content).
const looksLikeText = (buf: Buffer) => !buf.subarray(0, 8192).includes(0);

/** Allowed extensions → expected content. Anything not listed here is rejected with a 400. */
const ALLOWED: Record<string, AllowedFileType> = {
  jpg: { mimeTypes: ['image/jpeg'], storedMime: 'image/jpeg', attachmentType: 'image', sniff: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mimeTypes: ['image/jpeg'], storedMime: 'image/jpeg', attachmentType: 'image', sniff: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  png: {
    mimeTypes: ['image/png'],
    storedMime: 'image/png',
    attachmentType: 'image',
    sniff: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  webp: {
    mimeTypes: ['image/webp'],
    storedMime: 'image/webp',
    attachmentType: 'image',
    sniff: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8), // "RIFF....WEBP"
  },
  pdf: { mimeTypes: ['application/pdf'], storedMime: 'application/pdf', attachmentType: 'doc', sniff: (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46]) }, // "%PDF"
  txt: { mimeTypes: ['text/plain'], storedMime: 'text/plain', attachmentType: 'doc', sniff: looksLikeText },
  csv: {
    // Browsers on Windows often report CSV as Excel's MIME type, or as plain text.
    mimeTypes: ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel'],
    storedMime: 'text/csv',
    attachmentType: 'doc',
    sniff: looksLikeText,
  },
  xlsx: {
    mimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    storedMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    attachmentType: 'doc',
    sniff: isZip,
  },
  docx: {
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    storedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    attachmentType: 'doc',
    sniff: isZip,
  },
};

const GENERIC_MIME_TYPES = ['application/octet-stream', ''];

const ALLOWED_LABEL ='JPG, PNG, WEBP, PDF, TXT, CSV, XLSX, DOCX';

export interface ValidatedUpload {
  buffer: Buffer;
  /** Cleaned-up original name, for display only. Never used as a path. */
  originalName: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  attachmentType: AttachmentType;
}

function extensionOf(name: string): string {
  return path.extname(name).slice(1).toLowerCase();
}

/** Browsers send the filename as raw UTF-8 bytes, which busboy decodes as latin1; undo that, then strip anything unsafe for display. */
function cleanOriginalName(raw: string): string {
  let name = Buffer.from(raw, 'latin1').toString('utf8');
  if (name.includes('�')) name = raw; // wasn't UTF-8 after all
  name = path.basename(name.replace(/\\/g, '/'));
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001f\u007f"<>]/g, '').trim();
  if (name.length > 200) {
    const ext = path.extname(name);
    name = name.slice(0, 200 - ext.length) + ext;
  }
  return name || 'file';
}

const multerSingle = multer({
  storage: multer.memoryStorage(), // validated in memory, then handed to FileStorage
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 },
  fileFilter: (_req, file, cb) => {
    const allowed = ALLOWED[extensionOf(cleanOriginalName(file.originalname))];
    // Some OS/browser combos send a generic type for docx/csv; the signature check after parsing is the real gate.
    const declaredOk = allowed && (allowed.mimeTypes.includes(file.mimetype) || GENERIC_MIME_TYPES.includes(file.mimetype));
    if (!declaredOk) {
      return cb(ApiError.badRequest(`File type not allowed. Allowed types: ${ALLOWED_LABEL}.`));
    }
    cb(null, true);
  },
}).single('file');

/**
 * Parses a single multipart file from the `file` field and validates size, extension,
 * declared MIME type and the actual file signature. Throws ApiError(400) on any problem.
 */
export function parseSingleUpload(req: Request, res: Response): Promise<ValidatedUpload> {
  return new Promise((resolve, reject) => {
    multerSingle(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') return reject(ApiError.badRequest('File is too large. Maximum size is 10 MB.'));
        return reject(ApiError.badRequest(`Upload rejected: ${err.message}`));
      }
      if (err) return reject(err);

      const file = req.file;
      if (!file) return reject(ApiError.badRequest('No file uploaded. Send the file as multipart/form-data in the "file" field.'));
      if (file.size === 0) return reject(ApiError.badRequest('The uploaded file is empty.'));

      const originalName = cleanOriginalName(file.originalname);
      const extension = extensionOf(originalName);
      const allowed = ALLOWED[extension];
      if (!allowed || !allowed.sniff(file.buffer)) {
        return reject(ApiError.badRequest(`File content does not match its type. Allowed types: ${ALLOWED_LABEL}.`));
      }

      resolve({
        buffer: file.buffer,
        originalName,
        extension: extension === 'jpeg' ? 'jpg' : extension,
        mimeType: allowed.storedMime,
        sizeBytes: file.size,
        attachmentType: allowed.attachmentType,
      });
    });
  });
}
