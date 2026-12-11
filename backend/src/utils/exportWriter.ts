import { once } from 'events';
import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { ApiError } from './ApiError';

/**
 * Streams tabular exports as CSV or XLSX.
 *
 * Rows come from an async generator in batches, so a large export never sits in memory as a whole:
 * each batch is written to the response as soon as it is read.
 *
 * CSV safety: every text cell that starts with = + - @ (or a tab / carriage return) is prefixed with
 * a single quote, so spreadsheet apps show it as text instead of running it as a formula (CSV
 * injection). Fields containing a comma, quote or line break are quoted, with quotes doubled.
 * XLSX cells are written as typed values (text is never stored as a formula), so they need no prefix.
 */

export type ExportFormat = 'csv' | 'xlsx';
export type CellValue = string | number | Date | null | undefined;

export interface ExportColumn<R> {
  header: string;
  width?: number;
  value: (row: R) => CellValue;
  /** Excel number format for this column, e.g. 'dd-mmm-yyyy'. */
  numFmt?: string;
}

export interface ExportSheet<R> {
  name: string;
  columns: ExportColumn<R>[];
  rows: AsyncIterable<R[]>;
}

const formatSchema = z.enum(['csv', 'xlsx']);

export function parseFormat(value: unknown): ExportFormat {
  const parsed = formatSchema.safeParse(value ?? 'csv');
  if (!parsed.success) throw ApiError.badRequest('format must be csv or xlsx');
  return parsed.data;
}

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: CellValue): string {
  if (value === null || value === undefined) return '';
  let s: string;
  if (value instanceof Date) s = Number.isNaN(value.getTime()) ? '' : value.toISOString();
  else if (typeof value === 'number') s = Number.isFinite(value) ? String(value) : '';
  else {
    s = String(value);
    if (FORMULA_START.test(s)) s = `'${s}`;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvLine(cells: CellValue[]): string {
  return cells.map(csvCell).join(',') + '\r\n';
}

async function write(res: Response, chunk: string) {
  if (!res.write(chunk)) await once(res, 'drain');
}

/** Today's date as YYYY-MM-DD, for file names. */
function stamp() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Writes the export to the response. CSV takes exactly one sheet; XLSX may have several.
 * If something fails after streaming has started, the connection is closed so the client gets a
 * broken download rather than a file that looks complete but isn't.
 */
export async function sendExport(res: Response, format: ExportFormat, baseName: string, sheets: ExportSheet<any>[]) {
  const filename = `${baseName}-${stamp()}.${format}`;
  try {
    if (format === 'csv') {
      if (sheets.length !== 1) throw new Error('CSV export needs exactly one sheet');
      const [sheet] = sheets;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      // BOM so Excel opens the UTF-8 file with the right encoding (₹, names in Indian scripts).
      await write(res, '﻿' + csvLine(sheet.columns.map((c) => c.header)));
      for await (const batch of sheet.rows) {
        await write(res, batch.map((row) => csvLine(sheet.columns.map((c) => c.value(row)))).join(''));
      }
      res.end();
      return;
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    // Shared strings: text is stored as plain text cells (t="s"), never as formulas or formula results.
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true, useSharedStrings: true });
    workbook.creator = 'ROADGRID CRM';
    workbook.created = new Date();
    for (const sheet of sheets) {
      const ws = workbook.addWorksheet(sheet.name.slice(0, 31));
      ws.columns = sheet.columns.map((c) => ({ header: c.header, width: c.width ?? 18, style: { font: { name: 'Century Gothic' }, ...(c.numFmt ? { numFmt: c.numFmt } : {}) } }));
      ws.getRow(1).font = { name: 'Century Gothic', bold: true };
      ws.getRow(1).commit();
      for await (const batch of sheet.rows) {
        for (const row of batch) {
          ws.addRow(sheet.columns.map((c) => c.value(row) ?? null)).commit();
        }
      }
      ws.commit();
    }
    await workbook.commit();
  } catch (err) {
    if (!res.headersSent) throw err;
    // eslint-disable-next-line no-console
    console.error(`[export] ${filename} failed mid-stream:`, (err as Error).message);
    res.destroy(err as Error);
  }
}

/** Yields rows of `sql` (which must end before ORDER BY) in batches, newest query per batch. */
export async function* batchedQuery<R>(
  run: (limitSql: string) => Promise<R[]>,
  batchSize = 500,
): AsyncGenerator<R[]> {
  for (let offset = 0; ; offset += batchSize) {
    const rows = await run(`LIMIT ${batchSize} OFFSET ${offset}`);
    if (rows.length) yield rows;
    if (rows.length < batchSize) return;
  }
}

/** Wraps an in-memory array as a single batch (small exports such as report summaries). */
export async function* oneBatch<R>(rows: R[]): AsyncGenerator<R[]> {
  if (rows.length) yield rows;
}
