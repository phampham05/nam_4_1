import path from 'node:path';
import ExcelJS from 'exceljs';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { AppError } from '../../common/errors/app-error.js';

/**
 * Đọc / ghi file Excel (.xlsx), JSON, XML cho chức năng import/export sách.
 * Cùng 1 bộ cột cho cả 3 định dạng -> file vừa export có thể sửa rồi import lại ngay.
 */
export const BOOK_FIELDS = Object.freeze([
  'id',
  'title',
  'author',
  'category',
  'price',
  'stock',
  'rating',
  'image',
  'description',
]);

export const EXPORT_FORMATS = Object.freeze({
  xlsx: { ext: 'xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  json: { ext: 'json', contentType: 'application/json; charset=utf-8' },
  xml: { ext: 'xml', contentType: 'application/xml; charset=utf-8' },
});

export const MAX_IMPORT_ROWS = 2000;

const COLUMN_WIDTHS = { id: 38, title: 36, author: 24, category: 22, price: 12, stock: 8, rating: 8, image: 40, description: 50 };

const pickFields = (book) => Object.fromEntries(BOOK_FIELDS.map((field) => [field, book[field] ?? null]));

// ===================== EXPORT =====================

/** Tạo nội dung file export (Buffer) từ danh sách sách */
export async function buildExportFile(books, format) {
  const rows = books.map(pickFields);

  if (format === 'json') {
    return Buffer.from(JSON.stringify({ total: rows.length, books: rows }, null, 2), 'utf8');
  }

  if (format === 'xml') {
    // XMLBuilder tự escape ký tự đặc biệt (&, <, >) trong dữ liệu
    const builder = new XMLBuilder({ format: true, indentBy: '  ' });
    const xml = builder.build({
      books: { book: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? '']))) },
    });
    return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n${xml}`, 'utf8');
  }

  // Excel: dữ liệu được ghi dạng giá trị (không phải công thức) -> an toàn khi mở bằng Excel
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'N&P Bookstore';
  const sheet = workbook.addWorksheet('Books');
  sheet.columns = BOOK_FIELDS.map((field) => ({ header: field, key: field, width: COLUMN_WIDTHS[field] }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  rows.forEach((row) => sheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// ===================== IMPORT =====================

/** Lấy giá trị "thô" của 1 ô Excel (ô có thể là text, số, link, công thức, rich text...) */
function cellValue(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if ('text' in value) return String(value.text);
    if ('result' in value) return value.result ?? '';
    return '';
  }
  return value;
}

async function parseXlsx(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headers = [];
  sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col] = String(cellValue(cell.value)).trim();
  });

  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const record = {};
    headers.forEach((header, col) => {
      if (header) record[header] = cellValue(row.getCell(col).value);
    });
    rows.push({ row: rowNumber, record });
  });
  return rows;
}

function parseJson(buffer) {
  const data = JSON.parse(buffer.toString('utf8').replace(/^﻿/, ''));
  const list = Array.isArray(data) ? data : data?.books;
  if (!Array.isArray(list)) throw new AppError('INVALID_IMPORT_FILE', 'JSON must be an array or { "books": [...] }');
  // Dòng 1 là dòng đầu tiên trong mảng
  return list.map((record, index) => ({ row: index + 1, record }));
}

function parseXml(buffer) {
  const text = buffer.toString('utf8');
  // Chặn DOCTYPE/ENTITY -> phòng tấn công XXE và "billion laughs"
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    throw new AppError('INVALID_IMPORT_FILE', 'XML must not contain DOCTYPE or ENTITY declarations');
  }
  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false, // giữ nguyên dạng chuỗi, việc kiểm tra kiểu để zod làm
    trimValues: true,
    isArray: (name) => name === 'book', // luôn coi <book> là mảng, kể cả khi file chỉ có 1 sách
  });
  const data = parser.parse(text);
  const list = data?.books?.book;
  if (!Array.isArray(list)) throw new AppError('INVALID_IMPORT_FILE', 'XML must have the form <books><book>...</book></books>');
  return list.map((record, index) => ({ row: index + 1, record }));
}

/**
 * Chuẩn hóa 1 bản ghi: tên cột không phân biệt hoa thường, bỏ cột lạ,
 * ô trống -> undefined (để dùng giá trị mặc định hoặc báo thiếu).
 */
export function normalizeRecord(record) {
  const normalized = {};
  if (typeof record !== 'object' || record === null) return normalized;

  for (const [key, value] of Object.entries(record)) {
    const field = BOOK_FIELDS.find((f) => f === String(key).trim().toLowerCase());
    if (!field) continue;
    if (value === null || value === undefined) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    normalized[field] = typeof value === 'string' ? value.trim() : value;
  }
  return normalized;
}

/** Đọc file import -> { format, rows: [{ row, record }] } */
export async function parseImportFile(buffer, originalName) {
  const format = path.extname(originalName ?? '').toLowerCase().slice(1);
  let rows;

  try {
    if (format === 'xlsx') rows = await parseXlsx(buffer);
    else if (format === 'json') rows = parseJson(buffer);
    else if (format === 'xml') rows = parseXml(buffer);
    else throw new AppError('INVALID_IMPORT_FILE', 'Only .xlsx, .json or .xml files are supported');
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('INVALID_IMPORT_FILE', `Cannot read ${format || 'the'} file: it may be corrupted`);
  }

  const nonEmpty = rows
    .map(({ row, record }) => ({ row, record: normalizeRecord(record) }))
    .filter(({ record }) => Object.keys(record).length > 0);

  if (nonEmpty.length === 0) throw new AppError('INVALID_IMPORT_FILE', 'The file has no book rows');
  if (nonEmpty.length > MAX_IMPORT_ROWS) {
    throw new AppError('INVALID_IMPORT_FILE', `At most ${MAX_IMPORT_ROWS} rows per file`);
  }
  return { format, rows: nonEmpty };
}
