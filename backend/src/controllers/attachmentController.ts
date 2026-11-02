import { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/errorHandler';
import { ApiError } from '../utils/ApiError';
import * as ticketService from '../services/ticketService';
import { fileStorage } from '../storage/fileStorage';
import { assertAccessible } from './ticketController';

const paramsSchema = z.object({ id: z.string().regex(/^\d{1,18}$/, 'Attachment id must be numeric') });

/** RFC 6266 header: an ASCII fallback plus the UTF-8 name, so non-English file names survive the download. */
function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export const download = asyncHandler(async (req: Request, res: Response) => {
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) throw ApiError.badRequest('Invalid attachment id', parsed.error.flatten());

  const att = await ticketService.getAttachmentById(parsed.data.id);
  // Same rule as viewing the ticket: engineers only for tickets assigned to them.
  await assertAccessible(req, att.ticketId);
  if (!att.storedName) throw ApiError.notFound('This attachment has no stored file');

  const stream = await fileStorage.read(att.storedName);
  res.setHeader('Content-Type', att.mimeType ?? 'application/octet-stream');
  if (att.sizeBytes != null) res.setHeader('Content-Length', String(att.sizeBytes));
  // Always a download, never rendered inline — an uploaded file can't run as a page on the API origin.
  res.setHeader('Content-Disposition', contentDisposition(att.name));
  res.setHeader('Cache-Control', 'private, no-store');
  stream.on('error', (err) => {
    // eslint-disable-next-line no-console
    console.error('Failed while streaming attachment', att.id, err.message);
    res.destroy(err);
  });
  stream.pipe(res);
});
